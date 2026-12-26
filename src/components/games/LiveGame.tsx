'use client';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Search, Circle, Clock3, Crown, Diamond, FileJson, Layers, ListPlus, Plus, Radio, Smartphone, Square, Trash2, Triangle, UsersRound, Zap } from 'lucide-react';
import { arabicNumber, difficultyLabels, type Difficulty, type GameProps } from '@/lib/types';
import type { CustomLiveQuestion } from '@/lib/live-room';
import { createRoom } from '@/lib/room-client';
import CategoryArt from '../CategoryArt';
import './live.css';

export const shapeNames = ['مثلث','معيّن','دائرة','مربع'];
export const shapeIcons = [Triangle, Diamond, Circle, Square];
const levelsList: Difficulty[] = ['easy','medium','hard'];
const newCustom = (): CustomLiveQuestion => ({question:'',options:['','','',''],correctIndex:0});
function numberSetting(value: unknown, fallback:number, min:number,max:number) {
  return typeof value==='number' && Number.isFinite(value) ? Math.max(min,Math.min(max,Math.round(value))) : fallback;
}
function customValid(q: CustomLiveQuestion) {
  return q.question.trim().length>0 && q.question.length<=400 && q.options.length===4 &&
    q.options.every(o=>typeof o==='string' && o.trim().length>0 && o.length<=160) &&
    new Set(q.options.map(o=>o.trim())).size===4 && Number.isInteger(q.correctIndex) && q.correctIndex>=0 && q.correctIndex<4;
}
export default function LiveGame({data,config,onExit}:GameProps) {
  const settings = config.settings;
  const categories = data.categories.filter(c=>c.enabled);
  const [title,setTitle] = useState(config.title);
  const [categoryIds,setCategoryIds] = useState(categories.map(c=>c.id));
  const [levels,setLevels] = useState<Difficulty[]>(levelsList);
  const [categorySearch,setCategorySearch] = useState('');
  const [source,setSource] = useState<'bank'|'both'|'custom'>('bank');
  const [count,setCount] = useState(numberSetting(settings.questionCount,8,1,50));
  const [timer,setTimer] = useState(numberSetting(settings.timer,20,5,120));
  const [points,setPoints] = useState(numberSetting(settings.points,1000,10,5000));
  const playerCap = numberSetting(settings.maxPlayers,40,1,60);
  const [maxPlayers,setMaxPlayers] = useState(playerCap);
  const [speedBonus,setSpeedBonus] = useState(settings.speedBonus!==false);
  const [shuffleQuestions,setShuffleQuestions] = useState(settings.shuffleQuestions!==false);
  const [custom,setCustom] = useState<CustomLiveQuestion[]>([newCustom()]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [importOpen,setImportOpen] = useState(false);
  const [importText,setImportText] = useState('');
  const importFile = useRef<HTMLInputElement>(null);
  const counts = useMemo(()=>{
    const known = data.liveCounts;
    if (known) return known;
    const result:Record<string,Partial<Record<Difficulty,number>>>={};
    const bank=data.questions.filter(q=>q.enabled && q.game==='live');
    if (!bank.length) return null;
    for(const q of bank) {const c=result[q.categoryId] ||= {};c[q.difficulty]=(c[q.difficulty]||0)+1;}
    return result;
  },[data]);
  const stocked=categories.filter(c=>!counts || levelsList.some(l=>(counts[c.id]?.[l]??0)>0));
  const selectedStock=stocked.filter(c=>categoryIds.includes(c.id));
  const visibleStock=stocked.filter(c=>c.name.includes(categorySearch.trim()));
  const available=counts?categoryIds.reduce((n,id)=>n+levels.reduce((sum,l)=>sum+(counts[id]?.[l]||0),0),0):null;
  const usesBank=source!=='custom', usesCustom=source!=='bank';
  const roundCount=source==='custom'?custom.length:count;
  let invalid='';
  if(!title.trim())invalid='اكتب اسمًا للجولة.';
  else if(usesBank && (!selectedStock.length || !levels.length))invalid='اختر فئة ومستوى واحدًا على الأقل.';
  else if(usesCustom && (!custom.length||custom.some(q=>!customValid(q))))invalid='أكمل نصوص أسئلتك وخياراتها الأربعة وحدد الإجابة الصحيحة.';
  else if(usesCustom && new Set(custom.map(q=>q.question.trim())).size!==custom.length)invalid='راجع الأسئلة الخاصة المكررة.';
  else if(source==='both' && custom.length>=count)invalid='زد عدد الأسئلة ليبقى مكان لسؤال واحد على الأقل من البنك.';
  else if(usesBank && available!==null && count>(available+(usesCustom?custom.length:0)))invalid='العدد المطلوب أكبر من المتاح. خفّض عدد الأسئلة أو اختر فئات أكثر.';
  function editQuestion(i:number, change:Partial<CustomLiveQuestion>) {
    setCustom(items=>items.map((q,index)=>index===i?{...q,...change}:q));setError('');
  }
  function importQuestions(raw:string) {
    try {
      if(raw.length>200000)throw new Error('الملف أكبر من الحد المسموح.');
      const list=JSON.parse(raw);
      if(!Array.isArray(list)||list.length===0||list.length>50)throw new Error('أرسل قائمة فيها من سؤال واحد إلى خمسين.');
      const clean:CustomLiveQuestion[]=list.map((q:any)=>{
        if(!q || typeof q.question!=='string'||!Array.isArray(q.options))throw new Error('كل عنصر يحتاج إلى question وoptions وcorrectIndex.');
        const item={question:q.question,options:q.options,correctIndex:q.correctIndex};
        if(!customValid(item))throw new Error('راجع نص السؤال وأربعة خيارات مختلفة ورقم الإجابة من ٠ إلى ٣.');
        return {...item,question:item.question.trim(),options:item.options.map((o:string)=>o.trim())};
      });
      const kept=custom.filter(q=>q.question.trim() || q.options.some(o=>o.trim()));
      if(kept.length+clean.length>50)throw new Error('الحد الأعلى خمسون سؤالًا للجولة.');
      setCustom([...kept,...clean]);setError('');setImportOpen(false);setImportText('');
    } catch(e) {setError(e instanceof SyntaxError?'تنسيق الملف غير صحيح.':(e as Error).message);}
  }
  async function create(e:FormEvent) {
    e.preventDefault();if(busy||invalid)return;setBusy(true);setError('');
    try {
      const code=await createRoom('live',config.id,{title:title.trim(),source,categoryIds,levels,questionCount:roundCount,timer,points,speedBonus,shuffleQuestions,maxPlayers,customQuestions:usesCustom?custom:[]});
      location.hash='room/'+code;
    } catch(e) {setError((e as Error).message||'تعذّر إنشاء الغرفة. حاول مجددًا.');} finally {setBusy(false);}
  }
  return <section className="lm-game" dir="rtl">
    <nav className="lm-nav"><button type="button" onClick={onExit}><ArrowRight size={16}/> كل الألعاب</button><span><Radio size={15}/> تحدّي مباشر</span></nav>
    <header className="lm-hero"><div><span className="lm-eyebrow"><Zap size={15}/> مسابقة من جوالاتكم</span><h1>{config.title}<em>!</em></h1><p>سؤال واحد على الشاشة، وأربع إشارات على الجوال. من يلتقط الإجابة قبل البقية؟</p></div><div className="lm-signal-art" aria-hidden="true">{shapeIcons.map((Icon,i)=><span key={i} className={'lm-shape lm-shape-'+i}><Icon size={29}/></span>)}<b>لَمْحَة</b></div></header>
    <form className="lm-setup" onSubmit={create}>
      <div className="lm-main-stack">
        <section className="lm-panel"><div className="lm-section-heading"><span className="lm-index">١</span><div><h2>جهّز أسئلة السباق</h2><p>الأسئلة الخاصة تظهر في هذه الجولة فقط.</p></div></div>
          <div className="lm-source-switch">{([['bank','بنك المنصة',BookOpen],['both','مزيج من الاثنين',Layers],['custom','أسئلتي الخاصة',ListPlus]] as const).filter(([value])=>value==='bank'||settings.allowCustom!==false).map(([value,label,Icon])=><button type="button" key={value} aria-pressed={source===value} onClick={()=>{setSource(value);setError('');}}><Icon size={17}/>{label}</button>)}</div>
          {usesBank&&<div className="lm-bank">
            <details className="lm-bank-picker"><summary>
              <span className="lm-gallery-peek" aria-hidden="true">{(selectedStock.length?selectedStock:stocked).slice(0,3).map(c=><CategoryArt key={c.id} category={c}/>)}</span>
              <span className="lm-gallery-label"><b>مجالات الأسئلة</b><small>{selectedStock.length===stocked.length?'كل المجالات':arabicNumber(selectedStock.length)+' مجالات مختارة'} · اضغط للتعديل</small></span><ChevronDown size={20}/>
            </summary>
            <div className="lm-gallery-toolbar"><label className="lm-cat-search"><Search size={15}/><input aria-label="ابحث في مجالات لمحة" placeholder="ابحث عن مجال…" value={categorySearch} onChange={e=>setCategorySearch(e.target.value)}/></label>
              <button type="button" onClick={()=>setCategoryIds(selectedStock.length===stocked.length?[]:stocked.map(c=>c.id))}>{selectedStock.length===stocked.length?'إلغاء الكل':'تحديد الكل'}</button></div>
            <div className="lm-category-gallery">{visibleStock.map(c=>{
              const selected=categoryIds.includes(c.id), n=counts?levels.reduce((v,l)=>v+(counts[c.id]?.[l]??0),0):null;
              return <button key={c.id} className="lm-category-ticket" aria-pressed={selected} type="button" onClick={()=>setCategoryIds(xs=>selected?xs.filter(x=>x!==c.id):[...xs,c.id])}>
                <CategoryArt category={c}/><span className="lm-ticket-mark" aria-hidden="true">{selected&&<Check size={13}/>}</span>
                <b>{c.name}</b>{n!==null&&<small>{n?arabicNumber(n)+' سؤال':'لا أسئلة في المستوى المختار'}</small>}
              </button>;})}</div>
              {!visibleStock.length&&<p className="lm-empty-small">ما لقينا مجالًا بهذا الاسم.</p>}
            </details>
            <b className="lm-field-label">صعوبة الأسئلة</b><div className="lm-levels">{levelsList.map(l=><button type="button" key={l} aria-pressed={levels.includes(l)} onClick={()=>setLevels(xs=>xs.includes(l)?xs.filter(x=>x!==l):[...xs,l])}>{difficultyLabels[l]}</button>)}</div>
            {available!==null&&<p className="lm-bank-total"><BookOpen size={15}/>{arabicNumber(available)} سؤالًا متاحًا وفق اختيارك</p>}
          </div>}
        </section>
        {usesCustom&&<section className="lm-panel"><div className="lm-section-heading"><ListPlus/><div><h2>أسئلتك الخاصة</h2><p>اختر علامة الصح بجانب الحل المعتمد لكل سؤال.</p></div></div><div className="lm-question-editor">{custom.map((q,i)=><fieldset key={i}><legend>السؤال {arabicNumber(i+1)}</legend><div className="lm-item-tools"><input value={q.question} aria-label={`نص السؤال ${i+1}`} placeholder="اكتب نص السؤال…" maxLength={400} onChange={e=>editQuestion(i,{question:e.target.value})}/><button type="button" aria-label={`حذف السؤال ${i+1}`} onClick={()=>setCustom(items=>items.filter((_,index)=>index!==i))}><Trash2 size={18}/></button></div><div className="lm-option-fields">{q.options.map((o,oi)=>{const Icon=shapeIcons[oi];return <div key={oi}><button type="button" title="اعتماد الإجابة الصحيحة" aria-label={`الإجابة الصحيحة هي الخيار ${oi+1} للسؤال ${i+1}`} aria-pressed={q.correctIndex===oi} onClick={()=>editQuestion(i,{correctIndex:oi})}>{q.correctIndex===oi?<Check size={17}/>:<Icon size={15}/>}</button><input value={o} maxLength={160} aria-label={`الخيار ${oi+1} للسؤال ${i+1}`} placeholder={'الخيار '+arabicNumber(oi+1)} onChange={e=>editQuestion(i,{options:q.options.map((old,k)=>k===oi?e.target.value:old)})}/></div>;})}</div></fieldset>)}</div><div className="lm-buttons"><button type="button" className="lm-secondary" disabled={custom.length>=50} onClick={()=>setCustom(xs=>[...xs,newCustom()])}><Plus size={16}/> أضف سؤالًا</button><button type="button" className="lm-secondary" onClick={()=>setImportOpen(!importOpen)}><FileJson size={16}/> استيراد أسئلة</button></div>{importOpen&&<div className="lm-import"><p>ألصق قائمة الأسئلة بصيغة JSON. يبدأ ترقيم الإجابات من الصفر.</p><textarea dir="ltr" aria-label="نص استيراد الأسئلة" placeholder={'[{"question":"ما عاصمة عُمان؟","options":["مسقط","الدوحة","المنامة","الرياض"],"correctIndex":0}]'} value={importText} onChange={e=>setImportText(e.target.value)}/><div className="lm-buttons"><button type="button" className="lm-primary" onClick={()=>importQuestions(importText)}>إضافة القائمة</button><button type="button" className="lm-secondary" onClick={()=>importFile.current?.click()}>اختيار ملف</button></div><input hidden ref={importFile} type="file" accept=".json,application/json" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>200000){setError('الملف كبير جدًا.');return;}try{importQuestions(await f.text());}catch{setError('تعذّرت قراءة الملف.');}e.target.value='';}}/></div>}</section>}
      </div>
      <div className="lm-side-stack"><section className="lm-panel"><div className="lm-section-heading"><span className="lm-index">٢</span><div><h2>ضبط الجولة</h2><p>غرفة واحدة لكل أجهزة اللاعبين.</p></div></div>
        <label className="lm-field"><span>اسم الجولة</span><input value={title} onChange={e=>setTitle(e.target.value)} maxLength={80} required/></label>
        <div className="lm-two-fields"><label className="lm-field"><span><Layers size={14}/> عدد الأسئلة</span><input type="number" min="1" max="50" disabled={source==='custom'} value={roundCount} onChange={e=>setCount(Number(e.target.value))} required/></label><label className="lm-field"><span><Clock3 size={14}/> ثواني السؤال</span><input type="number" min="5" max="120" value={timer} onChange={e=>setTimer(Number(e.target.value))} required/></label></div><details className="lm-advanced"><summary>إعدادات إضافية <ChevronDown size={16}/></summary><div className="lm-two-fields"><label className="lm-field"><span><Crown size={14}/> نقاط السؤال</span><input type="number" min="10" max="5000" value={points} onChange={e=>setPoints(Number(e.target.value))} required/></label><label className="lm-field"><span><UsersRound size={14}/> حد اللاعبين</span><input type="number" min="1" max={playerCap} value={maxPlayers} onChange={e=>setMaxPlayers(Number(e.target.value))} required/></label></div>
        <label className="lm-toggle"><input type="checkbox" checked={speedBonus} onChange={e=>setSpeedBonus(e.target.checked)}/><span><b>مكافأة السرعة</b><small>الإجابة الصحيحة الأسرع تكسب نقاطًا أكثر.</small></span></label>
        <label className="lm-toggle"><input type="checkbox" checked={shuffleQuestions} onChange={e=>setShuffleQuestions(e.target.checked)}/><span><b>خلط ترتيب الأسئلة</b></span></label></details>
        {invalid&&<p className="lm-hint">{invalid}</p>}{error&&<p className="lm-error" role="alert">{error}</p>}
        <button type="submit" className="lm-primary lm-create" disabled={busy||!!invalid}>{busy?'نجهّز الغرفة…':'أنشئ غرفة لمحة'} <ArrowLeft size={18}/></button>
        <p className="lm-footnote"><Smartphone size={13}/> يظهر رمز الدخول بعد إنشاء الغرفة.</p>
      </section></div>
    </form>
  </section>;
}
