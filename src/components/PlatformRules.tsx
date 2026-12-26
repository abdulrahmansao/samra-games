'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {ArrowLeft,BellRing,BookOpen,Cast,Check,ChevronDown,CirclePlay,Gamepad2,Hash,Monitor,Settings2,ShieldCheck,Smartphone,UsersRound,X,Zap} from 'lucide-react';
import type {GameConfig,GameId} from '@/lib/types';
import {gameQuickStart} from '@/lib/game-quick-start';
import './platform-rules.css';

const rules:Record<GameId,string>={
  guess:'صورة سرية لكل لاعب. اختاروا المجال والوقت وحد الإخفاقات، ثم يختار كل لاعب صورته من جواله أو يحتفظ بالصورة العشوائية. اسألوا بصوتكم، وجاوبوا بنعم أو لا من الجوال؛ ينتقل الدور بعد الجواب أو انتهاء الوقت. اكتب تخمينك: الصحيح يحسم الجولة، والخاطئ يحسب إخفاقًا. لكل لاعب سكيب واحد طوال التحدي لتبديل هدفه. لا تحتاج النتيجة موافقة المضيف.',
  salfa:'اختاروا النمط والأقسام، ثم يدخل اللاعبون بالرمز. في الكلاسيكي يتبادل الجميع الأسئلة حول كلمة يعرفها الكل إلا لاعبًا واحدًا. في الأجوبة يجيب الجميع سرًّا عن سؤال، وأحدهم وصله سؤال مختلف دون أن يعرف. وفي الرسم تضيفون لمساتكم بالتناوب. بعدها تصوّتون على المشبوه، وللاعب المخفي تخمين أخير في الكلاسيكي والرسم. نقطة للتصويت الصحيح، ونقطة للهروب إذا صوّت أكثر من نصف اللاعبين على غيره، ونقطة للتخمين الصحيح.',
  letters:'انضمّوا إلى فريقين واضغطوا الجرس من جوالاتكم. أول ضغطة توقف كشف الكلمات. عند الخطأ أو انتهاء الوقت، يقرأ الفريق الثاني باقي السؤال. بعد القراءة يبدأ له وقت الإجابة كاملًا، وهو ١٠ ثوانٍ ما لم يغيّره المضيف. صِل طرفَي اللوحة بخلايا فريقك للفوز.',
  hive:'اختاروا من فريقين إلى أربعة وفئات الأسئلة. الإجابة الصحيحة تلوّن الخلية، والخطأ يُبقيها متاحة. أول فريق يجمع ست خلايا أو أكثر متصلة بالأضلاع يفوز، ولو التوت المجموعة داخل اللوحة. قبل البداية، اختاروا بطاقتي مساعدة على الأكثر لكل فريق من أصل سبع. يمكن استخدام درع لحماية إحدى خلاياكم، أو تسهيل السؤال بحذف خيارين أو إتاحة إجابتين.',
  quiz:'اختاروا مساعدات كل فريق قبل البداية. الحد الافتراضي أربع مساعدات ويمكن للأدمن تعديله. يمكن طلب محاولة ثانية أو منع فريق أو إسكات لاعب في سؤال واحد. اختاروا الفئات، ثم خلية من ٢٠٠ أو ٤٠٠ أو ٦٠٠ نقطة. يضبط المضيف هدف الفوز أو يترك اللعب مفتوحًا. تُحتسب الإجابة المرسلة فورًا في أوضاع الجوال.',
  crime:'انضموا برمز الغرفة أو اختاروا اللعب بجوال واحد. اعرف دورك سرًا، ثم شارك في النقاش والتصويت لاكتشاف المافيا.',
  live:'يعرض المضيف السؤال. اختر إجابتك من أربع بطاقات على جوالك. عند انتهاء الإجابات أو الوقت يظهر الحل والترتيب.',
  jarimah:'تبدأ ببطاقة سرّية، وقد يتبدّل دورك خلال ليلة واحدة. ناقش اللاعبين ثم صوّت على أساس ما حدث لبطاقاتكم. في شرح اللعبة ستجد الشخصيات وقدراتها ومتى تفوز.',
  words:'يحدّد المضيف المجالات أولًا. في وضع المضيف يمسح الممثّل وحده رمز دوره؛ وفي وضع الجوالات يختار القائد مشهده من المجالات المسموحة. مثّل بصمت قبل انتهاء الوقت.',
};

