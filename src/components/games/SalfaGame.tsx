'use client';
import {useState} from 'react';
import {ArrowLeft,ArrowRight,BriefcaseBusiness,CarFront,Carrot,Check,Cherry,ChevronDown,Coffee,House,Laptop,MapPin,MessagesSquare,MessageCircleQuestion,Monitor,Paintbrush,PartyPopper,PawPrint,Plane,ScanFace,Settings2,Shirt,Smartphone,TreePine,Trophy,Tv,UsersRound,Utensils} from 'lucide-react';
import {createRoom} from '@/lib/room-client';
import {arabicNumber,type GameProps} from '@/lib/types';
import {salfaDefaults,getSalfaCatalog,salfaModeLabels} from '@/lib/salfa-content';
import SalfaArt from './SalfaArt';
import './salfa.css';

export type SalfaMode='classic'|'answers'|'drawing';
export const salfaModes=[
  {id:'classic' as const,icon:ScanFace,title:'كلاسيكي',hint:'اسأل، لمّح، وراقب',text:'الكل يعرف الكلمة إلا واحد. تكشفونه من أسئلته؟'},
  {id:'answers' as const,icon:MessageCircleQuestion,title:'الأجوبة',hint:'جوابك يمكن يفضحك',text:'كل واحد يجاوب سرًا. واحد وصله سؤال مختلف وهو ما يدري!'},
  {id:'drawing' as const,icon:Paintbrush,title:'الرسم',hint:'خط صغير… شك كبير',text:'نرسم مع بعض بالدور، وواحد يحاول يرسم وهو ما يعرف السالفة.'},
];
const numberSetting=(value:unknown,fallback:number)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;
const topicIcons:Record<string,typeof ScanFace>={Utensils,PawPrint,MapPin,BriefcaseBusiness,Trophy,House,CarFront,TreePine,Cherry,Carrot,Coffee,PartyPopper,Plane,Laptop,Tv,Shirt};
function TopicIcon({name}:{name:string}){const Icon=topicIcons[name]??MessagesSquare;return <Icon size={19} strokeWidth={1.7}/>;}

