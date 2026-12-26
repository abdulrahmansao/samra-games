import type {SharedNight} from './jarimah-shared';
import type {viewJarimah} from './jarimah-room';
export interface SharedNightView {
  key:string;revision:number;title:string;stage:SharedNight['stage'];cursor:number;finished:boolean;
  seatUntil:number|null;resultObservationId?:string|null;privateOpen:boolean;
  view:ReturnType<typeof viewJarimah>;
}
export const CONTROLLED_NIGHT_KEY=/^samar-jarimah-([\p{L}\p{N}_-]+)-v1--controlled--([a-f0-9]{32})$/u;
export function controlledNightKey(value:unknown):value is string{return typeof value==='string'&&value.length<=200&&CONTROLLED_NIGHT_KEY.test(value);}