const journeys={
  host:{label:'أنا بجهّز اللعبة',Icon:Gamepad2,title:'جهّزها لهم بخطوات بسيطة',steps:[
    {Icon:Gamepad2,title:'اختَر جوّكم',text:'شوفوا عدد اللاعبين وطريقة اللعب، وافتحوا «شرح سريع» قبل ما تختارون.'},
    {Icon:Settings2,title:'اضبطوا الجولة',text:'سجّل دخولك وجهّز باقتك، ثم اختَر الفرق والوقت والخيارات المتاحة في اللعبة.'},
    {Icon:UsersRound,title:'اجمعوا اللاعبين وابدأوا',text:'إذا اخترتم اللعب بالجوالات، شاركوا رمز الغرفة أو رابطها. وفي اللعب بجهاز واحد اتبعوا تعليمات اللعبة.'},
  ],note:'المضيف يجهّز الجلسة ويتحكم بها. بعض الألعاب تسمح له يلعب معكم، وبعض الأوضاع مخصّصة للإدارة فقط.'},
  player:{label:'معي رمز غرفة',Icon:Smartphone,title:'ادخل باسمك وخذ مكانك',steps:[
    {Icon:Hash,title:'افتح الدعوة',text:'امسح QR أو افتح رابط المضيف. معك أرقام؟ افتح «رمز غرفة» واكتب رمز الجلسة.'},
    {Icon:UsersRound,title:'اكتب اسمك',text:'تقدر تنضم كضيف. اختَر فريقك إذا طلبت اللعبة، وتأكد أن اسمك ظاهر في الانتظار.'},
    {Icon:Check,title:'انتظر البداية',text:'المضيف يبدأ الجولة. تابع المطلوب على جوالك، وخَلّ دورك أو بطاقتك السرّية لك وحدك.'},
  ],note:'الدخول للغرفة يختلف عن إنشاء جلسة. إذا معك دعوة، ما تحتاج تبدأ لعبة جديدة.'},
  screen:{label:'نبي شاشة للجميع',Icon:Monitor,title:'شاشة للّمة… والأسرار بالجوال',steps:[
    {Icon:Cast,title:'افتح «الشاشة»',text:'من أدوات الجلسة، يفتح المضيف زر «الشاشة» إذا كان متاحًا في نمط اللعب.'},
    {Icon:Monitor,title:'اربط جهاز العرض',text:'اختَر شاشة متوافقة إذا ظهر الخيار، أو افتح رابط العرض على التلفزيون وأدخل رمز الربط الظاهر للمضيف.'},
    {Icon:ShieldCheck,title:'خلّوا التحكم مع المضيف',text:'صفحة العرض مخصّصة للجميع. لا تعكس شاشة تحكم المضيف كاملة إذا فيها بطاقات أو إجابات سرّية.'},
  ],note:'الشاشة الكبيرة اختيارية. طريقة الربط تعتمد على المتصفح والجهاز، و«عرض كامل» يكبّر اللعب على جهازك الحالي.'},
} as const;
type Journey=keyof typeof journeys;

