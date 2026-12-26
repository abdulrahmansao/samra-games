'use client';
import {useMemo,useState} from 'react';
import {ArrowLeft,ArrowRight,Clapperboard,Check,Clock3,Drama,EyeOff,UsersRound,QrCode,Smartphone} from 'lucide-react';
import {createRoom} from '@/lib/room-client';
import {arabicNumber as n,difficultyLabels,type Difficulty,type GameProps} from '@/lib/types';
import {wordCatalog,wordLevels,type WordCategory} from '@/lib/word-cards';
import TeamIdentityFields from './TeamIdentityFields';
import WordGenreArt from './WordGenreArt';
import './words.css';

const defaults=[{name:'الفريق البنفسجي',color:'#7753ae'},{name:'الفريق الأخضر',color:'#248571'},{name:'الفريق البرتقالي',color:'#ad613b'},{name:'الفريق الأزرق',color:'#326fb5'}];
export default function WordGame({config,onExit}:GameProps){
  const settings=config.settings||{};
  const catalog:WordCategory[]=useMemo(()=>Array.isArray(settings.wordCatalog)?settings.wordCatalog:wordCatalog(settings.cards),[settings.cards,settings.wordCatalog]);
  const [title,setTitle]=useState(''),[count,setCount]=useState(2),[teams,setTeams]=useState(defaults);
  const [mode,setMode]=useState<'host'|'phones'>('host');
  const [timer,setTimer]=useState(String(settings.timer??60)),[categories,setCategories]=useState<string[]>([]),[levels,setLevels]=useState<Difficulty[]>([...wordLevels]);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  function toggle<T,>(items:T[],item:T){return items.includes(item)?items.filter(v=>v!==item):[...items,item];}
  const available=catalog.filter(c=>categories.includes(c.category)).reduce((sum,row)=>sum+levels.reduce((n,level)=>n+row.counts[level],0),0);
  const rounds=Math.min(Number(settings.rounds??3),Math.floor(available/count));
  async function create(e:React.FormEvent){
    e.preventDefault();if(busy||!rounds)return;setBusy(true);setError('');
    try{const code=await createRoom('words',config.id,{mode,title,teams:teams.slice(0,count),timer:Number(timer),categories,levels});location.hash='room/'+code;}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <section className="wd-game"><nav className="wd-nav"><button onClick={onExit}><ArrowRight size={17}/>كل الألعاب</button><span>تمثيل وتخمين</span></nav>
    <header className="wd-hero"><div><span className="wd-kicker"><Clapperboard size={16}/>على المسرح</span><h1>{config.title}</h1>
      <p>مثّلها بحركة، وخلّ فريقك يقولها. البطاقة تظهر على جوال الممثّل وحده.</p>
      <div className="wd-badges"><span><UsersRound size={15}/>٢ إلى ٤ فرق</span><span><EyeOff size={15}/>تمثيل صامت</span></div></div>
      <div className="wd-art" aria-hidden="true"><i/><b><Drama size={43}/></b><em>بدأ المشهد!</em></div></header>
    <form className="wd-panel wd-setup" onSubmit={create}><span className="wd-label">وراء الكواليس</span><h2>جهّز المسرح للفرق</h2>
      <fieldset className="wd-mode-select"><legend>١. كيف بتلعبون؟</legend><div>
        <button type="button" aria-pressed={mode==='host'} onClick={()=>setMode('host')}><QrCode size={22}/><b>المضيف ورمز الممثّل</b><small>شاشة واحدة للّعب. كل دور يمسح الممثّل وحده رمز بطاقته.</small></button>
        <button type="button" aria-pressed={mode==='phones'} onClick={()=>setMode('phones')}><Smartphone size={22}/><b>جوالات الجميع</b><small>يدخل اللاعبون من جوالاتهم. يختار قائد الفريق المشهد من المجالات المتاحة.</small></button>
      </div></fieldset>
      <fieldset className="wd-setup-domains"><legend>٢. اختر مجالات الجلسة</legend>
      <div className="wd-domain-actions"><p>اختر مجالًا واحدًا أو أكثر مما سيظهر للفرق أثناء اللعب.</p>
        <button type="button" onClick={()=>setCategories(categories.length===catalog.length?[]:catalog.map(c=>c.category))}>{categories.length===catalog.length?'مسح الاختيار':'اختيار الكل'}</button></div>
      <div className="wd-domains" role="group" aria-label="مجالات التمثيل">{catalog.map(row=>{
        const selected=categories.includes(row.category);
        return <button type="button" key={row.category} aria-pressed={selected} className="wd-domain" onClick={()=>setCategories(toggle(categories,row.category))}>
          <WordGenreArt category={row.category}/><b>{row.category}</b>
          <span className="wd-pick">{selected?<Check size={13}/>:null}</span></button>;})}</div><small role="status">المجالات المختارة · {n(categories.length)} من {n(catalog.length)}</small></fieldset>
      <fieldset className="wd-levels"><legend>مستويات الصعوبة</legend>{wordLevels.map(level=><button key={level} type="button" aria-pressed={levels.includes(level)} onClick={()=>setLevels(toggle(levels,level))}>{levels.includes(level)&&<Check size={14}/>} {difficultyLabels[level]}</button>)}</fieldset>
      <div className="wd-fields"><label className="wd-field"><span><Clock3 size={15}/> وقت التمثيل بالثواني</span><input type="number" inputMode="numeric" min={15} max={300} required value={timer} onChange={e=>setTimer(e.target.value)}/></label>
      <label className="wd-field">اسم الجلسة<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="مثلاً سهرة الخميس" maxLength={80}/></label></div>
      <section className="wd-team-editor"><h3>أسماء الفرق وألوانها</h3>
        <label className="wd-field">عدد الفرق<select value={count} onChange={e=>setCount(+e.target.value)}>{[2,3,4].map(v=><option value={v} key={v}>{n(v)} فرق</option>)}</select></label>
        <div className="team-id-grid">{teams.slice(0,count).map((t,i)=><TeamIdentityFields key={i} index={i} name={t.name} color={t.color}
          onName={name=>setTeams(teams.map((v,j)=>i===j?{...v,name}:v))} onColor={color=>setTeams(teams.map((v,j)=>i===j?{...v,color}:v))}/>)}</div>
      </section>
      <p className="wd-tip" role="status">{rounds?n(available)+' بطاقة متاحة · '+n(rounds)+(rounds===1?' دور لكل فريق.':' أدوار لكل فريق.'):!categories.length?'اختر مجالًا واحدًا على الأقل.':!levels.length?'اختر مستوى واحدًا على الأقل.':'البطاقات المطابقة أقل من عدد الفرق. أضف مجالًا أو مستوى آخر.'}</p>
      {error&&<p role="alert" className="wd-error">{error}</p>}<button className="wd-primary" disabled={busy||!rounds}>{busy?'نجهّز المسرح…':mode==='host'?'جهّز شاشة المضيف':'افتح غرفة التمثيل'}<ArrowLeft size={18}/></button>
    </form></section>;
}
