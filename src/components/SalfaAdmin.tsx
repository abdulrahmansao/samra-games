'use client';
import {useEffect,useMemo,useState} from 'react';
import {BookOpen,Check,ClipboardCheck,EyeOff,MessagesSquare,Plus,ScanSearch,Settings2,Shapes,Sparkles,Trash2,TriangleAlert} from 'lucide-react';
import {arabicNumber,type GameConfig} from '@/lib/types';
import {getSalfaTopics,getSalfaPrompts} from '@/lib/salfa-bank';
import {SALFA_MODES,salfaDefaults,salfaModeLabels,scanSalfaDuplicates,type SalfaTopic,type SalfaPrompt,type SalfaMode} from '@/lib/salfa-content';
import './salfa-admin.css';

const icons=[['MessagesSquare','سوالف'],['Utensils','أكلات'],['PawPrint','حيوانات'],['MapPin','أماكن'],['BriefcaseBusiness','مهن'],['Trophy','رياضة'],['House','بيت'],['CarFront','مواصلات'],['TreePine','طبيعة'],['Cherry','فواكه'],['Carrot','خضار'],['Coffee','مشروبات'],['PartyPopper','وناسة'],['Plane','سفر'],['Laptop','تقنية'],['Tv','كرتون'],['Shirt','ملابس']];
const parseWords=(text:string)=>text.split(/\r?\n/).map(word=>word.trim()).filter(Boolean);
const makeId=(prefix:string)=>prefix+'-'+crypto.randomUUID();
function WordList({words,onChange}:{words:string[];onChange:(words:string[])=>void}){
 const [text,setText]=useState(words.join('\n'));
 useEffect(()=>{if(JSON.stringify(parseWords(text))!==JSON.stringify(words))setText(words.join('\n'));},[words]);
 return <label className="salfa-admin-wordlist">الكلمات السرية <span>كل كلمة أو اسم في سطر مستقل</span>
  <textarea rows={9} maxLength={7400} value={text} placeholder={'كلمة أولى\nكلمة ثانية\nكلمة ثالثة'} onChange={e=>{setText(e.target.value);onChange(parseWords(e.target.value));}}/>
  <small>{arabicNumber(words.length)} من ١٠٠ كلمة · أضف ٤ كلمات على الأقل، ويفضل ٨ أو أكثر، لتحدّي التخمين في الكلاسيكي والرسم.</small>
 </label>;
}
export default function SalfaAdmin({game,update}:{game:GameConfig;update:(key:string,value:unknown)=>void}){
 const settings=game.settings,topics=getSalfaTopics(settings),prompts=getSalfaPrompts(settings);
 const [selected,setSelected]=useState(topics[0]?.id??''),[tab,setTab]=useState<'words'|'answers'>('words'),[checked,setChecked]=useState(false);
 const topic=topics.find(item=>item.id===selected)??topics[0];
 const modes:SalfaMode[]=settings.allowedModes??salfaDefaults.allowedModes;
 const duplicates=useMemo(()=>scanSalfaDuplicates(topics,prompts),[topics,prompts]);
 const topicPrompts=topic?prompts.filter(p=>p.categoryId===topic.id):[];
 function changeTopic(patch:Partial<SalfaTopic>){if(topic)update('salfaTopics',topics.map(t=>t.id===topic.id?{...t,...patch}:t));}
 function changePrompt(id:string,patch:Partial<SalfaPrompt>){update('salfaPrompts',prompts.map(p=>p.id===id?{...p,...patch}:p));}
 function addTopic(){
  const id=makeId('topic');let name='قسم جديد',n=1;while(topics.some(t=>t.name===name))name='قسم جديد '+(++n);
  update('salfaTopics',[...topics,{id,name,icon:'MessagesSquare',color:'#dc795d',enabled:false,words:[]}]);setSelected(id);setTab('words');
 }
 function removeTopic(){if(!topic)return;update('salfaTopics',topics.filter(t=>t.id!==topic.id));update('salfaPrompts',prompts.filter(p=>p.categoryId!==topic.id));setSelected(topics.find(t=>t.id!==topic.id)?.id??'');}
 const numberField=(key:keyof typeof salfaDefaults,label:string,min:number,max:number)=> <label key={key}>{label}<input type="number" min={min} max={max} step={1} required value={Number(settings[key]??salfaDefaults[key])} onChange={e=>update(key,e.target.value===''?'':Number(e.target.value))}/></label>;
 return <section className="salfa-admin">
  <div className="salfa-admin-intro"><span><MessagesSquare size={25}/></span><div><h3>كل سالفة، على مزاجكم</h3><p>أدر الأقسام والكلمات وأسئلة الأجوبة. تتأثر الجلسات الجديدة بتعديلاتك، وتبقى الجلسات الجارية محفوظة كما بدأت.</p></div></div>
  <fieldset className="salfa-admin-modes"><legend>الأنماط المتاحة للمضيف</legend>{SALFA_MODES.map(mode=><label key={mode}><input type="checkbox" checked={modes.includes(mode)} disabled={modes.length===1&&modes.includes(mode)} onChange={()=>update('allowedModes',modes.includes(mode)?modes.filter(m=>m!==mode):[...modes,mode])}/><span>{salfaModeLabels[mode]}</span></label>)}</fieldset>
  <div className="ad-fields-two">{numberField('rounds','عدد الجولات الافتراضي',1,10)}{numberField('maxPlayers','الحد الأعلى للاعبين',3,20)}</div>
  <details className="ad-rule-details"><summary><Settings2 size={16}/> أوقات المراحل والصوت</summary><div className="ad-fields-two">
   {numberField('discussionTime','النقاش · بالثواني',15,600)}{numberField('answerTime','كتابة الجواب · بالثواني',15,180)}{numberField('drawTime','دور الرسم · بالثواني',10,120)}{numberField('voteTime','التصويت · بالثواني',15,120)}{numberField('guessTime','التخمين الأخير · بالثواني',10,120)}
   <label className="salfa-admin-check"><input type="checkbox" checked={settings.soundEnabled!==false} onChange={e=>update('soundEnabled',e.target.checked)}/>تفعيل مؤثرات اللعبة</label>
  </div><p className="ad-help">تنتهي مراحل الإجابة والتصويت فور اكتمال مشاركة الجميع؛ المؤقت حد أقصى للانتظار.</p></details>
  <div className="salfa-admin-bank-head"><div><h3><BookOpen size={18}/> بنك السوالف</h3><span>{arabicNumber(topics.length)} قسم · {arabicNumber(topics.reduce((n,t)=>n+t.words.length,0))} كلمة · {arabicNumber(prompts.length)} زوج أسئلة</span></div><button type="button" className="ad-btn" onClick={()=>setChecked(true)}><ScanSearch size={16}/>فحص التكرار</button></div>
  {(checked||duplicates.length>0)&&<div className={'salfa-admin-report '+(duplicates.length?'has-duplicates':'')} role="status">{duplicates.length?<TriangleAlert size={19}/>:<ClipboardCheck size={19}/>}<div><strong>{duplicates.length?'عثرنا على '+arabicNumber(duplicates.length)+' تكرار':'البنك خالٍ من التكرار'}</strong><p>{duplicates.length?'عدّل المحتوى المكرر قبل الحفظ.':'يُفحص البنك تلقائيًا عند كل تعديل وعند الحفظ.'}</p>{duplicates.length>0&&<ul>{duplicates.slice(0,8).map((d,i)=><li key={i}>{d.kind==='category'?'قسم':d.kind==='word'?'كلمة':'زوج أسئلة'}: {d.text}</li>)}</ul>}</div></div>}
  <div className="salfa-admin-select"><label>القسم الذي تريد تعديله<select value={topic?.id??''} onChange={e=>setSelected(e.target.value)}>{topics.map(t=><option value={t.id} key={t.id}>{t.name||'قسم بلا اسم'}{t.enabled?'':' · معطّل'}</option>)}</select></label><button type="button" className="ad-btn" disabled={topics.length>=40} onClick={addTopic}><Plus size={16}/>قسم جديد</button></div>
  {topic&&<div className="salfa-admin-topic">
   <div className="salfa-admin-topic-head"><span className="salfa-admin-topic-mark" style={{background:topic.color}}><Shapes size={22}/></span><strong>{topic.name||'قسم جديد'}</strong><label className="salfa-admin-check"><input type="checkbox" checked={topic.enabled} onChange={e=>changeTopic({enabled:e.target.checked})}/>{topic.enabled?'مفعّل':'معطّل'}</label></div>
   <div className="ad-fields-two"><label>اسم القسم<input maxLength={48} required value={topic.name} onChange={e=>changeTopic({name:e.target.value})}/></label><label>رمز القسم<select value={topic.icon} onChange={e=>changeTopic({icon:e.target.value})}>{icons.map(([value,name])=><option value={value} key={value}>{name}</option>)}</select></label></div>
   <label className="salfa-admin-color">لون القسم<input type="color" value={topic.color} onChange={e=>changeTopic({color:e.target.value})}/></label>
   <div className="salfa-admin-tabs"><button type="button" aria-pressed={tab==='words'} onClick={()=>setTab('words')}><Sparkles size={16}/>كلمات الكلاسيكي والرسم</button><button type="button" aria-pressed={tab==='answers'} onClick={()=>setTab('answers')}><MessagesSquare size={16}/>أسئلة الأجوبة</button></div>
   {tab==='words'?<WordList key={topic.id} words={topic.words} onChange={words=>changeTopic({words})}/>:<div className="salfa-admin-pairs"><p className="ad-help">اكتب سؤالين مختلفين ينتجان إجابات من النوع نفسه. يرى اللاعب سؤاله فقط، ولا يعرف من حصل على السؤال المختلف.</p>
    {topicPrompts.map((prompt,i)=><div className="salfa-admin-pair" key={prompt.id}><div><b>زوج الأسئلة {arabicNumber(i+1)}</b><label className="salfa-admin-check"><input type="checkbox" checked={prompt.enabled} onChange={e=>changePrompt(prompt.id,{enabled:e.target.checked})}/>مفعّل</label><button type="button" className="ad-icon ad-danger" aria-label={'حذف زوج الأسئلة '+arabicNumber(i+1)} onClick={()=>update('salfaPrompts',prompts.filter(p=>p.id!==prompt.id))}><Trash2 size={16}/></button></div>
     <label><MessagesSquare size={15}/>سؤال المجموعة<textarea rows={2} required maxLength={240} value={prompt.question} onChange={e=>changePrompt(prompt.id,{question:e.target.value})}/></label><label><EyeOff size={15}/>سؤال اللاعب المختلف<textarea rows={2} required maxLength={240} value={prompt.outsiderQuestion} onChange={e=>changePrompt(prompt.id,{outsiderQuestion:e.target.value})}/></label>
    </div>)}
    {!topicPrompts.length&&<p className="salfa-admin-empty">هذا القسم لا يحتوي على أسئلة للأجوبة بعد.</p>}
    <button className="ad-btn" type="button" disabled={prompts.length>=400} onClick={()=>update('salfaPrompts',[...prompts,{id:makeId('prompt'),categoryId:topic.id,question:'',outsiderQuestion:'',enabled:true}])}><Plus size={16}/>أضف زوج أسئلة</button>
   </div>}
   <details className="salfa-admin-remove"><summary><Trash2 size={14}/>حذف هذا القسم</summary><p>يحذف «{topic.name}» وكلماته وأزواج أسئلته من مسودة البنك. اعتمد الإعدادات ثم احفظ لتطبيق الحذف.</p><button className="ad-btn ad-danger" type="button" disabled={topics.length===1} onClick={removeTopic}>حذف القسم ومحتواه</button></details>
  </div>}
  <p className="salfa-admin-save-note"><Check size={16}/>بعد التعديل اضغط «اعتماد الإعدادات» ثم «حفظ التعديلات».</p>
 </section>;
}
