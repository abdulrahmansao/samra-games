'use client';

import {useMemo, useState, type FormEvent} from 'react';
import TeamIdentityFields from './TeamIdentityFields';
import {ArrowLeft, ArrowRight, BellRing, Check, CircleHelp, Crown, Dices, Layers, Monitor, Plus, Search, Sparkles, Trophy, UsersRound, X, Zap} from 'lucide-react';
import type {Difficulty, GameProps} from '@/lib/types';
import {arabicNumber as n, shuffle} from '@/lib/types';
import {createRoom} from '@/lib/room-client';
import CategoryArt from '../CategoryArt';
import QuizGoalFields from './QuizGoalFields';
import './team-quiz.css';

const colors=['#426dcc','#cb694e','#3c886e','#9562ad','#aa752b','#377e92','#af587b','#657a43'];
const names=['النجوم','الأبطال','الصقور','الفرسان','العمالقة','الأمواج','الأقمار','القِمم'];
const modes=[
  {id:'verbal',label:'المضيف',text:'شاشة واحدة، وأنت تختار وتحكم.',icon:Monitor},
  {id:'phone',label:'قادة الفرق',text:'سؤال موجّه، وقائد الفريق يجيب.',icon:Crown},
  {id:'buzzer',label:'الجواب الأسرع',text:'أرسل جوابك مباشرة. أول جواب صحيح يكسب.',icon:Zap},
  {id:'bell',label:'جرس الأسبقية',text:'اضغط الجرس ثم أجب. النقاط للجواب الصحيح.',icon:BellRing},
] as const;
type Mode=typeof modes[number]['id'];
function getCounts(data:GameProps['data'],bell:boolean):Record<string,Partial<Record<Difficulty,number>>>{
  const projected=bell?data.quizBellCounts:data.quizCounts;
  if(projected)return projected;
  const counts:Record<string,Partial<Record<Difficulty,number>>>={};
  for(const q of data.questions){
    if(q.game!=='quiz'||!q.enabled||(bell&&q.format==='charade'))continue;
    const row=counts[q.categoryId]??={};row[q.difficulty]=(row[q.difficulty]??0)+1;
  }
  return counts;
}
export default function TeamQuizGame(props:GameProps){
  const {config,data,onExit}=props;
  const [mode,setMode]=useState<Mode>(()=>modes.find(m=>m.id===config.settings.mode)?.id??'verbal');
  const [title,setTitle]=useState(config.title);
  const catalogs=useMemo(()=>{
    const active=data.categories.filter(c=>c.enabled);
    const forMode=(bell:boolean)=>{
      const counts=getCounts(data,bell);
      return active.filter(c=>Object.values(counts[c.id]??{}).some(x=>x>0));
    };
    return {regular:forMode(false),bell:forMode(true)};
  },[data]);
  const [regularIds,setRegularIds]=useState(()=>catalogs.regular.slice(0,Math.max(4,Math.min(8,Number(config.settings.defaultCategoryCount)||6))).map(c=>c.id));
  const [bellIds,setBellIds]=useState<string[]|null>(null);
  const available=mode==='bell'?catalogs.bell:catalogs.regular;
  const validBellIds=useMemo(()=>catalogs.bell.map(c=>c.id),[catalogs]);
  const firstBellIds=[...regularIds.filter(id=>validBellIds.includes(id)),...validBellIds.filter(id=>!regularIds.includes(id))].slice(0,regularIds.length);
  const ids=mode==='bell'?bellIds??firstBellIds:regularIds;
  const setIds=mode==='bell'?setBellIds:setRegularIds;
  const [captains,setCaptains]=useState(config.settings.captainOnly===true);
  const [teams,setTeams]=useState(()=>names.slice(0,2).map((name,i)=>({name,color:colors[i]})));
  const [search,setSearch]=useState(''),[all,setAll]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const filtered=available.filter(c=>c.name.includes(search.trim()));
  const visible=all||search?filtered:filtered.filter((c,i)=>i<9||ids.includes(c.id));
  const defaultGoal=Number(config.settings.targetScore??2000);
  const [goal,setGoal]=useState<number|null>(defaultGoal);
  function toggle(id:string){
    if(ids.includes(id)){setIds(ids.filter(x=>x!==id));setError('');}
    else if(ids.length<8){setIds([...ids,id]);setError('');}
    else setError('اختر حتى ثماني فئات. أزل فئة لإضافة أخرى.');
  }
  async function create(e:FormEvent){
    e.preventDefault();if(busy)return;
    const titles=teams.map(t=>t.name.trim());
    if(!title.trim()||titles.some(t=>!t)||new Set(titles).size!==teams.length){setError('اكتب اسم الجلسة واسمًا مختلفًا لكل فريق.');return;}
    if(ids.length<4||ids.length>8){setError('اختر بين أربع وثماني فئات لبدء اللعبة.');return;}
    if(goal===null||!Number.isInteger(goal)||goal<0||goal>100000){setError('اختر لعبًا مفتوحًا أو اكتب هدفًا من نقطة إلى ١٠٠٬٠٠٠ نقطة.');return;}
    setError('');setBusy(true);
    try{
      const code=await createRoom('quiz',config.id,{title:title.trim(),mode,targetScore:goal,categoryIds:ids,teams:teams.map(t=>({...t,name:t.name.trim()})),...((mode==='buzzer'||mode==='bell')?{captainOnly:captains}:{})});
      location.hash='room/'+code;
    }catch(e){setError(e instanceof Error?e.message:'تعذّر إنشاء الجلسة.');}finally{setBusy(false);}
  }
  return <section className="tq-shell tq-studio" dir="rtl">
    <nav className="tq-nav"><button onClick={onExit}><ArrowRight size={16}/>كل الألعاب</button><span className="tq-eyebrow"><Sparkles size={14}/>مسابقة الفرق</span></nav>
    <header className="tq-studio-hero"><div><span className="tq-hero-kicker"><i/>ساحة المعلومات</span><h1>{config.title}</h1>
      <p>اختاروا فئاتكم. لكل سؤال قيمته، ولكل فريق دوره.</p></div>
      <div className="tq-ticket" aria-hidden="true"><i>✦</i><b>س <em>ج</em></b><small>٢٠٠ · ٤٠٠ · ٦٠٠</small></div>
    </header>
    <form className="tq-build" onSubmit={create}>
      <section className="tq-panel tq-catalog"><div className="tq-section-title"><div><span className="tq-overline">لوحة الأسئلة</span><h2>وش مجالاتكم؟</h2><p>اختاروا من ٤ إلى ٨ فئات. لكل فئة أسئلة بـ٢٠٠ و٤٠٠ و٦٠٠ نقطة.</p></div><strong aria-live="polite" className="tq-selection-count"><Layers size={16}/>{n(ids.length)} فئات</strong></div>
        <div className="tq-search tq-search-bar"><label><Search size={16}/><input aria-label="ابحث عن فئة" placeholder="ابحث عن فئة" value={search} onChange={e=>setSearch(e.target.value)}/></label>
          <button type="button" onClick={()=>{setIds(shuffle(available.map(c=>c.id)).slice(0,Math.max(4,Math.min(8,ids.length||6))));setError('');}}><Dices size={17}/>عشوائي</button>
        </div>
        <div className="tq-card-grid">{visible.map(c=><button type="button" className="tq-cat-choice" key={c.id} aria-label={c.name} aria-pressed={ids.includes(c.id)} onClick={()=>toggle(c.id)}>
          <span className="tq-artwell"><CategoryArt category={c}/><span className="tq-cat-check">{ids.includes(c.id)?<Check size={13}/>:<Plus size={13}/>}</span></span>
          <b>{c.name}</b></button>)}</div>
        {mode==='bell'&&<p className="tq-note">يعرض وضع الجرس الفئات التي فيها أسئلة قابلة للإجابة. بطاقات التمثيل الصامت خارج هذا الوضع.</p>}
        {!visible.length&&<p className="tq-note">ما لقينا فئة تطابق بحثك.</p>}
        {!search&&filtered.length>9&&<button className="tq-expand" aria-expanded={all} type="button" onClick={()=>setAll(!all)}>{all?'عرض فئات أقل':'عرض كل الفئات ('+n(filtered.length)+')'}</button>}
      </section>
      <div className="tq-stack tq-build-side">
        <section className="tq-panel"><span className="tq-overline">الفرق والشاشة</span><h2>جهّز اللمّة</h2>
          <label className="tq-field tq-name-field">اسم الجلسة<input maxLength={80} value={title} onChange={e=>setTitle(e.target.value)} required/></label>
          <h3 className="tq-subhead">أسماء الفرق وألوانها</h3>
          <div className="team-id-grid">{teams.map((team,i)=><TeamIdentityFields key={i} index={i} name={team.name} color={team.color}
            onName={name=>setTeams(teams.map((t,j)=>i===j?{...t,name}:t))} onColor={color=>setTeams(teams.map((t,j)=>i===j?{...t,color}:t))}>
            {teams.length>2&&<button type="button" className="tq-icon" aria-label={'إزالة الفريق '+n(i+1)} onClick={()=>setTeams(teams.filter((_,j)=>i!==j))}><X size={14}/></button>}
          </TeamIdentityFields>)}</div>
          {teams.length<8&&<button className="tq-text" type="button" onClick={()=>setTeams([...teams,{name:names.find(name=>!teams.some(t=>t.name===name))||'فريق '+n(teams.length+1),color:colors[teams.length]}])}><Plus size={14}/>أضف فريقًا</button>}
          <h3 className="tq-subhead">كيف بتلعبون؟</h3>
          <div className="tq-modes">{modes.map(m=><button key={m.id} type="button" aria-pressed={mode===m.id} onClick={()=>{setMode(m.id);setError('');}}><m.icon size={19}/><span><b>{m.label}</b><small>{m.text}</small></span><span className="tq-radio-dot"/></button>)}</div>
          <div className="tq-mode-compare"><span className="tq-overline">وضعان للسرعة بالجوال</span><p>في كليهما تتنافس الفرق على السؤال نفسه. في <b>الجواب الأسرع</b> ترسل الفرق إجاباتها فورًا، وأول إجابة صحيحة تكسب النقاط. في <b>جرس الأسبقية</b> تمنح أول ضغطة صاحبها حق الإجابة وحده، وتُحتسب النقاط إذا أجاب صاحب الجرس صح.</p></div>
          {(mode==='buzzer'||mode==='bell')&&<label className="tq-field tq-fast-policy">{mode==='bell'?'من يحق له ضغط الجرس؟':'من يرسل في سباق الإجابة؟'}<select value={captains?'leaders':'all'} onChange={e=>setCaptains(e.target.value==='leaders')}><option value="all">جميع اللاعبين</option><option value="leaders">قادة الفرق فقط</option></select></label>}
          {mode==='bell'&&<p className="tq-note">تظهر هوية صاحب أول ضغطة تصل إلى الخادم، ثم يجيب وحده. قد يختلف زمن وصول الضغطات باختلاف الاتصال.</p>}
          <QuizGoalFields value={goal} onChange={setGoal} defaultGoal={defaultGoal}/>
          {available.length<4&&<p className="tq-note">هذا الوضع يحتاج أربع فئات متاحة على الأقل. اختر وضعًا آخر أو أضف أسئلة إلى البنك.</p>}
          {error&&<p className="tq-error" role="alert">{error}</p>}
          <div className="tq-launch"><div><span><UsersRound size={15}/>{n(teams.length)} فرق</span><span><Trophy size={15}/>{goal===null?'أدخل هدف الفوز':goal>0?n(goal)+' للفوز':'لعب مفتوح'}</span></div>
            <button className="tq-primary" type="submit" disabled={busy||available.length<4}>{busy?'نجهّز اللوحة…':'أنشئ الجلسة'}<ArrowLeft size={17}/></button></div>
        </section>
        <details className="tq-detail tq-rules-short"><summary><CircleHelp size={15}/>كيف تلعبون؟</summary><div className="tq-detail-content"><p>صاحب الدور يختار الفئة وقيمة السؤال. قبل الكشف يستطيع تثبيت الحفرة أو مضاعفة النقاط مرة واحدة لكل مساعدة. إذا نجحت الحفرة يكسب النقاط وتُخصم من الفريق الذي اختاره.</p><p>في وضع المضيف، الاختيار والتحكيم على شاشة واحدة. في وضع الجوال يختار قائد الفريق، وفي الجواب الأسرع يرسل اللاعبون إجاباتهم. في جرس الأسبقية، أول من يصل ضغطه يحصل على حق الإجابة.</p></div></details>
      </div>
    </form>
  </section>;
}
