import {useState} from 'react';
import {Hand,MessageCircleOff,Sparkles} from 'lucide-react';
import type {GameConfig} from '@/lib/types';
import {jarimahPortraitUrl} from '@/lib/jarimah-portraits';
import ContestCover from './ContestCover';
import GuessArt from './games/GuessArt';
import SalfaArt from './games/SalfaArt';

/** Reuses Samra's existing illustrations; no game state or hidden cards are loaded. */
export default function GameLandingArt({game,compact=false}:{game:GameConfig;compact?:boolean}){
  const [failedImage,setFailedImage]=useState('');
  const kind=game.engine;
  const custom=game.coverImage&&game.coverImage!==failedImage;
  return <div className={`gl-visual gl-visual-${kind}${compact?' gl-visual-small':''}`}>
    {custom?<img className="gl-custom-cover" src={game.coverImage} alt={game.coverAlt||`رسم لعبة ${game.title}`} width="720" height="540" loading={compact?'lazy':'eager'} decoding="async" referrerPolicy="no-referrer" onError={()=>setFailedImage(game.coverImage||'')}/>:
    <div className="gl-illustration" aria-hidden="true">
      {kind==='letters'?<><div className="gl-letter-orbit"/><div className="gl-letter-board">{['سمرال','أبفوه','حكنيد','عجصتق'].map((row,r)=><div key={r}>{Array.from(row).map((letter,c)=><span key={c} className={(r+c===3||r+c===4)?'gl-letter-purple':(r===2||c===0)?'gl-letter-mint':''}>{letter}</span>)}</div>)}</div><span className="gl-letter-spark">✦</span><span className="gl-letter-token"><Sparkles size={18}/>الحرف يفرق</span></>:
      kind==='quiz'||kind==='live'||kind==='hive'?<ContestCover game={kind}/>:
      kind==='guess'?<GuessArt/>:
      kind==='salfa'?<SalfaArt/>:
      kind==='crime'?<><img className="gl-city" src="/mafia-city.svg" alt="" width="720" height="410" loading={compact?'lazy':'eager'}/><span className="gl-city-label">المدينة نامت…</span></>:
      kind==='jarimah'?<><img className="gl-night-scene" src="/jarimah-moon.svg" alt="" width="480" height="250" loading={compact?'lazy':'eager'}/><div className="gl-role-cards">{(['robber','troublemaker','insomniac'] as const).map(role=><div key={role}><img src={jarimahPortraitUrl(role)} alt="" width="180" height="240" loading={compact?'lazy':'eager'} decoding="async"/></div>)}</div><span className="gl-night-star">✦</span></>:
      <div className="gl-mime"><div className="gl-mime-back"/><div className="gl-mime-card"><span>ورّهم شطارتك</span><Hand size={82} strokeWidth={1.4}/><b>ولا كلمة</b></div><span className="gl-mime-mute"><MessageCircleOff size={28}/></span><span className="gl-mime-star">✧</span></div>}
    </div>}
  </div>;
}
