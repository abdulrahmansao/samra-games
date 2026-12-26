import {SPOKEN_CUES} from './audio-catalog';
import type {GameCue} from './game-audio';
/** A presentation guard, never an authorization source for game actions. */
export function roomAudioCue(cue:GameCue|undefined,host:boolean){return cue&&(!SPOKEN_CUES.has(cue)||host)?cue:undefined;}
export function salfaPhaseCue(phase:string|undefined):GameCue|undefined{
  return phase==='finished'?'finish':phase==='result'?'reveal':phase==='guess'?undefined:phase==='vote'?'vote':phase==='drawing'||phase==='questioning'?'next':phase==='reveal'?'roleReveal':undefined;
}
export function guessHasAudioWinner(view:{result?:{winnerId:string|null}|null;seriesComplete?:boolean;players:{score:number}[]}):boolean{
  if(!view.result?.winnerId)return false;
  if(!view.seriesComplete)return true;
  const best=Math.max(...view.players.map(player=>player.score));
  return view.players.filter(player=>player.score===best).length===1;
}