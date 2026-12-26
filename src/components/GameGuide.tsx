'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {BookOpen,CirclePlay,Clapperboard,RotateCcw,X} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {guideInfo} from '@/lib/game-guides';
import {GUIDE_VIDEOS_V3} from '@/lib/guide-videos-v3';
import {gameQuickStart} from '@/lib/game-quick-start';
import type {GameConfig} from '@/lib/types';
import {acquireMediaFocus,stopGameAnnouncement,subscribeMediaInterrupt} from '@/lib/game-audio';
import JarimahRoleAtlas from './JarimahRoleAtlas';
import MafiaRoleAtlas from './MafiaRoleAtlas';
import './game-guide.css';

export default function GameGuide({game,onClose}:{game:GameConfig;onClose:()=>void}){
 const info=guideInfo(game),id=useId(),dialog=useRef<HTMLDialogElement>(null),video=useRef<HTMLVideoElement>(null);
 const opener=useRef<HTMLElement|null>(null),release=useRef<(()=>void)|undefined>(undefined),pending=useRef<number|undefined>(undefined);
 const [orientation,setOrientation]=useState<'portrait'|'landscape'>('landscape');
 const [requested,setRequested]=useState(false),[failed,setFailed]=useState(false),[alternate,setAlternate]=useState(false),[active,setActive]=useState(0);
 const custom=info.customVideo&&!alternate,source=GUIDE_VIDEOS_V3[game.engine].sources[orientation],quick=gameQuickStart[game.engine];
 function focus(){if(!release.current)release.current=acquireMediaFocus();}
 function stop(){release.current?.();release.current=undefined;}
 function clearMedia(){const el=video.current;if(el){el.pause();el.removeAttribute('src');el.load();}stop();}
 function close(){clearMedia();onClose();}
 useEffect(()=>{
  opener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const node=dialog.current;node?.showModal();stopGameAnnouncement();
  const query=window.matchMedia('(max-width: 759px)');
  const choose=()=>setOrientation(query.matches?'portrait':'landscape');choose();
  query.addEventListener('change',choose);
  return()=>query.removeEventListener('change',choose);
 },[]);
 // Once the user chooses playback, the source is frozen until reset/reopen.
 const [chosen,setChosen]=useState<typeof source|undefined>(undefined);
 const current=chosen??source;
 const url=requested?(custom?info.video:current.video):undefined;
 useEffect(()=>{
  const el=video.current;
  const unsubscribe=subscribeMediaInterrupt(()=>{el?.pause();stop();});
  const hidden=()=>{if(document.hidden){el?.pause();stop();}};
  document.addEventListener('visibilitychange',hidden);
  return()=>{unsubscribe();document.removeEventListener('visibilitychange',hidden);if(el){el.pause();el.removeAttribute('src');el.load();}stop();};
 },[url]);
 useEffect(()=>()=>{dialog.current?.close();if(opener.current?.isConnected)opener.current.focus({preventScroll:true});},[]);
 function play(){setFailed(false);setChosen(source);setRequested(true);focus();}
 function seek(time:number,index:number){const el=video.current;if(!el)return;setActive(index);pending.current=time;if(el.readyState>=1){el.currentTime=time;pending.current=undefined;}}
 return <dialog ref={dialog} className="guide-dialog guide-v3" dir="rtl" aria-labelledby={id} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
  <div className="guide-dialog-inner">
   <header><div><span className="guide-kicker"><Clapperboard size={16}/>دليل اللعب</span><h2 id={id}>{info.title}</h2></div><Button variant="ghost" size="icon" autoFocus aria-label="إغلاق الشرح" onClick={close}><X size={21}/></Button></header>
   <p className="guide-intro">{info.intro}</p>
   {!requested?<div className={'guide-v3-cover '+orientation}>
    {!custom&&<img src={source.poster} alt="" loading="lazy"/>}
    <Button className="guide-v3-play" onClick={play}><CirclePlay size={28}/>شاهد شرح {info.title}</Button>
   </div>:failed?<div className="guide-unavailable" role="status"><p>تعذّر تشغيل الفيديو. جرّب مرة ثانية أو افتح الخطوات المكتوبة.</p><Button variant="outline" onClick={()=>{clearMedia();setRequested(false);setFailed(false);setChosen(undefined);}}><RotateCcw size={16}/>حاول مرة ثانية</Button>{custom&&<Button variant="outline" onClick={()=>{clearMedia();setAlternate(true);setRequested(false);setFailed(false);}}>شرح سمرة الأصلي</Button>}</div>:<div className={'guide-screen guide-v3-screen '+(current===GUIDE_VIDEOS_V3[game.engine].sources.portrait?'portrait':'landscape')}>
    <video ref={video} src={url} poster={custom?undefined:current.poster} aria-label={'طريقة لعب '+info.title} controls playsInline preload="none" autoPlay crossOrigin={custom?undefined:'anonymous'}
     onPlay={focus} onPause={stop} onEnded={stop} onError={()=>{clearMedia();setFailed(true);}}
     onLoadedMetadata={()=>{if(video.current&&pending.current!==undefined){video.current.currentTime=pending.current;pending.current=undefined;}}}
     onTimeUpdate={e=>{if(!custom){const index=current.chapters.findIndex(c=>e.currentTarget.currentTime>=c.start&&e.currentTarget.currentTime<c.end);if(index>=0)setActive(index);}}}>
     {!custom&&<track src={current.captions} kind="subtitles" srcLang="ar" label="العربية" default/>}
    </video>
   </div>}
   {requested&&!failed&&!custom&&<nav className="guide-v3-chapters" aria-label="مشاهد الفيديو">{current.chapters.map((chapter,i)=><Button key={chapter.start} variant={i===active?'secondary':'ghost'} aria-current={i===active?'step':undefined} onClick={()=>seek(chapter.start,i)}>{chapter.title}</Button>)}</nav>}
   <details className="guide-v3-written"><summary><BookOpen size={18}/>الخطوات المكتوبة</summary><section className="guide-quick-start" aria-label="الزبدة قبل اللعب"><article><h3>وش نجهّز؟</h3><p>{quick.prepare}</p></article><article><h3>كيف نفوز؟</h3><p>{quick.goal}</p></article></section><p>{quick.remember}</p><ol>{info.notes.map((note,i)=><li key={i}><strong>{note.title}</strong><p>{note.detail}</p></li>)}</ol></details>
   {(game.engine==='jarimah'||game.engine==='crime')&&<details className="guide-v3-written"><summary>دليل الشخصيات</summary>{game.engine==='jarimah'?<JarimahRoleAtlas game={game} canSeek={false} onRoleScene={()=>{}}/>:<MafiaRoleAtlas/>}</details>}
  </div>
 </dialog>;
}
