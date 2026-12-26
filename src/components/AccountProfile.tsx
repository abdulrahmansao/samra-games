'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Award, CheckCircle2, ChevronLeft, Gamepad2, KeyRound, LogOut, Mail, MonitorSmartphone, RefreshCw, Save, ShieldCheck, Sparkles, Target, Trophy, UserRound } from 'lucide-react';
import { fetchJson, postJson } from '@/lib/client-api';
import {PLAYER_GAME_NAMES,type PlayerMatchOutcome,type PlayerStats} from '@/lib/player-stats';
import {sessionPath} from '@/lib/session-links';
import EmailOtpForm, { type OtpCopy } from './EmailOtpForm';
import AccountSubscription from './AccountSubscription';
import './account.css';

type Profile = {
  user: { id: string; name: string; email?: string | null } | null;
  profile: { name: string; email: string | null; emailVerified: boolean; hasPassword: boolean; createdAt: string } | null;
  sessions: { createdAt: string; expiresAt: number; current: boolean }[];
  verification: { enabled: boolean; message: string }; otpContent: OtpCopy;
};
const date = (value: string | number) => value ? new Date(value).toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }) : 'جلسة سابقة';
const number=(value:number|null)=>value===null?'—':value.toLocaleString('ar-SA');
const outcomeLabels:Record<PlayerMatchOutcome,string>={win:'فوز',draw:'تعادل',completed:'مكتملة',playing:'جارية',host:'أدرتها'};

function PlayerDashboard({onPlay}:{onPlay:()=>void}){
  const [data,setData]=useState<PlayerStats|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0);
  useEffect(()=>{let active=true;setError('');fetchJson<PlayerStats>('/api/account?view=stats').then(next=>{if(active)setData(next);}).catch(e=>{if(active)setError(e instanceof Error?e.message:'تعذّر تحميل الإحصاءات.');});return()=>{active=false;};},[reload]);
  if(error)return <section className="account-card player-stats-error"><p role="alert">{error}</p><button className="button" onClick={()=>setReload(value=>value+1)}><RefreshCw size={17}/>إعادة تحميل الإحصاءات</button></section>;
  if(!data)return <section className="account-card" role="status">نجهّز لوحة إنجازاتك…</section>;
  const totals=data.totals,badges=[{label:'أول مشاركة',unlocked:totals.played>0,description:'ابدأ أول مباراة مع اللمّة.'},{label:'طعم الفوز',unlocked:totals.wins>0,description:'اكسب أول مباراة لك.'},{label:'جرّبتها كلها؟',unlocked:totals.gamesPlayed>=3,description:'شارك في ثلاث ألعاب مختلفة.'}];
  return <div className="player-dashboard">
    <section className="player-stats-hero"><div><p className="account-kicker">كل لمّة تصنع حكاية</p><h2>إحصاءات جلساتك المحفوظة</h2><p>{totals.played?'مشاركاتك، انتصاراتك، وخطوتك الجاية.':'أول مشاركة لك هي بداية الحكاية.'}</p></div><span className="player-stats-hero-icon"><Trophy size={40}/></span></section>
    <section className="player-stat-numbers" aria-label="ملخص إحصاءاتي">
      <article><Gamepad2 size={22}/><strong>{number(totals.played)}</strong><span>مشاركة</span><small>{number(totals.completed)} مكتملة</small></article>
      <article><Trophy size={22}/><strong>{number(totals.wins)}</strong><span>فوز</span><small>{number(totals.draws)} تعادل</small></article>
      <article><Target size={22}/><strong>{number(totals.correctAnswers)}</strong><span>إجابة صحيحة محفوظة</span><small>عندما تكون الإجابة منسوبة لك</small></article>
      <article><Sparkles size={22}/><strong>{number(totals.gamesPlayed)}<small> / ٩</small></strong><span>ألعاب جرّبتها</span><small>{number(totals.hosted)} جلسة أدرتها</small></article>
    </section>
    <section className="player-badges" aria-label="محطاتي">{badges.map(badge=><article key={badge.label} className={badge.unlocked?'is-earned':''}><Award size={27}/><div><b>{badge.label}</b><p>{badge.description}</p></div><span>{badge.unlocked?'حقّقتها':'هدفك القادم'}</span></article>)}</section>
    {!totals.played&&<section className="account-card player-stats-empty"><Gamepad2 size={32}/><h3>جاهز تكتب أول إنجاز؟</h3><p>انضم بحسابك إلى مباراة، أو اربط مشاركتك بعد اللعب كضيف.</p><button className="button primary" onClick={onPlay}>يلا نلعب<ChevronLeft size={18}/></button></section>}
    <section className="player-game-stats" aria-label="إحصاءاتي في كل لعبة"><h2>حكايتك مع كل لعبة</h2><div>{data.games.map(game=><article key={game.kind}><header><Gamepad2 size={19}/><h3>{PLAYER_GAME_NAMES[game.kind]}</h3><span>{game.played?'شاركت فيها':'جرّبها'}</span></header><dl><div><dt>مشاركات</dt><dd>{number(game.played)}</dd></div><div><dt>فوز</dt><dd>{number(game.wins)}</dd></div><div><dt>تعادل</dt><dd>{number(game.draws)}</dd></div><div><dt>إجابات صحيحة</dt><dd>{number(game.correctAnswers)}</dd></div></dl><p>{game.answerAttempts!==null?number(game.answerAttempts)+' إجابة مكتوبة محفوظة':game.correctAnswers!==null?'المحفوظ هو عدد الإجابات الصحيحة فقط.':'الإجابات الفردية غير مسجّلة لهذه اللعبة.'}</p></article>)}</div></section>
    {data.recent.length>0&&<section className="account-card player-recent"><h2>آخر جلساتك</h2><div>{data.recent.map(row=><a href={sessionPath(row.code)} key={row.code}><span className={'player-outcome player-outcome-'+row.outcome}>{outcomeLabels[row.outcome]}</span><span><b>{row.title}</b><small>{PLAYER_GAME_NAMES[row.kind]} · {date(row.updatedAt)}</small></span><ChevronLeft size={18}/></a>)}</div></section>}
    <p className="player-stats-note"><ShieldCheck size={17}/><span>هذه الأرقام خاصة بك، وتُحسب من أحدث {number(data.limit)} جلسة محفوظة مرتبطة بحسابك؛ حذف الجلسة يزيلها من هذه اللوحة. لا تشمل اللعب المحلي أو المشاركات غير المرتبطة. «—» تعني أن المعلومة غير مسجّلة، والإجابات الصحيحة المعروضة قد تكون جزءًا من مشاركاتك.{data.truncated?' لديك جلسات أقدم خارج نطاق العرض الحالي.':''}</span></p>
  </div>;
}

