'use client';
import {useEffect} from 'react';
import {configureSound,configureSoundLibrary,enableFromGesture,listenForGameAudio} from '@/lib/game-audio';
import {getSoundPreferences,initializeSoundPreferences,subscribeSoundPreferences} from '@/lib/audio-preferences';
import type {AudioLibrary} from '@/lib/audio-catalog';
import type {GameId} from '@/lib/types';
import GameSoundControls from './GameSoundControls';

interface Props {enabled:boolean;allowed?:boolean;publicNarrator?:boolean;localNarrator?:boolean;onToggle:()=>void;buttonSounds?:boolean;ambientAllowed?:boolean;defaultVolume?:number;quickMute?:boolean;hideControls?:boolean;library?:AudioLibrary;scope?:GameId;}
/** One controller owns playback; every compact control edits the same tab preferences. */
export default function AudioScene({enabled,allowed=true,publicNarrator=true,localNarrator=false,onToggle,buttonSounds=true,ambientAllowed=true,defaultVolume=70,quickMute=false,hideControls=false,library,scope}:Props){
  useEffect(()=>{initializeSoundPreferences(defaultVolume);},[defaultVolume]);
  useEffect(()=>{
    const options=()=>{const p=getSoundPreferences();return {enabled:enabled&&allowed,volume:p.volume,buttons:buttonSounds&&p.taps,storm:ambientAllowed&&p.rain,narration:p.narration,narratorVolume:p.narratorVolume,publicNarrator,localNarrator};};
    configureSound(options());
    return subscribeSoundPreferences(()=>enableFromGesture(options()));
  },[enabled,allowed,buttonSounds,ambientAllowed,publicNarrator,localNarrator]);
  useEffect(()=>{configureSoundLibrary(library,scope);},[library,scope]);
  useEffect(()=>listenForGameAudio(),[]);
  if(hideControls)return null;
  return <GameSoundControls enabled={enabled} allowed={allowed} onToggle={onToggle} mystery={quickMute}/>;
}
