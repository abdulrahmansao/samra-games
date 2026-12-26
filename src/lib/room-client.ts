'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ApiFailure,clientRequestId,fetchJson,postJson} from './client-api';
import {getGameSaveAccount} from './game-saves';
import {markOpening,matchBeat,MATCH_BEAT_EVENT} from './match-motion';
import {REVEAL_WORD_MS} from './letters-reveal';
import {normalizeRoomCode,type RoomEnvelope,type RoomKind} from './room-types';
export interface RecentRoom {code:string;kind:RoomKind;title:string;host:boolean;updatedAt:string;revision?:number;phase?:string;players?:number;}
const scope=()=>getGameSaveAccount()||'guests';
const keyFor=(code:string)=>'samar-seat:'+scope()+':'+code;
function deviceKey(code:string,create=false){
  try{
    const key=keyFor(code);let val=localStorage.getItem(key)||'';
    if(!val&&create){val=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');localStorage.setItem(key,val);}
    return val;
  }catch{return '';}
}
export function localRooms():RecentRoom[]{
  try{return JSON.parse(localStorage.getItem('samar-rooms:'+scope())||'[]');}catch{return [];}
}
function remember(room:RoomEnvelope){
  const recent:RecentRoom={code:room.code,kind:room.kind,title:room.view.title||'غرفة ألعاب سمرة',host:room.host,updatedAt:room.updatedAt,revision:room.revision,phase:room.view.phase,players:room.view.players?.length};
  try{
    let history=localRooms().filter(r=>r.code!==room.code);
    if(room.archivedCode&&room.archivedCode!==room.code&&!history.some(r=>r.code===room.archivedCode)){
      const key=deviceKey(room.code);
      if(key)localStorage.setItem(keyFor(room.archivedCode),key);
      history=[{...recent,code:room.archivedCode,phase:'finished'},...history];
    }
    localStorage.setItem('samar-rooms:'+scope(),JSON.stringify([recent,...history].slice(0,100)));
  }catch{}
}
export async function manageHistoryRoom(room: RecentRoom, op:'rename'|'delete', title?:string) {
  await postJson('/api/rooms',{op,code:room.code,revision:room.revision,title});
  try {
    const history=localRooms();
    const next=op==='delete'?history.filter(item=>item.code!==room.code):history.map(item=>item.code===room.code?{...item,title:title!}:item);
    localStorage.setItem('samar-rooms:'+scope(),JSON.stringify(next));
    if(op==='delete')localStorage.removeItem(keyFor(room.code));
  } catch { /* The server record is authoritative. */ }
}
export async function createRoom(kind:RoomKind,configId:string,options:any){
  const account=scope();
  const body={op:'create',kind,configId,options,requestId:clientRequestId()};
  const room=await postJson<RoomEnvelope>('/api/rooms',body);
  if(account!==scope())throw new ApiFailure('تغيّر الحساب. افتح الغرفة من جلسات الحساب الذي أنشأها.',401);
  seedBootstrap(room,account,deviceKey(room.code));
  markOpening(room);remember(room);return room.code;
}
export async function joinRoom(codeInput:string,name:string){
  const code=normalizeRoomCode(codeInput),key=deviceKey(code,true),account=scope();
  if(!key)throw new Error('اسمح بتخزين بيانات الموقع في المتصفح لتتمكن من استعادة مقعدك.');
  const room=await postJson<RoomEnvelope>('/api/rooms',{op:'join',code,name,deviceKey:key});
  if(account!==scope())throw new ApiFailure('تغيّر الحساب أثناء الانضمام. افتح الغرفة مجددًا.',401);
  seedBootstrap(room,account,key);
  if(!localRooms().some(item=>item.code===room.code))markOpening(room);
  remember(room);return room;
}
const lastPresence=new Map<string,number>();
let bootstrap: {room:RoomEnvelope;scope:string;seat:string;expires:number}|null=null;
function seedBootstrap(room:RoomEnvelope,account:string,seat:string){bootstrap={room,scope:account,seat,expires:Date.now()+3000};}
function peekBootstrap(code:string){
  const current=bootstrap;
  return current&&current.room.code===code&&current.scope===scope()&&current.seat===deviceKey(code)&&current.expires>Date.now()?current.room:null;
}
function retryable(error:unknown){return error instanceof ApiFailure&&[0,502,503,504].includes(error.status);}
async function readRoom(code:string,tag?:string,signal?:AbortSignal){
  const key=scope()+':'+code,now=Date.now();
  const heartbeat=now-(lastPresence.get(key)??0)>14500;
  const headers:Record<string,string>={'X-Samar-Seat':deviceKey(code),'X-Samar-Presence':heartbeat?'1':'0'};
  if(tag)headers['If-None-Match']=tag;
  for(let attempt=0;;attempt++){
    try{
      const room=await fetchJson<RoomEnvelope>('/api/rooms?code='+encodeURIComponent(code),{headers,signal},true);
      if(heartbeat){lastPresence.set(key,Date.now());if(lastPresence.size>256)lastPresence.delete(lastPresence.keys().next().value!);}
      return room;
    }catch(error){
      // A read is safe to retry once. Never replay an invalid seat, a missing room or a move.
      if(attempt||signal?.aborted||!retryable(error)||navigator.onLine===false)throw error;
      await new Promise<void>((resolve,reject)=>{
        const cancel=()=>{clearTimeout(timer);signal?.removeEventListener('abort',cancel);reject(new DOMException('Request cancelled','AbortError'));};
        const timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);resolve();},250);
        if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
      });
    }
  }
}
export async function fetchRoom(code:string){
  const account=scope(),seat=deviceKey(code);
  const initial=peekBootstrap(code);if(initial)return initial;
  const room=await readRoom(code);
  if(!room)throw new Error('تعذّر عرض الغرفة. أعد المحاولة.');
  if(account!==scope()||seat!==deviceKey(code))throw new ApiFailure('تغيّر تسجيل الدخول. افتح الغرفة مجددًا.',401);
  // RoomRoute reads the kind before mounting a view. Hand that verified snapshot to its hook once.
  seedBootstrap(room,account,seat);
  return room;
}
function takeBootstrap(code:string){
  const current=peekBootstrap(code);bootstrap=null;return current;
}
export function useRoom(code:string){
  const [room,setRoom]=useState<RoomEnvelope|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const cache=useRef<RoomEnvelope|null>(null),active=useRef(true),lock=useRef(false),serial=useRef(0);
  const pending=useRef<Promise<void>|null>(null),requestAbort=useRef<AbortController|null>(null),acceptedAt=useRef(0),failures=useRef(0),lastReadDuration=useRef(0);
  const accept=useCallback((incoming:RoomEnvelope)=>{
    if(!active.current||incoming.code!==code)return;
    const previous=cache.current;
    if(previous?.code===code){
      if(incoming.revision<previous.revision)return;
      // A concurrent read of the same revision may contain an earlier progressive prefix.
      if(incoming.kind==='letters'&&incoming.revision===previous.revision&&incoming.view.serverNow<previous.view.serverNow)return;
    }
    cache.current=incoming;acceptedAt.current=Date.now();setRoom(incoming);setError('');
    const beat=previous&&matchBeat(previous,incoming);
    if(beat)window.dispatchEvent(new CustomEvent(MATCH_BEAT_EVENT,{detail:{code,beat,title:incoming.view.title,introEnabled:incoming.introEnabled!==false&&incoming.view.options?.introEnabled!==false}}));
    if(!previous||previous.revision!==incoming.revision)remember(incoming);
  },[code]);
  const refresh=useCallback(()=>{
    if(pending.current)return pending.current;
    const epoch=serial.current,controller=new AbortController(),started=Date.now();requestAbort.current=controller;
    const request=readRoom(code,cache.current?.pollTag,controller.signal).then(latest=>{
      if(epoch!==serial.current||!active.current)return;
      failures.current=0;
      if(latest)accept(latest);else setError('');
    }).catch(e=>{
      if(!active.current||epoch!==serial.current||controller.signal.aborted)return;
      failures.current++;
      if(e instanceof ApiFailure&&[401,403,404].includes(e.status)){cache.current=null;setRoom(null);}
      setError(e instanceof Error?e.message:'تعذّر الاتصال بالغرفة.');
    }).finally(()=>{
      if(pending.current===request)pending.current=null;
      if(requestAbort.current===controller)requestAbort.current=null;
      if(epoch===serial.current)lastReadDuration.current=Date.now()-started;
      if(active.current&&epoch===serial.current)setLoading(false);
    });
    pending.current=request;return request;
  },[code,accept]);
  useEffect(()=>{
    active.current=true;serial.current++;requestAbort.current?.abort();pending.current=null;cache.current=null;failures.current=0;lastReadDuration.current=0;setRoom(null);setLoading(true);setError('');
    let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,cycle=0;
    const schedule=()=>{
      if(stopped||document.hidden||cache.current?.readOnly)return;
      const room=cache.current, phase=room?.view.phase;
      // Progressive rooms send only the visible prefix. Refresh every device during a reveal.
      const card=room?.view.active;
      const revealing=room?.kind==='letters'&&phase==='question'&&card?.progressiveReveal&&!card.hostHandsetOnly&&!card.revealFrozen&&!card.promptComplete;
      const waitingForBell=room?.host && (room.kind==='letters'||room.kind==='quiz' && room.view.options?.mode==='bell') &&
        phase==='question' && !room.view.active?.bellWinner && !room.view.active?.locked;
      let interval=waitingForBell?350:phase==='finished'?4500:phase==='lobby'?1000:750;
      if(revealing){
        const serverNow=room.view.serverNow+(Date.now()-acceptedAt.current);
        const nextWordAt=card.bellOpensAt+card.visibleWordCount*REVEAL_WORD_MS;
        interval=Math.min(interval,Math.max(100,nextWordAt-serverNow));
      }
      const delay=navigator.onLine===false?5000:failures.current?Math.min(8000,1000*2**Math.min(failures.current-1,3)):Math.max(100,interval-lastReadDuration.current);
      timer=setTimeout(poll,delay+Math.floor(Math.random()*(waitingForBell||revealing?40:100)));
    };
    const poll=async()=>{
      clearTimeout(timer);const thisCycle=++cycle;
      if(stopped||document.hidden||navigator.onLine===false){schedule();return;}
      await refresh();if(thisCycle===cycle)schedule();
    };
    const initial=takeBootstrap(code);
    if(initial){accept(initial);setLoading(false);schedule();}else void poll();
    const visibility=()=>{if(document.hidden){clearTimeout(timer);cycle++;requestAbort.current?.abort();}else void poll();};
    window.addEventListener('focus',poll);window.addEventListener('online',poll);document.addEventListener('visibilitychange',visibility);
    return()=>{stopped=true;active.current=false;serial.current++;requestAbort.current?.abort();clearTimeout(timer);window.removeEventListener('focus',poll);window.removeEventListener('online',poll);document.removeEventListener('visibilitychange',visibility);};
  },[code,refresh,accept]);
  const act=useCallback(async(action:string,payload:any={})=>{
    const latest=cache.current;if(!latest||lock.current)return;
    lock.current=true;setBusy(true);
    const epoch=serial.current,body={op:'act',code,action,payload,turnKey:latest.turnKey,mutationId:clientRequestId()};
    try{
      let update:RoomEnvelope;
      try{update=await postJson('/api/rooms',body,{'X-Samar-Seat':deviceKey(code)});}
      catch(e){if(!(e instanceof ApiFailure)||e.status!==0)throw e;update=await postJson('/api/rooms',body,{'X-Samar-Seat':deviceKey(code)});}
      if(epoch===serial.current)accept(update);
    }catch(e){await refresh();throw e;}finally{lock.current=false;if(active.current)setBusy(false);}
  },[accept,code,refresh]);
  return {room,loading,error,act,refresh,busy};
}