export default function PlatformRules({games,onClose,onGuide,onPlay,onJoin}:{games:GameConfig[];onClose:()=>void;onGuide:(game:GameConfig)=>void;onPlay:()=>void;onJoin?:()=>void}){
  const ref=useRef<HTMLDialogElement>(null),id=useId();
  const opener=useRef(typeof document==='undefined'?null:document.activeElement as HTMLElement|null);
  const [journey,setJourney]=useState<Journey>('host');
  const selected=journeys[journey];
  useEffect(()=>{
    const node=ref.current,previous=opener.current;
    if(!node)return;
    node.showModal();
    return ()=>{node.close();if(previous?.isConnected)previous.focus({preventScroll:true});};
  },[]);
  return <dialog ref={ref} className="srules" aria-labelledby={id} onCancel={event=>{event.preventDefault();onClose();}} onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
    <div className="srules-inner"><header><div><span className="section-kicker"><BookOpen size={16}/> دليل ألعاب سمرة</span><h2 id={id}>أول سمرة لكم؟</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="إغلاق الدليل" autoFocus><X size={19}/></button></header>
    <p className="srules-intro">اختَر اللي تحتاجه، ونمشيها خطوة بخطوة. تقدر ترجع للدليل بأي وقت من «كيف نلعب؟».</p>
    <div className="srules-journeys" role="group" aria-label="وش تحتاج تبدأ؟">{(Object.keys(journeys) as Journey[]).map(key=>{const {Icon,label}=journeys[key];return <button type="button" key={key} aria-pressed={journey===key} aria-controls={id+'-journey'} onClick={()=>setJourney(key)}><Icon size={20}/>{label}</button>;})}</div>
    <section className="srules-start" id={id+'-journey'} aria-labelledby={id+'-start-title'}>
      <h3 id={id+'-start-title'}>{selected.title}</h3>
      <ol>{selected.steps.map(({Icon,title,text},i)=><li key={journey+title}><span className="srules-start-art" aria-hidden="true"><Icon size={30} strokeWidth={1.7}/><i>{(i+1).toLocaleString('ar-SA')}</i></span><div><h4>{title}</h4><p>{text}</p></div></li>)}</ol>
      <p className="srules-start-note"><ShieldCheck size={17}/>{selected.note}</p>
      {journey==='player'&&onJoin?<button type="button" className="button primary" onClick={onJoin}>أدخل رمز الغرفة<ArrowLeft size={16}/></button>:journey==='host'?<button type="button" className="button primary" onClick={onPlay}>اختَر لعبة<ArrowLeft size={16}/></button>:null}
    </section>
    <h3 className="srules-games-title">اختر لعبتك واعرف هدفها</h3><p>الملخّص يكفي للبداية، والتفاصيل في شرح كل لعبة.</p>
    <div className="srules-games">{games.map(game=><details key={game.id} name="samra-game-rules"><summary><span><b>{game.title}</b><small>{game.players} · {game.duration}</small></span><ChevronDown size={19}/></summary><div className="srules-game-detail"><p className="srules-game-goal"><strong>كيف نفوز؟</strong> {gameQuickStart[game.engine].goal}</p><p>{rules[game.engine]}</p>
      {game.settings.guideEnabled!==false&&<button type="button" className="srules-guide" onClick={()=>onGuide(game)} aria-label={'مشاهدة شرح '+game.title}><CirclePlay size={17}/> شرح اللعبة خطوة بخطوة</button>}</div></details>)}</div>
    {games.some(g=>g.engine==='quiz')&&<details className="srules-race"><summary>وش الفرق بين الجرس والجواب الأسرع؟<ChevronDown size={18}/></summary>
      <p>يتشابه الوضعان في أن الجميع يرى السؤال نفسه ويتنافس من جواله. الفرق في اللحظة التي تحسم الدور.</p>
      <div className="srules-types"><article><Zap size={20}/><b>الجواب الأسرع</b><p>أرسل إجابتك مباشرة. أول إجابة صحيحة تكسب النقاط، حتى لو سبقها جواب خاطئ.</p></article>
      <article><BellRing size={20}/><b>جرس الأسبقية</b><p>اضغط أولًا لتأخذ حق الإجابة وحدك. لا تكسب النقاط بالضغطة؛ تكسبها إذا أجبت صح.</p></article></div></details>}
    <p className="rules-note"><ShieldCheck size={16}/>تلقى غرفك وجولاتك المحفوظة في «جلساتي». داخل اللعبة، زر «شرح سريع» يرجّعك لطريقتها.</p></div>
  </dialog>;
}
