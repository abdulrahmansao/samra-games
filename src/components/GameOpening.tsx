'use client';
import {useEffect,useRef,type CSSProperties} from 'react';
import {Clapperboard,Fingerprint,Hand,LockKeyhole,MoonStar,Sparkles,Star,X,Zap,MessageCircle,Eye,HelpCircle,Hexagon,Trophy,Vote,Sun,ScanSearch,Images} from 'lucide-react';
import type {GameId} from '../lib/types';
import {playGameCue,ownAudio,type GameCue} from '../lib/game-audio';
import {packagedSlot} from '@/lib/packaged-audio';
import './match-motion.css';

const editions={
  letters:{name:'حروف وألوف',line:'اختاروا الحرف، ووصلوا الطريق.',ink:'#cdadff',bg:'#35205e',cue:'introLetters'},
  hive:{name:'خلية+',line:'كل إجابة تقرّب فريقك من ست خلايا متصلة.',ink:'#f4c878',bg:'#14293f',cue:'introHive'},
  quiz:{name:'تحدّي سمرة',line:'اختاروا الفئة. كل خلية لها ثمن.',ink:'#ace5b9',bg:'#163e3b',cue:'introQuiz'},
  live:{name:'لمحة',line:'أربع إجابات. كم تحتاجون من الوقت؟',ink:'#a8f3e7',bg:'#163c58',cue:'introLive'},
  words:{name:'ولا كلمة',line:'على خشبة المسرح، حركة تحكي العبارة.',ink:'#ffd294',bg:'#652f43',cue:'introWords'},
  crime:{name:'مافيا',line:'تنام المدينة، وتبدأ الأسرار.',ink:'#b9e3d5',bg:'#17332f',cue:'introMafia'},
  jarimah:{name:'لغز منتصف الليل',line:'ليلة واحدة. أي بطاقة معك عند الفجر؟',ink:'#f5d7a0',bg:'#35283f',cue:'introNight'},
  salfa:{name:'برا السالفة',line:'كلكم تعرفون السالفة… إلا واحد.',ink:'#e7f48c',bg:'#382844',cue:'introSalfa'},
  guess:{name:'تحدي الصور',line:'صورتك سر. وسؤالك يقرّبك من الفوز.',ink:'#ffd68a',bg:'#293854',cue:'introGuess'},
} satisfies Record<GameId,{name:string;line:string;ink:string;bg:string;cue:GameCue}>;

function TitleArt({game}:{game:GameId}){
  if(game==='guess')return <div className="mo-guess"><span><Images size={56}/><i>؟</i></span><b>ضد</b><span><ScanSearch size={56}/><i>؟</i></span></div>;
  if(game==='salfa')return <div className="mo-salfa"><span className="mo-chat"><MessageCircle size={52} strokeWidth={1.5}/><i>…</i></span><span className="mo-chat"><MessageCircle size={66} strokeWidth={1.5}/><i>؟</i></span><span className="mo-salfa-eyes"><i/><i/></span></div>;
  if(game==='letters')return <div className="mo-hex">{['ض','ن','ر','ح','ف','س','ب'].map(s=><i key={s}>{s}</i>)}</div>;
  if(game==='hive')return <div className="mo-hive-trail"><img src="/hive-route.svg" alt="" width="192" height="119"/><i>٦</i></div>;
  if(game==='quiz')return <div className="mo-board">{['٢٠٠','٤٠٠','٦٠٠'].map((n,i)=><span key={n} style={{'--tile':i} as CSSProperties}><b>{['ت','؟','س'][i]}</b><i>{n}</i></span>)}</div>;
  if(game==='live')return <div className="mo-device-scene"><span className="mo-device-choice">▲</span><span className="mo-device-choice">◆</span><span className="mo-device-choice">●</span><span className="mo-device-choice">■</span><div className="mo-device"><i/><Zap size={43} fill="currentColor"/><span>▲　◆<br/>●　■</span></div></div>;
  if(game==='words')return <div className="mo-curtain-scene"><i className="mo-curtain mo-curtain-right"/><i className="mo-curtain mo-curtain-left"/><div className="mo-clap"><Clapperboard size={78} strokeWidth={1.25}/><Hand size={32} className="mo-hand"/><span>المشهد الأوّل</span></div></div>;
  if(game==='jarimah')return <div className="mo-hidden"><i><LockKeyhole size={25}/></i><i><MoonStar size={39}/></i><i><Star size={25}/></i></div>;
  return <div className="mo-city"><b className="mo-searchlight"/><span/><span/><span/><span/><span/><i><Fingerprint size={56} strokeWidth={1.15}/></i></div>;
}

