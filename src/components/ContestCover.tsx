import {Bolt,Check,Circle,Diamond,Square,Triangle} from 'lucide-react';
import './contest-cover.css';

export default function ContestCover({game}:{game:'quiz'|'live'|'hive'}){
  if(game==='hive')return <div className="game-art hive-cover" aria-hidden="true">
    <span className="hive-cover-rail"/><img className="hive-cover-board" src="/hive-route.svg" alt="" width="266" height="164" decoding="async"/>
    <span className="hive-cover-mark"><bdi dir="rtl">خلية+</bdi><span aria-hidden="true"> · </span>٦ خلايا متصلة</span>
  </div>;
  return <div className={'game-art contest-cover contest-'+game} aria-hidden="true">
    <svg className="contest-scene" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice">
      <path d="M-30 146C66 97 113 215 241 168s155-78 200-49M-30 157C66 108 113 226 241 179s155-78 200-49M-30 168C66 119 113 237 241 190s155-78 200-49"/>
      <g className="cover-stars"><path d="m86 72 2-11 3 11 11 3-11 2-3 10-2-10-11-2zm226 59 2-10 2 10 10 2-10 2-2 10-2-10-10-2z"/><circle cx="298" cy="63" r="2"/><circle cx="72" cy="124" r="2.5"/></g>
    </svg>
    {game==='quiz'?<div className="quiz-emblem"><div className="quiz-plaque far"><small>سؤال</small><b>س</b><i/></div><div className="quiz-plaque near"><small>جواب</small><b>ج</b><i/></div><span className="cover-score">٦٠٠ <small>نقطة</small></span></div>:
    <div className="live-emblem"><div className="live-ring"/><div className="live-device"><div className="live-speaker"/><Bolt className="live-flash" size={33} fill="currentColor"/><div className="live-options"><span><Triangle/></span><span><Diamond/></span><span><Circle/></span><span><Square/></span></div></div><b className="live-streak"><Check size={15}/>+١٠٠٠</b></div>}
  </div>;
}
