import type {RoomKind} from './room-types';

export interface PlayerGameStats {
  kind:RoomKind;played:number;completed:number;wins:number;draws:number;hosted:number;
  correctAnswers:number|null;answerAttempts:number|null;
}
export type PlayerMatchOutcome='win'|'draw'|'completed'|'playing'|'host';
export interface PlayerStats {
  games:PlayerGameStats[];
  totals:{played:number;completed:number;wins:number;draws:number;hosted:number;correctAnswers:number|null;gamesPlayed:number};
  recent:Array<{code:string;kind:RoomKind;title:string;updatedAt:string;outcome:PlayerMatchOutcome}>;
  truncated:boolean;limit:number;
}
export const PLAYER_GAME_NAMES:Record<RoomKind,string>={letters:'حروف وألوف',quiz:'تحدّي سمرة',hive:'خلية+',live:'لمحة',crime:'مافيا',jarimah:'لغز منتصف الليل',words:'ولا كلمة',salfa:'برا السالفة',guess:'تحدي الصور'};