export default function AccountProfile({ onExit, onUpdated }: { onExit: () => void; onUpdated: () => void }) {
  const [data, setData] = useState<Profile | null>(null), [name, setName] = useState(''), [email, setEmail] = useState('');
  const [current, setCurrent] = useState(''), [emailPassword, setEmailPassword] = useState(''), [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(''), [error, setError] = useState(''), [message, setMessage] = useState(''), [editEmail, setEditEmail] = useState(false);
  const [tab,setTab]=useState<'stats'|'settings'>('stats');
  async function load() { const next = await fetchJson<Profile>('/api/account'); setData(next); setName(next.user?.name || ''); setEmail(next.profile?.email || ''); }
  useEffect(() => { let live = true; fetchJson<Profile>('/api/account').then(next => { if (live) { setData(next); setName(next.user?.name || ''); setEmail(next.profile?.email || ''); } }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); }); return () => { live = false; }; }, []);
  async function submit(action: 'profile' | 'password' | 'logoutOthers' | 'linkEmail', event?: FormEvent) {
    event?.preventDefault(); if (busy) return; setError(''); setMessage('');
    if (action === 'password' && password !== confirmation) { setError('كلمتا المرور الجديدتان غير متطابقتين.'); return; }
    setBusy(action);
    try {
      const result = await postJson<{ message: string }>('/api/account', { action, name, email, currentPassword: action === 'linkEmail' ? emailPassword : current, newPassword: password });
      setMessage(result.message); setCurrent(''); setEmailPassword(''); setPassword(''); setConfirmation(''); setEditEmail(false); await load(); onUpdated();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذّر حفظ التعديل.'); }
    finally { setBusy(''); }
  }
  return <main className="account-page account-profile">
    <button className="account-back" onClick={onExit}><ArrowRight size={17}/> العودة</button>
    <header><span className="account-emblem"><UserRound size={30}/></span><div><p className="account-kicker">مساحتك في سمرة</p><h1>{data?.user?.name||'ملفي وإنجازاتي'}</h1><p>إنجازاتك، جلساتك، وإعدادات حسابك.</p></div></header>
    {error && <p className="account-error" role="alert">{error}</p>}{message && <p className="account-profile-success" role="status"><CheckCircle2 size={18}/>{message}</p>}
    {data?.profile && <AccountSubscription />}
    {loading ? <p role="status">نحمّل حسابك…</p> : !data?.profile ? <section className="account-card"><h2>ادخل إلى حسابك</h2><p>سجّل الدخول لإدارة بريدك وكلمة المرور وأجهزتك.</p><a className="button primary" href="#login">تسجيل الدخول</a></section> : <><nav className="player-profile-tabs" aria-label="أقسام حسابي"><button aria-current={tab==='stats'?'page':undefined} onClick={()=>setTab('stats')}><Trophy size={18}/>إنجازاتي</button><button aria-current={tab==='settings'?'page':undefined} onClick={()=>setTab('settings')}><UserRound size={18}/>إعدادات الحساب</button></nav>{tab==='stats'?<PlayerDashboard onPlay={onExit}/>:<div className="account-profile-grid">
      <section className="account-card"><h2><UserRound size={21}/> معلوماتي</h2>
        <form className="account-form" onSubmit={e => void submit('profile', e)}><label><span>اسم اللاعب</span><input value={name} minLength={2} maxLength={50} required autoComplete="nickname" onChange={e => setName(e.target.value)}/></label><button className="account-submit" disabled={Boolean(busy)}>{busy === 'profile' ? 'جارٍ الحفظ…' : 'حفظ الاسم'}<Save size={16}/></button></form>
        <div className="account-email-summary"><h3><Mail size={18}/> البريد الإلكتروني</h3>{data.profile.email ? <bdi>{data.profile.email}</bdi> : <p>أضف بريدك لحسابك الحالي. تبقى جولاتك واشتراكك محفوظين.</p>}<p className="account-profile-verify"><ShieldCheck size={17}/>{data.profile.emailVerified ? 'بريدك موثّق.' : data.profile.email ? 'البريد محفوظ، وبانتظار التوثيق.' : 'لم يُربط بريد بهذا الحساب بعد.'}</p><button className="button" onClick={() => { setEditEmail(!editEmail); setError(''); }}>{editEmail ? 'إغلاق' : data.profile.emailVerified ? 'تغيير البريد' : data.verification.enabled ? 'ربط البريد وتوثيقه' : 'حفظ بريد الدخول'}</button></div>
        {editEmail && (data.verification.enabled ? <EmailOtpForm enabled copy={data.otpContent} purpose="link-email" requirePassword={data.profile.hasPassword} initialEmail={data.profile.email || ''} name={data.profile.name} onSuccess={async () => { setEditEmail(false); setMessage('تم توثيق بريدك وحفظ حسابك وجولاتك.'); await load(); onUpdated(); }}/> : data.profile.emailVerified ? <p className="email-otp-help">تغيير البريد الموثّق يحتاج خدمة إرسال الرموز. حاول مجددًا عند إتاحتها.</p> : <form className="account-form" onSubmit={e => void submit('linkEmail', e)}><label><span>بريدك الإلكتروني</span><input type="email" dir="ltr" required autoComplete="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"/></label><label><span>كلمة مرور حسابك الحالية</span><input type="password" autoComplete="current-password" required minLength={1} maxLength={128} value={emailPassword} onChange={e => setEmailPassword(e.target.value)}/></label><small>يمكنك الدخول بالبريد وكلمة مرورك بعد الحفظ. توثيق البريد يتاح عند تفعيل خدمة الإرسال.</small><button className="account-submit" disabled={Boolean(busy)}>{busy === 'linkEmail' ? 'جارٍ الربط…' : 'حفظ بريد الدخول'}<Mail size={16}/></button></form>)}
      </section>
      <section className="account-card"><h2><KeyRound size={21}/> كلمة المرور</h2><form className="account-form" onSubmit={e => void submit('password', e)}>{data.profile.hasPassword ? <label><span>كلمة المرور الحالية</span><input type="password" required minLength={1} maxLength={128} autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)}/></label> : <p className="email-otp-help">سجّلت برمز البريد. يمكنك اختيار كلمة مرور خلال خمس دقائق من الدخول الأخير؛ بعدها يلزم الدخول برمز جديد.</p>}<label><span>كلمة المرور الجديدة</span><input type="password" required minLength={1} maxLength={128} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)}/></label><label><span>تأكيد كلمة المرور الجديدة</span><input type="password" required minLength={1} maxLength={128} autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)}/></label><small>بعد الحفظ، يبقى هذا الجهاز مسجّلًا وتُغلق جلسات الأجهزة الأخرى.</small><button className="account-submit" disabled={Boolean(busy)}>{busy === 'password' ? 'جارٍ الحفظ…' : data.profile.hasPassword ? 'تغيير كلمة المرور' : 'حفظ كلمة المرور'}<KeyRound size={16}/></button></form></section>
      <section className="account-card account-devices"><div className="account-devices-heading"><h2><MonitorSmartphone size={21}/> جلسات الدخول</h2><button className="button" disabled={Boolean(busy) || data.sessions.filter(s => !s.current).length === 0} onClick={() => void submit('logoutOthers')}><LogOut size={16}/>{busy === 'logoutOthers' ? 'جارٍ تسجيل الخروج…' : 'خروج من بقية الأجهزة'}</button></div><p>قد يكون الجهاز الواحد مسجّلًا من أكثر من متصفح.</p><div className="account-session-list">{data.sessions.map((session, index) => <div key={index} className="account-session"><MonitorSmartphone size={22}/><div><b>{session.current ? 'هذا المتصفح' : 'جلسة دخول أخرى'}</b><span>بداية الجلسة: {date(session.createdAt)}</span><small>تنتهي في {date(session.expiresAt)}</small></div>{session.current && <span className="account-current">حاليًا</span>}</div>)}</div></section>
    </div>}</>}
  </main>;
}
