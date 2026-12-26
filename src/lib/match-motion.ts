import type {RoomEnvelope} from './room-types';

let opening: {code:string;until:number}|null=null;

function canOpen(room:RoomEnvelope){
  return !room.readOnly && room.view.phase==='lobby' && room.introEnabled!==false && room.view.options?.introEnabled!==false;
}

/** New invitations apply only to this navigation, never to restored sessions. */
export function markOpening(room:RoomEnvelope){
  opening=canOpen(room)?{code:room.code,until:Date.now()+30000}:null;
}
export function takeOpening(room:RoomEnvelope){
  const intent=opening;
  opening=null;
  return !!intent&&intent.code===room.code&&intent.until>Date.now()&&canOpen(room);
}

export type MatchBeat='bell'|'question'|'result'|'next'|'night'|'dawn'|'vote'|'turn'|'reveal'|'finish'|'close'|'rematch';
export function matchBeat(before:RoomEnvelope,after:RoomEnvelope):MatchBeat|null{
  if(before.code!==after.code||after.readOnly||before.revision>=after.revision)return null;
  const a=before.view,b=after.view;
  if(!a||!b)return null;
  if(a.phase==='finished'&&b.phase&&b.phase!=='finished')return 'rematch';
  if(b.phase==='finished'&&a.phase!=='finished')return 'finish';
  if(b.phase==='question'&&(b.active?.bellWinner??b.bellWinner)&&!(a.active?.bellWinner??a.bellWinner))return 'bell';
  if(a.phase===b.phase){
    if(after.kind==='guess'&&b.phase==='playing'&&a.turnNumber!==b.turnNumber)return 'turn';
    if((b.phase==='question'||b.phase==='playing')&&a.index!==b.index)return 'question';
    if(after.kind==='salfa'&&(b.phase==='questioning'||b.phase==='drawing')&&Number.isInteger(b.index)&&a.index!==b.index)return 'turn';
    if(b.phase==='night'&&b.nightStep!==undefined&&a.nightStep!==b.nightStep)return 'night';
    return null;
  }
  switch(b.phase){
    case 'question': case 'playing': case 'answer': case 'guess': return 'question';
    case 'questioning': case 'drawing': return 'turn';
    case 'night': return 'night';
    case 'discussion': case 'day': return after.kind==='salfa'?'reveal':'dawn';
    case 'vote': case 'voting': return 'vote';
    case 'reveal': return 'reveal';
    case 'result': case 'verdict': case 'summary': case 'roundEnd': return 'result';
    case 'board': case 'ready': return 'turn';
    case 'lobby': return 'close';
    default:return 'next';
  }
}
export const MATCH_BEAT_EVENT='samar-match-beat';
