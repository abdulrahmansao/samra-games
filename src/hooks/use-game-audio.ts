'use client';
import {useCallback,useEffect,useRef} from 'react';
import {roomAudioCue} from '../lib/room-audio-policy';
import {enterStorm,playGameCue,playGameAnnouncement,ownAudio,invalidatePendingEffects,type GameCue} from '../lib/game-audio';
export {playGameCue} from '../lib/game-audio';
export type {GameCue} from '../lib/game-audio';

export function useGameAudio(){const cancel=useRef<(()=>void)|undefined>(undefined);useEffect(()=>()=>{cancel.current?.();invalidatePendingEffects();},[]);return useCallback((cue:GameCue)=>{cancel.current=ownAudio(()=>playGameCue(cue));},[]);}
export function useStormScene(active:boolean){
  useEffect(()=>active?enterStorm():undefined,[active]);
}
// Opening an old result or receiving another poll of the same phase stays silent.
export function useStageSound(stage:string|undefined,cue?:GameCue,host=true){
  const last=useRef<string|undefined>(undefined);
  const cancel=useRef<(()=>void)|undefined>(undefined);
  useEffect(()=>{
    if(!stage){cancel.current?.();invalidatePendingEffects();return;}
    if(last.current&&stage!==last.current){cancel.current?.();invalidatePendingEffects();const permitted=roomAudioCue(cue,host);if(permitted)cancel.current=ownAudio(()=>playGameCue(permitted));}
    last.current=stage;
  },[stage,cue,host]);
  useEffect(()=>()=>{cancel.current?.();invalidatePendingEffects();},[]);
}

export function useMysteryNarration(stage:string|undefined,key:string,active:boolean){
  const last=useRef<string|undefined>(undefined);
  const cancel=useRef<(()=>void)|undefined>(undefined);
  useEffect(()=>{
    if(!stage){cancel.current?.();return;}
    const previous=last.current;
    if(stage!==previous){last.current=stage;if(previous){cancel.current?.();invalidatePendingEffects();if(active&&key)cancel.current=ownAudio(()=>playGameAnnouncement(key));}}
    else if(!active)cancel.current?.();
  },[stage,key,active]);
  useEffect(()=>()=>{cancel.current?.();invalidatePendingEffects();},[]);
}
