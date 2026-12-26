import type {RoomKind} from './room-types';

export interface ScreenScore {id:string;name:string;points:number;color?:string;alive?:boolean;}
export interface ScreenCell {index:number;label:string;owner:string|null;color?:string;category?:string;categoryId?:string;value?:number;status?:'open'|'reserved'|'used'|'empty';shielded?:boolean;available?:boolean;}
export interface ScreenCategory {id:string;name:string;icon:string;color?:string;}
export interface ScreenStroke {color:string;width:number;points:Array<[number,number]>;}
/** An allow-list DTO. Never extend this with room state, host view, or private player fields. */
export interface PublicScreen {
  code:string;kind:RoomKind;title:string;phase:string;phaseLabel:string;round:number;
  serverNow:number;deadline:number|null;notice:string;prompt:string|null;
  choices:string[];answer:string|null;scores:ScreenScore[];members:Array<{id:string;name:string;alive?:boolean}>;
  board:ScreenCell[];boardColumns:number;boardCellColor:string;winningCells:number[];activeCell:number|null;category:string;turnName:string;
  revealedImages:Array<{playerName:string;label:string;url:string}>;
  responses:Array<{name:string;text:string}>;drawing:ScreenStroke[];
  quizCategories:ScreenCategory[];winnerNames:string[];winnerColor?:string;pollTag?:string;
}
export interface ScreenPairing {pairCode:string;pairExpiresAt:number;screenExpiresAt:number;}
