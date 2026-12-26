'use client';
import {useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,ArrowRight,Check,ChevronDown,Hexagon,Layers3,Monitor,Plus,Smartphone,X} from 'lucide-react';
import {arabicNumber as n,type GameProps} from '@/lib/types';
import {createRoom} from '@/lib/room-client';
import {minimumHiveQuestions} from '@/lib/room-types';
import {HIVE_POWER_IDS,HIVE_POWER_LIMIT,isHivePower} from '@/lib/hive-powers';
import CategoryArt from '../CategoryArt';
import TeamIdentityFields from './TeamIdentityFields';
import './hive.css';

const colors=['#477edf','#eb7358','#46ad97','#b67de2'],names=['البرق','الشعلة','الموج','البنفسج'];
function HiveMark(){
  const claimed=new Set([3,4,7,8,12,13]);
  return <svg className="hv-mark" viewBox="0 0 258 188" aria-hidden="true">
    {Array.from({length:20},(_,i)=>{
      const x=22+i%5*44+(Math.floor(i/5)%2)*22,y=25+Math.floor(i/5)*39;
      return <g key={i} transform={'translate('+x+' '+y+')'}><path d="M0 -24 20.8 -12 20.8 12 0 24 -20.8 12 -20.8 -12Z" fill={claimed.has(i)?'#f3c85e':'#263956'} stroke={claimed.has(i)?'#ffe6a6':'#4c6385'}/>{claimed.has(i)&&<circle r="3" fill="#735617"/>}</g>;
    })}
  </svg>;
}
export default function HiveGame({config,data,onExit}:GameProps){
  const settings=config.settings||{},categories=data.categories.filter(cat=>cat.enabled);
  const counts=data.hiveCounts??{};
  const total=(id:string)=>Object.values(counts[id]??{}).reduce<number>((sum,c)=>sum+Number(c||0),0);
  const stocked=categories.filter(cat=>total(cat.id)>0);
  const [ids,setIds]=useState<string[]>(()=>stocked.filter(cat=>Array.isArray(settings.categoryIds)&&settings.categoryIds.includes(cat.id)).map(cat=>cat.id));
  const [title,setTitle]=useState(config.title||'خلية+'),[mode,setMode]=useState<'host'|'phones'>(settings.mode==='phones'?'phones':'host');
  const [seconds,setSeconds]=useState(Number(settings.seconds??45));
  const availablePowers=Array.isArray(settings.powers)?settings.powers.filter(isHivePower):HIVE_POWER_IDS;
  const [powerLimit,setPowerLimit]=useState(()=>Math.min(availablePowers.length,Number.isInteger(settings.powerLimit)&&settings.powerLimit>=0?settings.powerLimit:HIVE_POWER_LIMIT));
  const [teams,setTeams]=useState(()=>names.slice(0,2).map((name,i)=>({name,color:colors[i]})));
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),lock=useRef(false);
  const bank=ids.reduce((sum,id)=>sum+total(id),0),minimum=minimumHiveQuestions(teams.length);
  function toggle(id:string){setIds(old=>old.includes(id)?old.filter(v=>v!==id):[...old,id]);}
  async function create(e:FormEvent){
    e.preventDefault();if(lock.current||bank<minimum)return;
    const teamNames=teams.map(t=>t.name.trim());
    if(new Set(teamNames).size!==teams.length||teamNames.some(name=>!name)){setError('اكتب اسمًا مختلفًا لكل فريق.');return;}
    lock.current=true;setBusy(true);setError('');
    try{
      const code=await createRoom('hive',config.id,{title:title.trim()||config.title,names:teamNames,colors:teams.map(t=>t.color),categoryIds:ids,mode,seconds,powerLimit});
      location.hash='room/'+code;
    }catch(e){setError(e instanceof Error?e.message:'تعذّر إنشاء الجلسة.');}
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="hv-game" dir="rtl"><nav className="hv-nav"><button onClick={onExit}><ArrowRight size={16}/>كل الألعاب</button><span><Hexagon size={15}/>تحدّي المعرفة</span></nav>
    <header className="hv-hero"><div><span className="hv-kicker"><Layers3 size={16}/> تكتيك وأسئلة</span><h1>{config.title}</h1><p>اختر خلية، أجب عن سؤالها وضمّها إلى فريقك. أول فريق يجمع ست خلايا متلامسة يفوز، أينما كان موقعها.</p><div className="hv-tags"><span>٣٦ خلية</span><span>٢ إلى ٤ فرق</span><span>٣ قيم للأسئلة</span></div></div><HiveMark/></header>
    <form onSubmit={create} className="hv-setup"><section className="hv-panel"><span className="hv-step">١ · المجالات</span><h2>ماذا تعرف فرقكم؟</h2><p>يختار المضيف المجالات قبل بدء اللعب. تظهر قيم الأسئلة تلقائيًا على اللوحة.</p>
      <div className="hv-domain-tools"><b>{n(ids.length)} مجالات مختارة</b><button type="button" onClick={()=>setIds(ids.length===stocked.length?[]:stocked.map(c=>c.id))}>{ids.length===stocked.length&&ids.length?'إلغاء الاختيار':'اختيار الكل'}</button></div>
      <div className="hv-categories" role="group" aria-label="مجالات الخلية">{stocked.map(c=><button key={c.id} type="button" aria-pressed={ids.includes(c.id)} onClick={()=>toggle(c.id)}>
        <CategoryArt category={c}/><span><b>{c.name}</b><small>{n(total(c.id))} سؤال</small></span><i>{ids.includes(c.id)?<Check size={15}/>:<Plus size={15}/>}</i></button>)}</div>
      {!stocked.length&&<p role="status">لا توجد أسئلة متاحة. أضف أسئلة إلى المجالات من لوحة الإدارة.</p>}
      <div className="hv-bank" aria-live="polite">{bank>=minimum?<Check size={16}/>:<Layers3 size={16}/>} {bank>=minimum?n(bank)+' سؤالًا متاحًا للوحة':'اختر مجالات تحتوي على '+n(minimum)+' سؤالًا على الأقل. المتاح الآن '+n(bank)+'.'}</div>
    </section><section className="hv-panel"><span className="hv-step">٢ · الجلسة</span><h2>اجمع فرق التحدّي</h2>
      <label className="hv-field">اسم الجلسة<input value={title} onChange={e=>setTitle(e.target.value)} required maxLength={80}/><small>تجد الجلسة بهذا الاسم في سجل الألعاب.</small></label>
      <div className="hv-modes" role="group" aria-label="طريقة اللعب">{(['host','phones'] as const).map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>
        {m==='host'?<Monitor/>:<Smartphone/>}<b>{m==='host'?'شاشة المضيف':'جوالات الفرق'}</b><small>{m==='host'?'المضيف يفتح الخلايا ويحكم الإجابة الشفهية.':'ينضم اللاعبون برمز ويختار فريق الدور من جواله.'}</small></button>)}</div>
      <div className="hv-team-inputs">{teams.map((t,i)=><TeamIdentityFields key={i} index={i} name={t.name} color={t.color}
        onName={name=>setTeams(teams.map((v,j)=>j===i?{...v,name}:v))} onColor={color=>setTeams(teams.map((v,j)=>j===i?{...v,color}:v))}>
        {teams.length>2&&<button type="button" aria-label={'إزالة فريق '+t.name} onClick={()=>setTeams(teams.filter((_,j)=>j!==i))}><X size={14}/></button>}
      </TeamIdentityFields>)}</div>
      {teams.length<4&&<button type="button" className="hv-link" onClick={()=>{const i=names.findIndex(name=>!teams.some(t=>t.name===name));setTeams([...teams,{name:names[i],color:colors.find(c=>!teams.some(t=>c===t.color))??colors[i]}]);}}><Plus size={15}/>أضف فريقًا</button>}
      <label className="hv-field">بطاقات المساعدة لكل فريق<select aria-label="بطاقات المساعدة لكل فريق" value={powerLimit} onChange={e=>setPowerLimit(Number(e.target.value))}>{Array.from({length:availablePowers.length+1},(_,limit)=><option key={limit} value={limit}>{limit===0?'دون بطاقات':n(limit)+' بطاقات كحد أقصى'}</option>)}</select><small>{mode==='phones'?'كل فريق يختار بطاقاته من جواله في الردهة.':'اختاروا بطاقات كل فريق من شاشة المضيف في الردهة.'}</small></label>
      <details className="hv-help"><summary><ChevronDown size={15}/> وقت السؤال · {n(seconds)} ثانية</summary>
        <label className="hv-field">ثواني الإجابة<input type="number" min={10} max={120} required value={seconds||''} onChange={e=>setSeconds(Number(e.target.value))} onBlur={()=>setSeconds(v=>Number.isFinite(v)?Math.min(120,Math.max(10,Math.round(v))):45)}/></label></details>
      <details className="hv-help"><summary><ChevronDown size={15}/> كيف نلعب؟</summary><p>يتناوب كل فريق في اختيار خلية. الإجابة الصحيحة تحجز الخلية وتضيف ٢٠٠ أو ٤٠٠ أو ٦٠٠ نقطة حسب الصعوبة. اربط ست خلايا من لونك بأضلاع مشتركة، حتى لو تفرّعت المجموعة أو ابتعدت عن الحواف.</p><p>في الردهة يختار كل فريق بطاقاته ضمن العدد الذي تحدده. كل بطاقة تُستخدم مرة واحدة.</p></details>
      {error&&<p role="alert" className="hv-error">{error}</p>}
      <button className="hv-primary hv-launch" disabled={busy||bank<minimum}>{busy?'نجهّز الخلايا…':'أنشئ جلسة خلية+'}<ArrowLeft size={18}/></button>
    </section></form>
  </section>;
}
