'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, ChevronLeft, Eye, EyeOff, Gamepad2, KeyRound, Mail, UserRound, Sparkles } from 'lucide-react';
import { fetchJson, postJson } from '@/lib/client-api';
import EmailOtpForm, { type OtpCopy, type Challenge } from './EmailOtpForm';
import './account.css';

export interface AccountPanelProps {
  onSuccess: () => void | Promise<void>;
  onExit: () => void;
  mode?: 'login' | 'register';
}

type AccountInfo = { verification: { enabled: boolean; message: string }; otpContent: Partial<OtpCopy> };

export default function AccountPanel({ onSuccess, onExit, mode = 'login' }: AccountPanelProps) {
  const [formMode, setFormMode] = useState<'login' | 'register'>(mode);
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const [otp, setOtp] = useState(false);
  const [initialChallenge, setInitialChallenge] = useState<Challenge | undefined>();
  const [visible, setVisible] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const register = formMode === 'register';
  useEffect(() => {
    let alive = true;
    fetchJson<AccountInfo>('/api/account').then(value => { if (alive) setInfo(value); }).catch(() => { /* Password login stays available when presentation cannot load. */ });
    return () => { alive = false; };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    if (register && info?.verification.enabled) { setOtp(true); setError(''); return; }
    setBusy(true); setError('');
    try {
      const result = await postJson<{ user?: { id: string } } & Partial<Challenge>>('/api/account', { action: register ? 'register' : 'login', email, password, ...(register ? { name } : {}) });
      // The server decides even when this page has stale or unavailable settings.
      if (register && result.challengeId) {
        setInfo(current => ({ verification: { enabled: true, message: '' }, otpContent: current?.otpContent ?? {} }));
        if (result.email && result.expiresAt && result.resendAt) setInitialChallenge({ challengeId: result.challengeId, email: result.email, expiresAt: result.expiresAt, resendAt: result.resendAt });
        setOtp(true); return;
      }
      if (!result.user) throw new Error('تعذّر إكمال تسجيل الدخول.');
      setPassword(''); await onSuccess();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذّر الاتصال. حاول مجددًا.'); }
    finally { setBusy(false); }
  }

  function changeMode(next: 'login' | 'register') {
    setFormMode(next); setOtp(false); setInitialChallenge(undefined); setError(''); setPassword(''); setVisible(false);
  }

  return <main className="account-page">
    <button className="account-back" onClick={onExit}><ArrowRight size={17}/> العودة</button>
    <div className="account-layout">
      <section className="account-card" aria-labelledby={otp ? 'otp-heading' : 'account-heading'}>
        {otp ? <EmailOtpForm enabled={Boolean(info?.verification.enabled)} copy={info?.otpContent} purpose="signup" initialEmail={email} initialChallenge={initialChallenge} signupPassword={password} name={name} onSuccess={async () => { setPassword(''); await onSuccess(); }} onCancel={() => { setOtp(false); setInitialChallenge(undefined); }}/> : <>
          <span className="account-emblem"><Gamepad2 size={32}/></span>
          <p className="account-kicker">حساب اللاعب</p>
          <h1 id="account-heading">{register ? 'جهّز اسمك للجولة' : 'حيّاك في ألعاب سمرة'}</h1>
          <p className="account-intro">{register ? info?.verification.enabled ? 'وثّق بريدك مرة واحدة، وبعدها ادخل بكلمة مرورك.' : 'جهّز حسابك ببريدك وكلمة مرورك.' : 'ادخل ببريدك، وكمّل الجولة من حيث وقفت.'}</p>
          <div className="account-switch" aria-label="نوع الدخول"><button type="button" aria-pressed={!register} className={!register ? 'active' : ''} onClick={() => changeMode('login')}>تسجيل الدخول</button><button type="button" aria-pressed={register} className={register ? 'active' : ''} onClick={() => changeMode('register')}>حساب جديد</button></div>
          <form onSubmit={submit} className="account-form">
            {register && <label><span><UserRound size={15}/> اسم اللاعب</span><input autoComplete="nickname" value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={50} required placeholder="وش تحب نناديك؟"/></label>}
            <label><span><Mail size={15}/> البريد الإلكتروني</span><input type="email" dir="ltr" autoComplete="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required/></label>
            <div className="account-field"><label htmlFor="samar-password"><KeyRound size={15}/> كلمة المرور</label><div className="account-password"><input id="samar-password" type={visible ? 'text' : 'password'} autoComplete={register ? 'new-password' : 'current-password'} minLength={1} maxLength={128} value={password} required onChange={e => setPassword(e.target.value)} placeholder="أدخل كلمة المرور"/><button type="button" aria-label={visible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div></div>
            {error && <div className="account-error" role="alert">{error}</div>}
            <button className="account-submit" disabled={busy}>{busy ? 'لحظة ونجهّز حسابك…' : register ? info?.verification.enabled ? 'توثيق البريد وإنشاء الحساب' : 'إنشاء الحساب' : 'دخول'}<ChevronLeft size={17}/></button>
          </form>
        </>}
      </section>
      <aside className="account-art" aria-hidden="true"><div className="account-art-dots"/><span className="account-art-sticker">اللمّة أحلى معك</span><div className="account-big-tile"><Gamepad2 size={69}/></div><Sparkles className="account-spark" size={37}/><div className="account-art-caption"><b>جولتك تبدأ هنا.</b><p>ارجع من أي جهاز، وكمّل من حيث وقفت.</p></div></aside>
    </div>
  </main>;
}
