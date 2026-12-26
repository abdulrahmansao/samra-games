'use client';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { ArrowRight, Mail, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { postJson } from '@/lib/client-api';
import { siteContent, type SiteContent } from '@/lib/site-content';

export type OtpCopy = Pick<SiteContent, 'otpTitle' | 'otpSubtitle' | 'otpEmailLabel' | 'otpSendLabel' | 'otpVerifyLabel' | 'otpResendLabel' | 'otpHelp' | 'otpLogoUrl' | 'otpLogoAlt' | 'otpAccentColor'>;
export type Challenge = { challengeId: string; email: string; expiresAt: number; resendAt: number };
type Props = { enabled: boolean; copy?: Partial<OtpCopy>; purpose?: 'login' | 'link-email' | 'signup'; initialEmail?: string; initialChallenge?: Challenge; name?: string; signupPassword?: string; requirePassword?: boolean; onSuccess: () => void | Promise<void>; onCancel?: () => void };

export default function EmailOtpForm({ enabled, copy, purpose = 'login', initialEmail = '', initialChallenge, name, signupPassword, requirePassword = false, onSuccess, onCancel }: Props) {
  const text = siteContent(copy), [email, setEmail] = useState(initialEmail), [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(initialChallenge ?? null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [now, setNow] = useState(Date.now());
  const [password, setPassword] = useState('');
  useEffect(() => { if (!challenge) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [challenge]);
  const resendSeconds = challenge ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000)) : 0;
  const expired = Boolean(challenge && challenge.expiresAt <= now);
  async function send(event?: FormEvent) {
    event?.preventDefault(); if (busy || !enabled || resendSeconds > 0) return;
    setBusy(true); setError('');
    try {
      const result = await postJson<Challenge>('/api/account', { action: 'requestOtp', purpose, email, ...(purpose === 'signup' ? { password: signupPassword, name } : {}), ...(requirePassword ? { currentPassword: password } : {}) });
      setChallenge(result); setCode(''); setNow(Date.now());
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذّر إرسال الرمز.'); }
    finally { setBusy(false); }
  }
  async function verify(event: FormEvent) {
    event.preventDefault(); if (!challenge || busy || expired) return;
    setBusy(true); setError('');
    try {
      await postJson('/api/account', { action: 'verifyOtp', challengeId: challenge.challengeId, code, ...(purpose === 'signup' ? { password: signupPassword } : {}), ...(name?.trim() ? { name: name.trim() } : {}) });
      setCode(''); await onSuccess();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذّر التحقق من الرمز.'); }
    finally { setBusy(false); }
  }
  return <section className="email-otp" style={{ '--otp-accent': text.otpAccentColor } as CSSProperties} aria-labelledby="otp-heading">
    <div className="email-otp-mark">{text.otpLogoUrl ? <img src={text.otpLogoUrl} alt={text.otpLogoAlt} referrerPolicy="no-referrer" /> : <Mail size={29} />}<Sparkles size={17} /></div>
    <h2 id="otp-heading">{purpose === 'signup' ? 'وثّق بريدك' : text.otpTitle}</h2><p className="email-otp-subtitle">{purpose === 'signup' ? 'مرة واحدة لإنشاء حسابك، وبعدها تدخل بكلمة المرور.' : text.otpSubtitle}</p>
    {!enabled ? <div className="email-otp-unavailable" role="status"><ShieldCheck size={22}/><p>إنشاء حساب جديد ينتظر تفعيل إرسال رمز التوثيق. الدخول بكلمة المرور متاح للحسابات الحالية.</p></div> : challenge ? <form className="account-form" onSubmit={verify}>
      <p className="email-otp-recipient">أرسلنا الرمز إلى <bdi>{challenge.email}</bdi></p>
      <label className="email-otp-code-label"><span>رمز التحقق</span><input className="email-otp-code" type="text" dir="ltr" inputMode="numeric" autoComplete="one-time-code" autoFocus required minLength={6} maxLength={6} pattern="[0-9٠-٩۰-۹]{6}" aria-describedby="otp-time" value={code} onChange={e => setCode(e.target.value.replace(/[^0-9٠-٩۰-۹]/g, '').slice(0, 6))} onPaste={e => { const pasted = e.clipboardData.getData('text').replace(/[^0-9٠-٩۰-۹]/g, '').slice(0, 6); if (pasted) { e.preventDefault(); setCode(pasted); } }} placeholder="······" /></label>
      <p id="otp-time" className="email-otp-time">{expired ? 'انتهت صلاحية الرمز. اطلب رمزًا جديدًا.' : 'الرمز صالح لخمس دقائق ويُستخدم مرة واحدة.'}</p>
      <button className="account-submit" disabled={busy || expired || code.length !== 6}>{busy ? 'نتحقق من رمزك…' : text.otpVerifyLabel}<ShieldCheck size={17}/></button>
      <div className="email-otp-links"><button type="button" disabled={busy || resendSeconds > 0} onClick={() => void send()}><RefreshCw size={14}/>{resendSeconds ? `إعادة الإرسال بعد ${resendSeconds.toLocaleString('ar-SA')} ث` : text.otpResendLabel}</button><button type="button" disabled={busy} onClick={() => { setChallenge(null); setCode(''); setError(''); }}>تعديل البريد</button></div>
    </form> : <form className="account-form" onSubmit={send}><label><span><Mail size={16}/>{text.otpEmailLabel}</span><input type="email" dir="ltr" autoComplete="email" required maxLength={254} value={email} placeholder="you@example.com" onChange={e => setEmail(e.target.value)} /></label>{requirePassword && <label><span>كلمة المرور الحالية لتأكيد تغيير البريد</span><input type="password" autoComplete="current-password" required minLength={1} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label>}<button className="account-submit" disabled={busy}>{busy ? 'نرسل رمزك…' : text.otpSendLabel}<Mail size={17}/></button></form>}
    {error && <p className="account-error" role="alert">{error}</p>}<p className="email-otp-help">{text.otpHelp}</p>
    {onCancel && <button type="button" className="email-otp-back" disabled={busy} onClick={onCancel}><ArrowRight size={15}/>{purpose === 'link-email' ? 'العودة لحسابي' : 'العودة لكلمة المرور'}</button>}
  </section>;
}
