'use client';
import {useEffect,useRef,useState} from 'react';
import {useNavigate} from '@tanstack/react-router';
import {sessionTarget} from '@/lib/session-links';
import {ArrowLeft,ArrowRight,Check,CheckCheck,ChevronLeft,Crown,EyeOff,Flag,Image as ImageIcon,LockKeyhole,MessagesSquare,Play,RotateCcw,ShieldCheck,Sparkles,Target,Trophy,UsersRound,X} from 'lucide-react';
import {useRoom} from '@/lib/room-client';
import {arabicNumber} from '@/lib/types';
import {guessDifficultyLabels} from '@/lib/guess-content';
import type {GuessPublicCard,GuessView as GuessViewModel} from '@/lib/guess-room';
import {playGameCue,useStageSound} from '@/hooks/use-game-audio';
import {guessHasAudioWinner} from '@/lib/room-audio-policy';
import RoomInvite from '../RoomInvite';
import WinnerStage from '../WinnerStage';
import GuessArt from './GuessArt';
import GuessInteractiveTurn,{GuessChoices,GuessStrikes} from './GuessInteractiveTurn';
import './guess.css';

function Avatar({name,second=false}:{name:string;second?:boolean}){return <span className={'gi-avatar '+(second?'gi-avatar-teal':'')} aria-hidden="true">{name.trim().slice(0,1)}</span>;}
export function GuessPhoto({card,publicReveal=false}:{card:GuessPublicCard;publicReveal?:boolean}){
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[card.imageUrl]);
  return <figure className={'gi-photo '+(publicReveal?'gi-photo-public':'')}>
    <div className="gi-photo-image">{failed?<div className="gi-image-failed"><ImageIcon size={38}/><p>تعذّر تحميل الصورة</p><small>الكلمة تحتها محفوظة</small></div>:<img src={card.imageUrl} alt={card.label} decoding="async" onError={()=>setFailed(true)}/>}<span><ImageIcon size={14}/>{publicReveal?'انكشفت الصورة':'صورتك السرّية'}</span></div>
    <figcaption><span>{publicReveal?'كانت الصورة':'احفظها… وخبّها'}</span><strong>{card.label}</strong>{card.attribution&&<details className="gi-image-credit"><summary>مصدر الصورة وترخيصها</summary><p dir="auto">{card.attribution}</p></details>}</figcaption>
  </figure>;
}
export function GuessDuel({view,playerId}:{view:GuessViewModel;playerId:string}){
  return <div className="gi-duel" aria-label="اللاعبان والنتيجة">{[0,1].map(index=>{
    const p=view.players[index];return <div key={index} className={'gi-duel-player '+(index?'gi-duel-second ':'')+(view.turnPlayerId===p?.id?'gi-turn-active':'')}>
      <Avatar name={p?.name||'؟'} second={index===1}/><div><b>{p?.name||'بانتظار المنافس'}{p?.id===playerId&&<small>أنت</small>}</b><span>{view.phase==='lobby'?(p?'وصل للتحدي':'أرسل له رمز الغرفة'):view.phase==='reveal'?(p?.ready?'جاهز للتحدي':'يشاهد صورته'):view.phase==='playing'?(view.turnPlayerId===p?.id?'يسأل الآن':'يجيب بنعم أو لا'):'نقاط التحدي'}</span></div>{p&&<strong>{arabicNumber(p.score)}<small>نقطة</small></strong>}{index===0&&<span className="gi-duel-vs" aria-hidden="true">ضد</span>}
    </div>;
  })}</div>;
}

