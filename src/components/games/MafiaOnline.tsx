'use client';

import { useState } from 'react';
import { ArrowRight, ChevronLeft, CircleHelp, Clock3, EyeOff, HeartPulse, KeyRound, Moon, Search, Smartphone, UsersRound } from 'lucide-react';
import { createRoom } from '@/lib/room-client';
import type { GameProps } from '@/lib/types';
import CrimeGame from './CrimeGame';
import MysteryGameDifference from './MysteryGameDifference';
import {MafiaGallery} from './MafiaPortrait';
import './mafia-online.css';
import './mafia-cards.css';

const durations = [
  { key: 'nightTime', name: 'اختيارات الليل', fallback: 75 },
  { key: 'discussionTime', name: 'نقاش النهار', fallback: 120 },
  { key: 'voteTime', name: 'تصويت المدينة', fallback: 60 },
] as const;

export default function MafiaOnline(props: GameProps) {
  const { config, onExit } = props;
  const [local, setLocal] = useState(() => typeof window !== 'undefined' && window.location.hash.endsWith('/saved'));
  const [title,setTitle]=useState(config.title);
  const [rules, setRules] = useState(false);
  const [times, setTimes] = useState(() => ({
    nightTime: Number(config.settings.nightTime) || 75,
    discussionTime: Number(config.settings.discussionTime) || 120,
    voteTime: Number(config.settings.voteTime) || 60,
  }));
  const [doctor, setDoctor] = useState(config.settings.doctorEnabled !== false);
  const [detective, setDetective] = useState(config.settings.detectiveEnabled !== false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function openRoom() {
    setBusy(true);
    setError('');
    try {
      const code = await createRoom('crime', config.id, {...times, title:title.trim() || config.title, doctorEnabled:doctor, detectiveEnabled:detective});
      window.location.hash = 'room/' + code;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر فتح الغرفة. حاول مجددًا.');
    } finally { setBusy(false); }
  }

  if (local) return <CrimeGame {...props} onExit={() => setLocal(false)} />;
  return <section className="mf-shell mf-entry" dir="rtl">
    <nav className="mf-nav">
      <button onClick={onExit}><ArrowRight size={17}/> كل الألعاب</button>
      <MysteryGameDifference game="mafia"/>
      <button aria-expanded={rules} onClick={() => setRules(!rules)}><CircleHelp size={17}/> القواعد</button>
    </nav>
    <div className="mf-hero">
      <div className="mf-hero-copy"><span className="mf-edition"><Moon size={15}/> ملفات المدينة</span><h1>{config.title || 'مافيا'}</h1>
        <p>المدينة تعرف أسماءكم. وحده جوالك يعرف دورك.</p>
        <div className="mf-meta"><span><UsersRound size={16}/> ٥–١٦ لاعبًا</span><span><Smartphone size={16}/> جوال لكل لاعب</span></div>
      </div>
      <MafiaGallery/>
    </div>
    {rules && <div className="mf-panel mf-rules"><h2>كيف تُحسم القضية؟</h2><ol><li>يفتح المقدّم غرفة ويشارك رمزها. يدخل كل لاعب من جواله ويكشف بطاقته لنفسه.</li><li>ليلًا تختار المافيا هدفًا. يحمي الطبيب لاعبًا ويتحقق المحقق من هوية آخر. إذا تعادلت اختيارات المافيا ينجو الجميع.</li><li>نهارًا تناقش المدينة الأدلة. لكل لاعب حي صوت واحد أو امتناع، وعند التعادل لا يُستبعد أحد.</li><li>تفوز المدينة بكشف جميع المافيا، وتفوز المافيا عندما تساوي بقية الأحياء عددًا أو تتفوق عليهم.</li></ol></div>}
    <div className="mf-entry-grid">
      <form className="mf-panel" onSubmit={e => { e.preventDefault(); void openRoom(); }}>
        <span className="mf-kicker"><KeyRound size={15}/> للمقدّم</span><h2>افتح غرفة لعب</h2>
        <p>افتح الغرفة وشارك الرمز. ننظّم الأدوار تلقائيًا بعد انضمام اللاعبين.</p><ol className="mf-start-steps"><li><b>١</b>افتح الغرفة</li><li><b>٢</b>اجمع اللاعبين</li><li><b>٣</b>وزّع الأدوار</li></ol>
        <label className="mf-session-title">اسم الجلسة<input maxLength={80} value={title} onChange={event=>setTitle(event.target.value)}/></label>
        <details className="mf-setup-options"><summary>تعديل الوقت والشخصيات</summary><fieldset className="mf-times"><legend><Clock3 size={15}/> وقت كل مرحلة</legend>
          {durations.map(item => <label key={item.key}>{item.name}<span><input aria-label={item.name} type="number" required min={15} max={600} value={times[item.key] || ''} onChange={e => setTimes({...times, [item.key]:Number(e.target.value)})}/><small>ثانية</small></span></label>)}
        </fieldset>
        <div className="mf-switches"><label><input type="checkbox" checked={doctor} onChange={e=>setDoctor(e.target.checked)}/><HeartPulse size={17}/> دور الطبيب</label><label><input type="checkbox" checked={detective} onChange={e=>setDetective(e.target.checked)}/><Search size={17}/> دور المحقق</label></div></details>
        {error && <p role="alert" className="mf-error">{error}</p>}
        <button className="mf-primary" disabled={busy}>{busy ? 'جارٍ تجهيز المدينة…' : 'إنشاء غرفة مافيا'}<ChevronLeft size={18}/></button>
      </form>
      <aside className="mf-panel mf-invite-panel"><span className="mf-kicker"><Smartphone size={16}/> للاعبين</span><h2>معك رمز الغرفة؟</h2><p>ادخل الرمز واسمك. توصلك البطاقة السرية، وتختار وتُصوّت من جوالك.</p>
        <button className="mf-secondary" onClick={()=>{location.hash='join';}}>انضم برمز <ChevronLeft size={17}/></button>
        <div className="mf-local"><EyeOff size={17}/><div><b>عندكم هاتف واحد؟</b><p>مرّروه بينكم لكشف الأدوار والتصويت بالتناوب.</p><button className="mf-text" onClick={()=>setLocal(true)}>العبوا على جهاز واحد</button></div></div>
      </aside>
    </div>
    <small className="mf-foot">تُحفظ الغرفة تلقائيًا. يعود كل لاعب من المتصفح نفسه لاستكمال جلسته.</small>
  </section>;
}