export default function GameOpening({game,title,onDone}:{game:GameId;title:string;onDone:()=>void}){
  const node=useRef<HTMLDialogElement>(null),callback=useRef(onDone),played=useRef(false);
  callback.current=onDone;
  const edition=editions[game];
  const cancel=useRef<(()=>void)|undefined>(undefined);
  useEffect(()=>{
    const dialog=node.current;
    if(!dialog||document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches){callback.current();return;}
    dialog.show();
    if(!played.current){cancel.current=ownAudio(()=>playGameCue(edition.cue));played.current=true;}
    const close=()=>{cancel.current?.();callback.current();};
    const hide=()=>{if(document.hidden)close();};
    const timer=window.setTimeout(close,Math.max(2450,(packagedSlot(game+'.'+edition.cue)?.seconds??2.45)*1000+150));
    document.addEventListener('visibilitychange',hide);
    return ()=>{cancel.current?.();clearTimeout(timer);document.removeEventListener('visibilitychange',hide);dialog.close();};
  },[edition]);
  return <dialog ref={node} className={'mo-open mo-'+game} style={{'--mo-accent':edition.ink,'--mo-dark':edition.bg} as CSSProperties}
    aria-label={'مقدمة '+edition.name} onCancel={e=>{e.preventDefault();cancel.current?.();onDone();}}>
    <div className="mo-stage"><div className="mo-mesh" aria-hidden="true"/><div className="mo-ray" aria-hidden="true"/>
      <button type="button" className="mo-skip" autoFocus onClick={()=>{cancel.current?.();onDone();}}><X size={15}/>تخطّ المقدمة</button>
      <div className="mo-copy"><p className="mo-brand"><Sparkles size={14}/> ألعاب سمرة <i/> <bdi dir="auto">{edition.name}</bdi></p>
        <div className="mo-art" aria-hidden="true"><div className="mo-orbit"/><div className="mo-orbit mo-orbit-wide"/><span className="mo-art-spark mo-art-spark-one">✦</span><span className="mo-art-spark mo-art-spark-two">✧</span><TitleArt game={game}/></div>
        <h2><bdi dir="auto">{title.trim()||edition.name}</bdi></h2><p className="mo-tagline">{edition.line}</p>
      </div><div className="mo-track" aria-hidden="true"><i/></div>
    </div>
  </dialog>;
}

// A small, finite burst uses only public phase changes. It never covers controls.
export function MatchPulse({beat,game}:{beat:string;game?:GameId}){
  const node=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const sync=()=>{if(node.current)node.current.dataset.paused=String(document.hidden);};
    sync();document.addEventListener('visibilitychange',sync);
    return()=>document.removeEventListener('visibilitychange',sync);
  },[]);
  const edition=game?editions[game]:null;
  const label:Record<string,string>={question:"سؤال جديد",bell:"مين يسبق؟",turn:"دور جديد",night:"بدأ الليل",dawn:"طلع الصباح",vote:"وقت التصويت",reveal:"لحظة الكشف",result:"نشوف النتيجة",finish:"سمرة تستاهل التصفيق!"};
  const Symbol=beat==='vote'?Vote:beat==='night'?MoonStar:beat==='dawn'?Sun:
    beat==='result'||beat==='finish'?Trophy:game==='salfa'?MessageCircle:game==='guess'?ScanSearch:game==='letters'||game==='hive'?Hexagon:
    game==='crime'?Fingerprint:game==='jarimah'?Eye:game==='words'?Hand:game==='live'?Zap:HelpCircle;
  return <div ref={node} aria-hidden="true" className={'mo-pulse mo-pulse-'+beat+(game?' mo-pulse-game-'+game:'')}
    style={edition?{'--pulse':edition.ink,'--pulse-ground':edition.bg} as CSSProperties:undefined}>
    <i/><i/><i/><i/>
    {[0,1,2,3].map(n=><span key={n} className={'mo-event-mark mo-event-mark-'+n}><Symbol size={20} strokeWidth={1.8}/></span>)}
    <b className="mo-event-orbit"/>
    {label[beat]&&<span className="mo-beat-badge"><Symbol size={18}/>{label[beat]}</span>}
    {beat==='finish'&&<div className="mo-finish-sparks">{Array.from({length:16},(_,i)=><em key={i} style={{'--particle':i,'--drift':(i%2?1:-1)*(15+i*3)+'px'} as CSSProperties}/>)}</div>}
  </div>;
}