export default function GuessView({code,onExit}:{code:string;onExit:()=>void}){
  const navigate=useNavigate();
  const {room,loading,error,act,refresh,busy}=useRoom(code),view=room?.view as GuessViewModel|undefined;
  const [secretOpen,setSecretOpen]=useState(false),[seen,setSeen]=useState(false),[actionError,setActionError]=useState('');
  const [finishOpen,setFinishOpen]=useState(false),[winner,setWinner]=useState<string>('');
  const dialog=useRef<HTMLDialogElement>(null),stageHeader=useRef<HTMLElement>(null),lastStage=useRef<string|undefined>(undefined);
  const roundKey=view?code+'/'+view.round:'';
  const stage=view?[code,view.round,view.phase,view.turnNumber].join('/'):undefined;
  useStageSound(stage,view?.phase==='finished'?(guessHasAudioWinner(view)?'finish':undefined):view?.phase==='reveal'?'roleReveal':view?.phase==='playing'?'next':undefined,room?.host===true);
  useEffect(()=>{setSecretOpen(false);setSeen(false);setActionError('');setFinishOpen(false);setWinner('');},[roundKey]);
  useEffect(()=>{
    const hide=()=>setSecretOpen(false),visibility=()=>{if(document.hidden)hide();};
    document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',hide);window.addEventListener('blur',hide);
    return()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',hide);window.removeEventListener('blur',hide);};
  },[]);
  useEffect(()=>{if(view?.phase!=='playing')setFinishOpen(false);if(view?.phase==='reveal'){setSecretOpen(false);setSeen(false);}},[view?.phase,view?.self.card?.id]);
  useEffect(()=>{const el=dialog.current;if(!el)return;if(finishOpen&&!el.open)el.showModal();else if(!finishOpen&&el.open)el.close();},[finishOpen]);
  useEffect(()=>{
    if(!view)return;const next=code+'/'+view.round+'/'+view.phase,previous=lastStage.current;lastStage.current=next;
    if(!previous||previous===next||document.hidden)return;
    const frame=requestAnimationFrame(()=>{if(!document.hidden)stageHeader.current?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});});
    return()=>cancelAnimationFrame(frame);
  },[code,view?.round,view?.phase]);
  async function send(action:string,payload:Record<string,unknown>={}){
    if(!view||busy||room?.readOnly)return;setActionError('');
    try{await act(action,{phase:view.phase,round:view.round,stageSeq:view.stageSeq,...payload});}
    catch(e){setActionError(e instanceof Error?e.message:'تعذّر تنفيذ الحركة. حاول مرة ثانية.');}
  }
  function chooseWinner(id=''){setSecretOpen(false);setWinner(view?.rulesVersion===2?'__draw':id);setFinishOpen(true);}
  if(!room||!view)return <section className="gi-shell gi-loading"><GuessArt compact/><h2>{loading?'نجهّز لك الصورة…':'تعذّر فتح التحدي'}</h2>{error&&<p className="gi-error" role="alert">{error}</p>}<div className="gi-actions"><button type="button" className="gi-primary" onClick={()=>refresh().catch(()=>{})}><RotateCcw size={17}/>حاول مرة ثانية</button><button type="button" className="gi-secondary" onClick={()=>void navigate(sessionTarget(code,'join'))}>الدخول بالرمز</button></div></section>;
  const host=room.host,readOnly=!!room.readOnly,disabled=busy||readOnly,me=view.players.find(p=>p.id===room.playerId),other=view.players.find(p=>p.id!==room.playerId);
  const ownTurn=view.turnPlayerId===room.playerId,self=view.self,finished=view.phase==='finished',result=view.result;
  const hostOnly=host&&view.hostMode==='host-only',interactive=view.rulesVersion===2;
  const player=(id:string|null)=>view.players.find(p=>p.id===id);
  const winnerName=result?.winnerId?player(result.winnerId)?.name:null;
  const leaders=view.players.filter(p=>p.score===Math.max(...view.players.map(item=>item.score)));
  const seriesWinner=view.seriesComplete&&leaders.length===1?leaders[0].name:null;
  return <section className="gi-shell gi-room" dir="rtl">
    <nav className="gi-nav"><button type="button" onClick={onExit}><ArrowRight size={17}/>جلساتي</button><span>{hostOnly?'مضيف فقط':host?'مضيف ولاعب':'اللاعب المنافس'}<i/><b dir="ltr">{code}</b>{readOnly&&<em>جلسة محفوظة</em>}</span></nav>
    {(error||actionError)&&<p className="gi-error" role="alert">{actionError||error}</p>}
    {view.phase==='lobby'?<div className="gi-lobby-grid"><section className="gi-lobby-welcome"><span className="gi-kicker"><Target size={16}/>{hostOnly?'اجمع اللاعبين… وأدر التحدي':'بقي منافسك… ويبدأ التحدي'}</span><h1>{view.title}</h1><p>{hostOnly?'شارك الرمز مع لاعبين اثنين. لكل لاعب بطاقته، وأنت تدير الجولات. النتيجة تُحسب تلقائيًا.':host?'شارك الرمز مع شخص واحد. لكل منكم صورة سرّية في جوّاله.':'وصلت للتحدي! جهّز أسئلتك، وبداية الجولة عند المضيف.'}</p><RoomInvite code={code}/><GuessArt compact/></section><section className="gi-panel gi-lobby-players"><div className="gi-section-head"><div><span className="gi-overline">تحدي خاص بين اثنين</span><h2>طرفا المنافسة</h2></div><span className="gi-pill">{arabicNumber(view.players.length)} / ٢</span></div>
      <div className="gi-lobby-seats">{[0,1].map(index=>{const p=view.players[index];return <div className={'gi-lobby-seat '+(!p?'gi-seat-empty':'')} key={index}><Avatar name={p?.name||'؟'} second={index===1}/><div><b>{p?.name||'المقعد ينتظر منافسك'}</b><small>{!p?'الدخول برمز الغرفة':p.id===room.playerId?'أنت':p.id==='_host'?'مضيف التحدي':'المنافس'}</small></div>{p&&<CheckCheck size={19}/>} {host&&p&&p.id!=='_host'&&!readOnly&&<button className="gi-icon-button" type="button" disabled={busy} aria-label={'إزالة '+p.name+' من الغرفة'} onClick={()=>send('kick',{target:p.id})}><X size={15}/></button>}</div>;})}</div>
      <div className="gi-lobby-category"><ImageIcon size={24}/><div><small>مجال التحدي</small><strong>{view.category.name}</strong><small>{guessDifficultyLabels[view.difficulty]} · {arabicNumber(view.roundLimit)} جولات</small></div><LockKeyhole size={18}/></div><p className="gi-note">{hostOnly?'أنت لست لاعبًا ولا تتلقى بطاقة سرية. تظهر لك الصورتان بعد اعتماد النتيجة فقط.':'بطاقتك خاصة بك. خلك محتفظ بجوّالك ولا تعرضه لمنافسك وقت كشف الصورة.'}</p>{host?<button type="button" className="gi-primary gi-wide" disabled={disabled||view.players.length!==2} onClick={()=>send('start')}><Play size={18}/>{busy?'نجهّز الصورتين…':view.players.length!==2?'بانتظار اكتمال اللاعبين':'يلا نبدأ التحدي'}</button>:<p className="gi-wait"><span/>مقعدك محفوظ، ننتظر المضيف يبدأ</p>}
    </section></div>:<>
      <header className="gi-stage-header" ref={stageHeader}><div><span className="gi-overline">{view.title} · الجولة {arabicNumber(view.round)} من {arabicNumber(view.roundLimit)}</span><h1>{finished?(view.seriesComplete?'اكتملت السلسلة… وانكشفت الصور!':'انكشفت الصورتان!'):view.phase==='reveal'?(hostOnly?'كل لاعب يتعرّف على صورته':'خلّ الصورة بينك وبين جوّالك'):hostOnly?'تابع الحوار… واحفظ الحماس':ownTurn?'دورك تسأل… قرّب للصورة':'اسمع السؤال… وجاوب بصدق'}</h1></div><span className="gi-pill"><ImageIcon size={16}/>{view.category.name}</span></header>
      <GuessDuel view={view} playerId={room.playerId}/>
      {interactive&&<GuessStrikes view={view}/>}
      {!finished?<div className="gi-play-layout">{hostOnly?<section className="gi-panel gi-observer-panel"><span className="gi-stage-symbol"><ShieldCheck size={32}/></span><span className="gi-overline">مضيف فقط</span><h2>اللمّة بإدارتك</h2><p>{interactive?'تابع الوقت والأسئلة والإخفاقات. الخادم يتحقق من التخمين ويحسب الفوز تلقائيًا؛ بعدها تظهر الصورتان للجميع.':'تابع الجاهزية والأدوار، واسمع التخمين من اللاعبين. بعد التأكد من الإجابة اعتمد الفائز، فتُكشف الصورتان للجميع.'}</p><div className="gi-observer-privacy"><LockKeyhole size={18}/><span>بطاقات اللاعبين لا تُرسل إلى جهازك قبل نهاية الجولة.</span></div></section>:<section className={'gi-private-panel '+(secretOpen?'gi-private-open':'')} aria-label="بطاقتك السرية">
        <div className="gi-secret-head"><span><LockKeyhole size={16}/>صورتك أنت</span><span>لا يشوفها {other?.name||'منافسك'}</span></div>
        {secretOpen&&self.card?<div className="gi-flip-in" key={roundKey}><GuessPhoto card={self.card}/><button className="gi-secret-close" type="button" onClick={()=>setSecretOpen(false)}><EyeOff size={17}/>إخفاء الصورة</button></div>:<button className="gi-sealed-card" type="button" disabled={!self.card} onClick={()=>{setSeen(true);setSecretOpen(true);playGameCue('roleReveal');}} aria-label="اكشف صورتي السرية"><span className="gi-seal-orbit"/><span className="gi-seal-icon"><ImageIcon size={43} strokeWidth={1.25}/><LockKeyhole size={19}/></span><strong>صورتك هنا</strong><small>افتحها وأنت لحالك</small><span className="gi-reveal-label">اكشف صورتي<ChevronLeft size={16}/></span></button>}
        {interactive&&<GuessChoices view={view} disabled={disabled} send={send} onChoose={()=>{setSecretOpen(false);setSeen(false);}}/>}
        <p className="gi-private-note"><ShieldCheck size={14}/>لا تظهر صورة منافسك إلا بعد اعتماد النتيجة.</p>
      </section>}<section className="gi-panel gi-turn-panel">
        {view.phase==='reveal'?<><div className="gi-stage-symbol"><LockKeyhole size={32}/></div><span className="gi-overline">{hostOnly?'جاهزية اللاعبين':'أولًا… احفظ صورتك'}</span><h2>{hostOnly?'ننتظر جاهزية اللاعبين':self.ready?'جاهز! ننتظر منافسك':'شوفها، احفظها، وخبّها'}</h2><p>{hostOnly?'تبدأ الأسئلة تلقائيًا بعد تأكيد اللاعبين جاهزيتهما.':'اضغط على بطاقتك السرّية. بعد ما تعرف صورتك، أخفها وأكّد جاهزيتك.'}</p><div className="gi-ready-list">{view.players.map(p=><span key={p.id} className={p.ready?'is-ready':''}>{p.ready?<CheckCheck size={17}/>:<LockKeyhole size={17}/>}<b>{p.name}</b><small>{p.ready?'جاهز':'يشاهد الصورة'}</small></span>)}</div>{!hostOnly&&<button type="button" className="gi-primary gi-wide" disabled={disabled||self.ready||!seen} onClick={()=>{setSecretOpen(false);void send('ready');}}>{self.ready?<><CheckCheck size={18}/>أنا جاهز</>:<><Check size={18}/>حفظتها، نبدأ</>}</button>}</>:interactive?<GuessInteractiveTurn view={view} playerId={room.playerId} disabled={disabled} send={send}/>:view.claim?<div className="gi-claim-stage" key={'claim/'+view.claim.playerId}><div className="gi-stage-symbol gi-symbol-gold"><Target size={34}/></div><span className="gi-overline">لحظة… شكله عرفها!</span><h2>{player(view.claim.playerId)?.name} يقول: «عرفت الصورة»</h2><p>قولوا التخمين بصوت عالٍ، وصاحب الصورة يؤكد صحته. بعدها يعتمد المضيف النتيجة.</p>{host?<div className="gi-stack-actions"><button type="button" className="gi-primary" disabled={disabled} onClick={()=>chooseWinner(view.claim!.playerId)}><Trophy size={18}/>تحديد الفائز</button><button type="button" className="gi-secondary" disabled={disabled} onClick={()=>send('dismissClaim')}><RotateCcw size={17}/>التخمين ما ضبط، نكمل</button></div>:<p className="gi-wait"><span/>ننتظر المضيف يعتمد النتيجة أو يكمل التحدي</p>}</div>:hostOnly?<div className="gi-turn-content"><span className="gi-turn-badge"><MessagesSquare size={16}/>الدور {arabicNumber(view.turnNumber)}</span><div className="gi-stage-symbol gi-symbol-teal"><MessagesSquare size={36}/></div><h2>{player(view.turnPlayerId)?.name} يسأل الآن</h2><p>اللاعبان يتبادلان سؤالًا إجابته نعم أو لا. عندما يعرف أحدهما الصورة، يرسل طلب الفوز إليك لاعتماد النتيجة.</p><p className="gi-wait"><span/>إدارة النتيجة عندك، والأسئلة عند اللاعبين</p></div>:<div className="gi-turn-content" key={view.turnNumber}>
          <span className="gi-turn-badge"><MessagesSquare size={16}/>الدور {arabicNumber(view.turnNumber)}</span><div className={'gi-stage-symbol '+(!ownTurn?'gi-symbol-teal':'')}><MessagesSquare size={36}/></div><h2>{ownTurn?'سؤالك يقرّبك للجواب':'الحين '+(other?.name||'منافسك')+' يسأل'}</h2><p>{ownTurn?'اسأل منافسك عن صورته بسؤال إجابته نعم أو لا. اسمع جوابه، ثم سلّم له الدور.':'اسمع سؤال منافسك عن صورتك، وجاوب بنعم أو لا بدون ما تكشف اسمها.'}</p><div className="gi-question-examples"><small>مثلًا</small><span>{view.category.id==='football'?'هل هو لاعب عربي؟':view.category.id==='animals'?'هل يعيش في البحر؟':view.category.id==='food'?'هل يؤكل باردًا؟':'هل نستخدمه كل يوم؟'}</span><div><b>نعم</b><b>لا</b></div></div>
          {ownTurn?<button type="button" className="gi-primary gi-wide" disabled={disabled||!self.canAdvance} onClick={()=>{setSecretOpen(false);void send('nextTurn');}}>سمعت الجواب، انتهى دوري<ArrowLeft size={18}/></button>:<p className="gi-wait"><span/>منافسك ينقل الدور لك بعد ما تجاوبه</p>}
          <button type="button" className="gi-claim-button" disabled={disabled} onClick={()=>{setSecretOpen(false);void send('claim');}}><Target size={20}/><span><b>عرفت الصورة!</b><small>جاهز تقول تخمينك؟</small></span><ChevronLeft size={16}/></button>
        </div>}
        {host&&view.phase==='playing'&&!view.claim&&<div className="gi-host-action"><span><ShieldCheck size={14}/>أنت المضيف</span><button type="button" disabled={disabled} onClick={()=>chooseWinner()}><Flag size={15}/>{interactive?'إنهاء الجولة بلا نقاط':'إنهاء التحدي وتحديد الفائز'}</button></div>}
      </section></div>:<section className="gi-results">
        <WinnerStage title={view.seriesComplete?(seriesWinner?'صدارة السلسلة لـ '+seriesWinner:'تعادل في ختام السلسلة!'):winnerName?'الفوز لـ '+winnerName:'تعادل… والجولة التالية تنتظركم'} subtitle={view.seriesComplete?'اكتملت '+arabicNumber(view.roundLimit)+' جولات. النتيجة الإجمالية محفوظة في لوحة اللاعبين.':winnerName?(result?.reason==='strikes'?'وصل المنافس لحد الإخفاقات. نقطة تضاف لرصيد الفائز!':'سؤال ذكي، وتخمين في محلّه. نقطة تضاف لرصيدك!'):'انتهت الجولة بدون إضافة نقاط.'} color={result?.winnerId===view.players[1]?.id?'#3b9b89':'#7655b4'}/>
        <div className="gi-revealed-pair">{result?.cards.map((entry,index)=><article key={entry.playerId} className={'gi-result-card '+(result.winnerId===entry.playerId?'gi-winner-card':'')}><header><Avatar name={player(entry.playerId)?.name||'لاعب'} second={index===1}/><b>صورة {player(entry.playerId)?.name}</b>{result.winnerId===entry.playerId&&<span><Crown size={15}/>فائز الجولة</span>}</header><GuessPhoto card={entry.card} publicReveal/></article>)}</div>
        <div className="gi-result-actions">{host&&!readOnly?<>{!view.seriesComplete&&<button type="button" className="gi-primary" disabled={busy} onClick={()=>send('playAgain')}><RotateCcw size={18}/>الجولة التالية · صور جديدة</button>}<button type="button" className="gi-secondary" disabled={busy} onClick={()=>send('restart')}><UsersRound size={17}/>الرجوع للغرفة</button></>:!host&&!readOnly?<p className="gi-wait"><span/>{view.seriesComplete?'اكتملت جولات هذه السلسلة':'المضيف يقدر يبدأ الجولة التالية بصور جديدة'}</p>:null}<button type="button" className="gi-secondary" onClick={onExit}>جلساتي</button></div>
        {view.history.length>1&&<details className="gi-history"><summary><Trophy size={17}/>سجل التحديات · {arabicNumber(view.history.length)} جولات<ChevronLeft size={16}/></summary><ol>{view.history.map(h=><li key={h.round}><span>الجولة {arabicNumber(h.round)}</span><b>{h.winnerId?player(h.winnerId)?.name:'تعادل'}</b><small>{arabicNumber(h.turnCount)} أدوار</small></li>)}</ol></details>}
      </section>}
    </>}
    <footer className="gi-room-footer"><LockKeyhole size={13}/>التحدي محفوظ تلقائيًا · ارجع من نفس الحساب أو المتصفح</footer>
    {host&&!readOnly&&<dialog ref={dialog} className="gi-finish-dialog" aria-labelledby="gi-finish-title" onCancel={e=>{e.preventDefault();setFinishOpen(false);}} onClick={e=>{if(e.target===e.currentTarget&&!busy)setFinishOpen(false);}}>
      <div className="gi-finish-content"><button type="button" className="gi-dialog-close" aria-label="إغلاق تحديد الفائز" disabled={busy} onClick={()=>setFinishOpen(false)}><X size={19}/></button><span className="gi-stage-symbol gi-symbol-gold"><Trophy size={28}/></span><h2 id="gi-finish-title">{interactive?'ننهي الجولة؟':'مين عرف الصورة أول؟'}</h2><p>{interactive?'تنتهي هذه الجولة بلا نقاط، وتنكشف الصورتان للجميع.':'اعتمد الفائز بعد التأكد من التخمين. بعدها تنكشف الصورتان للجميع وتنتهي الجولة.'}</p><div className="gi-winner-options" role="group" aria-label="الفائز بالتحدي">{!interactive&&view.players.map((p,index)=><button key={p.id} type="button" className={winner===p.id?'is-selected':''} aria-pressed={winner===p.id} disabled={busy} onClick={()=>setWinner(p.id)}><Avatar name={p.name} second={index===1}/><b>{p.name}</b><span>+١ نقطة</span>{winner===p.id&&<Check size={18}/>}</button>)}<button type="button" className={'gi-draw-option '+(winner==='__draw'?'is-selected':'')} aria-pressed={winner==='__draw'} disabled={busy} onClick={()=>setWinner('__draw')}>{interactive?'إنهاء بدون نقاط':'تعادل أو إنهاء بدون فائز'}{winner==='__draw'&&<Check size={17}/>}</button></div>{actionError&&<p role="alert" className="gi-error">{actionError}</p>}<button type="button" className="gi-primary gi-wide" disabled={disabled||!winner} onClick={()=>send('finish',{winnerId:winner==='__draw'?null:winner})}><CheckCheck size={18}/>{busy?'نعتمد النتيجة…':'اعتماد النتيجة وكشف الصور'}</button></div>
    </dialog>}
  </section>;
}