export default function SalfaGame({config,onExit,playerName=''}:GameProps&{playerName?:string}){
  const topics=getSalfaCatalog(config.settings).filter(t=>t.enabled);
  const allowedModes=Array.isArray(config.settings.allowedModes)?config.settings.allowedModes:salfaDefaults.allowedModes;
  const modes=salfaModes.filter(m=>allowedModes.includes(m.id));
  const [mode,setMode]=useState<SalfaMode>(modes[0]?.id??'classic');
  const [selected,setSelected]=useState<string[]>(topics.map(t=>t.id));
  const [title,setTitle]=useState('');
  const [hostPlays,setHostPlays]=useState(true),[hostName,setHostName]=useState(playerName.trim()||'المضيف');
  const [rounds,setRounds]=useState(numberSetting(config.settings.rounds,3));
  const [discussionTime,setDiscussionTime]=useState(numberSetting(config.settings.discussionTime,120));
  const [answerTime,setAnswerTime]=useState(numberSetting(config.settings.answerTime,60));
  const [drawTime,setDrawTime]=useState(numberSetting(config.settings.drawTime,30));
  const [voteTime,setVoteTime]=useState(numberSetting(config.settings.voteTime,30));
  const [guessTime,setGuessTime]=useState(numberSetting(config.settings.guessTime,30));
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const playable=topics.filter(t=>mode==='answers'?t.promptCount>0:t.wordCount>=4);
  const chosen=selected.filter(id=>playable.some(t=>t.id===id));
  function toggle(id:string){setSelected(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);}
  async function start(event:React.FormEvent){
    event.preventDefault();if(busy)return;setBusy(true);setError('');
    try{
      const code=await createRoom('salfa',config.id,{title:title.trim()||config.title,mode,rounds,categoryIds:chosen,discussionTime,answerTime,drawTime,voteTime,guessTime,hostPlays,hostName:hostPlays?hostName.trim():undefined});
      location.hash='room/'+code;
    }catch(e){setError(e instanceof Error?e.message:'تعذّر فتح الغرفة. جرّب مرة ثانية.');}finally{setBusy(false);}
  }
  return <section className="sf-shell sf-setup" dir="rtl">
    <nav className="sf-nav"><button type="button" onClick={onExit}><ArrowRight size={17}/>كل الألعاب</button><span><Smartphone size={15}/>جوّال لكل لاعب</span></nav>
    <header className="sf-hero"><div className="sf-hero-copy"><span className="sf-eyebrow"><MessagesSquare size={16}/>السالفة بينكم… والشك على واحد</span><h1>{config.title}</h1><p>نظرات، تلميحات، وضحكة تكشف صاحبها.<br/>مين فيكم يعرف السالفة… ومين يمشّيها؟</p><div className="sf-meta"><span><UsersRound size={16}/>٣–{arabicNumber(numberSetting(config.settings.maxPlayers,20))} لاعبًا</span><span><ScanFace size={16}/>سرّك في جوّالك</span></div></div><SalfaArt/></header>
    <form onSubmit={start} className="sf-setup-form">
      <section className="sf-panel"><div className="sf-section-head"><div><span className="sf-overline">١ · اختاروا الجو</span><h2>نفس الشك، ثلاث طرق</h2></div><span className="sf-counter">{arabicNumber(modes.length)} أنماط</span></div>
        <div className="sf-mode-grid">{modes.map(m=>{const Icon=m.icon;return <button className={'sf-mode '+(mode===m.id?'selected':'')} type="button" key={m.id} aria-pressed={mode===m.id} onClick={()=>setMode(m.id)}><span className="sf-mode-icon"><Icon size={26}/></span><span className="sf-mode-title"><b>{m.title}</b><small>{m.hint}</small></span><p>{m.text}</p><span className="sf-mode-check">{mode===m.id?<Check size={15}/>:<span/>}</span></button>;})}</div>
      </section>
      <section className="sf-panel"><div className="sf-section-head"><div><span className="sf-overline">٢ · وش سوالفكم؟</span><h2>المجالات اللي تعرفونها</h2><p>اختاروا مجالًا أو أكثر. نغيّر السالفة تلقائيًا كل جولة.</p></div><button type="button" className="sf-text-button" onClick={()=>setSelected(chosen.length===playable.length?[]:playable.map(t=>t.id))}>{chosen.length===playable.length?'إلغاء الكل':'تحديد الكل'}</button></div>
        <div className="sf-topic-grid">{playable.map((topic,i)=><button type="button" key={topic.id} className={'sf-topic '+(chosen.includes(topic.id)?'selected':'')} style={{'--sf-topic':topic.color} as React.CSSProperties} aria-pressed={chosen.includes(topic.id)} onClick={()=>toggle(topic.id)}><span className="sf-topic-number"><TopicIcon name={topic.icon}/></span><b>{topic.name}</b><span className="sf-topic-check">{chosen.includes(topic.id)?<Check size={15}/>:<span/>}</span></button>)}</div>
        {!playable.length&&<p className="sf-empty">لا توجد مجالات مفعّلة لهذا النمط. يقدر الأدمن يضيف المحتوى من لوحة التحكم.</p>}
      </section>
      <section className="sf-panel sf-launch"><div><span className="sf-overline">٣ · اجمعوا أصحابكم</span><h2>افتح الغرفة، وخلّهم يدخلون</h2><p>الكل يدخل بجواله، وتقدر تلعب معهم وتدير الجلسة في نفس الوقت.</p></div>
        <div className="sf-host-mode" role="group" aria-label="دور المضيف"><button type="button" className={hostPlays?'selected':''} aria-pressed={hostPlays} onClick={()=>setHostPlays(true)}><Smartphone size={22}/><span><b>ألعب مع المجموعة</b><small>لك بطاقة سرية وتصويت، وأنت تدير الجلسة</small></span>{hostPlays&&<Check size={17}/>}</button><button type="button" className={!hostPlays?'selected':''} aria-pressed={!hostPlays} onClick={()=>setHostPlays(false)}><Monitor size={22}/><span><b>شاشة عرض فقط</b><small>مناسب لو الشاشة ظاهرة للجميع؛ بدون بطاقة خاصة</small></span>{!hostPlays&&<Check size={17}/>}</button></div>
        <div className="sf-identity-fields"><label className="sf-field"><span>اسم الجلسة</span><input maxLength={80} value={title} placeholder={'مثل: '+config.title+' مع الشباب'} onChange={e=>setTitle(e.target.value)}/></label>{hostPlays&&<label className="sf-field"><span>اسمك بين اللاعبين</span><input maxLength={32} value={hostName} placeholder="اسمك في السالفة" required onChange={e=>setHostName(e.target.value)}/></label>}</div>
        <details className="sf-advanced"><summary><Settings2 size={17}/>الجولات والأوقات <ChevronDown size={16}/></summary><div className="sf-fields"><label className="sf-field"><span>عدد الجولات</span><input type="number" min={1} max={10} value={rounds} onChange={e=>setRounds(Number(e.target.value))} required/></label>{[{title:'وقت النقاش',value:discussionTime,set:setDiscussionTime,min:15,max:600,show:true},{title:mode==='classic'?'وقت السؤال':'وقت كتابة الجواب',value:answerTime,set:setAnswerTime,min:15,max:180,show:mode!=='drawing'},{title:'وقت رسمة كل لاعب',value:drawTime,set:setDrawTime,min:10,max:120,show:mode==='drawing'},{title:'وقت التصويت',value:voteTime,set:setVoteTime,min:15,max:120,show:true},{title:'وقت التخمين الأخير',value:guessTime,set:setGuessTime,min:10,max:120,show:mode!=='answers'}].filter(t=>t.show).map(t=><label key={t.title} className="sf-field"><span>{t.title}</span><div><input type="number" min={t.min} max={t.max} value={t.value} onChange={e=>t.set(Number(e.target.value))} required/><small>ثانية</small></div></label>)}</div></details>
        {error&&<p className="sf-error" role="alert">{error}</p>}
        <div className="sf-launch-bottom"><span>{arabicNumber(chosen.length)} مجالات · {salfaModeLabels[mode]} · {arabicNumber(rounds)} جولات</span><button className="sf-primary" disabled={busy||!chosen.length||!modes.length||hostPlays&&!hostName.trim()}>{busy?'نجهّز سوالفكم…':'افتح الغرفة'}<ArrowLeft size={19}/></button></div>
      </section>
    </form>
  </section>;
}
