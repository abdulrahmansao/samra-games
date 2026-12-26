import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,renderHook,waitFor} from '@testing-library/react';
import {fetchRoom,joinRoom,useRoom} from './room-client';
import type {RoomEnvelope} from './room-types';

const identity=vi.hoisted(()=>({account:null as string|null}));
vi.mock('./game-saves',()=>({getGameSaveAccount:()=>identity.account}));
function snapshot(code:string):RoomEnvelope{return {code,kind:'quiz',host:false,playerId:'player-one',revision:1,turnKey:'lobby:1',pollTag:'"one"',updatedAt:'2026-01-01T00:00:00.000Z',view:{phase:'lobby',title:'جلسة اختبار',players:[{id:'player-one',name:'لاعب'}]}};}
beforeEach(()=>{identity.account=null;localStorage.clear();});
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();});

describe('room connection handoff and recovery',()=>{
 it('reuses the verified join response through routing and the game hook without two more requests',async()=>{
   const room=snapshot('321654'),fetch=vi.fn().mockResolvedValue(Response.json(room));vi.stubGlobal('fetch',fetch);
   await joinRoom(room.code,'لاعب');
   expect(await fetchRoom(room.code)).toEqual(room);
   const hook=renderHook(()=>useRoom(room.code));
   await waitFor(()=>expect(hook.result.current.room).toEqual(room));
   expect(hook.result.current.loading).toBe(false);expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('never reuses a guest snapshot after the signed-in identity changes',async()=>{
   const room=snapshot('321655'),fetch=vi.fn().mockResolvedValueOnce(Response.json(room)).mockResolvedValueOnce(Response.json({error:'انضم أولًا'},{status:403}));vi.stubGlobal('fetch',fetch);
   await joinRoom(room.code,'لاعب');identity.account='another-account';
   await expect(fetchRoom(room.code)).rejects.toMatchObject({status:403});expect(fetch).toHaveBeenCalledTimes(2);
 });
 it('retries one transient read failure but never retries a rejected seat',async()=>{
   vi.useFakeTimers();const room=snapshot('321656');
   const fetch=vi.fn().mockResolvedValueOnce(Response.json({error:'تعذّر الاتصال'},{status:503})).mockResolvedValueOnce(Response.json(room)).mockResolvedValueOnce(Response.json({error:'مقعد غير صالح'},{status:403}));vi.stubGlobal('fetch',fetch);
   const request=fetchRoom(room.code);await vi.advanceTimersByTimeAsync(250);await expect(request).resolves.toEqual(room);
   expect(fetch).toHaveBeenCalledTimes(2);
   await expect(fetchRoom('321657')).rejects.toMatchObject({status:403});expect(fetch).toHaveBeenCalledTimes(3);
 });
 it('aborts an in-flight poll when leaving the game',async()=>{
   let transportSignal:AbortSignal|undefined;
   const fetch=vi.fn((_url:string,init:RequestInit)=>new Promise((_resolve,reject)=>{
     transportSignal=init.signal!;transportSignal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));
   }));vi.stubGlobal('fetch',fetch);
   const hook=renderHook(()=>useRoom('321658'));
   await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));
   await act(async()=>hook.unmount());expect(transportSignal?.aborted).toBe(true);
 });
});
