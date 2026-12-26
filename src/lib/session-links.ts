import {normalizeRoomCode} from './room-types';

/** All session URLs originate here. A URL selects a view, never a role or a seat. */
export function validSessionCode(input:string):string {
  const code=normalizeRoomCode(input);
  if(!/^\d{6}$/.test(code))throw new Error('رمز الجلسة يجب أن يتكوّن من ستة أرقام.');
  return code;
}
export function sessionPath(code:string,view:'join'|'play'|'screen'='play'):string {
  return `/${view==='play'?'sessions':view}/${validSessionCode(code)}`;
}
export function sessionTarget(code:string,view:'join'|'play'|'screen'='play') {
  const params={code:validSessionCode(code)};
  if(view==='join')return {to:'/join/$code' as const,params,hash:''};
  if(view==='screen')return {to:'/screen/$code' as const,params,hash:''};
  return {to:'/sessions/$code' as const,params,hash:''};
}
/** Account navigation is an internal destination, never a supplied URL. */
export function accountReturnView(value:string|null):string {
  return value&&/^(game\/[\p{L}\p{N}_-]+|letters-reader\/\d{6}|room\/\d{6}|sessions|subscriptions|account|home|admin)$/u.test(value)?value:'home';
}
export function sessionUrl(code:string,origin:string,view:'join'|'play'|'screen'='play'):string {
  const base=new URL(origin);
  if(!['https:','http:'].includes(base.protocol))throw new Error('رابط الموقع غير صالح.');
  return new URL(sessionPath(code,view),base.origin).toString();
}
/** A one-use screen pairing code travels in the fragment, never in an HTTP URL or a player invitation. */
export function screenPairingUrl(code:string,pairCode:string,origin:string):string {
  if(!/^\d{8}$/.test(pairCode))throw new Error('رمز ربط الشاشة غير صالح.');
  const url=new URL(sessionUrl(code,origin,'screen'));
  url.hash='pair='+pairCode;
  return url.toString();
}
/** Compatibility only. New invitations always use the canonical path above. */
export function legacySessionPath(hash:string):string|null {
  const match=/^#?(join|room)\/(\d{6})$/.exec(hash);
  return match?sessionPath(match[2],match[1]==='join'?'join':'play'):null;
}

/** Private reader links require the host account; they are never TV/display links. */
export function moderatorReaderUrl(code:string,origin:string):string {
  const url=new URL('/',new URL(origin).origin);
  url.hash='letters-reader/'+validSessionCode(code);
  return url.toString();
}
/** Existing actor links carry a short-lived, single-scene capability in the fragment only. */
export function actorCardUrl(code:string,token:string,origin:string):string {
  if(!/^[0-9a-f]{48}$/.test(token))throw new Error('رمز بطاقة الممثّل غير صالح.');
  const url=new URL('/',new URL(origin).origin);
  url.hash='word-actor/'+validSessionCode(code)+'/'+token;
  return url.toString();
}
