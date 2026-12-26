export interface SoundPreferences {volume:number;narratorVolume:number;rain:boolean;taps:boolean;narration:boolean;}
const defaults:SoundPreferences={volume:70,narratorVolume:100,rain:true,taps:true,narration:true};
let preferences:SoundPreferences=defaults;
let initialized=false;
const listeners=new Set<()=>void>();
const storageKeys:Record<keyof SoundPreferences,string>={volume:'volume',narratorVolume:'narrator-volume',rain:'rain',taps:'buttons',narration:'narration'};
export function getSoundPreferences(){return preferences;}
export function getServerSoundPreferences(){return defaults;}
export function subscribeSoundPreferences(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
function notify(){for(const listener of listeners)listener();}
export function initializeSoundPreferences(defaultVolume=70){
  if(typeof window==='undefined')return;
  const next={...preferences};
  for(const key of Object.keys(storageKeys) as (keyof SoundPreferences)[]){
    let stored:unknown;
    try{stored=JSON.parse(localStorage.getItem('samar-audio-'+storageKeys[key])??'null');}catch{stored=null;}
    if(key==='volume'||key==='narratorVolume')next[key]=typeof stored==='number'&&Number.isFinite(stored)?Math.max(0,Math.min(100,stored)):key==='volume'?Math.max(0,Math.min(100,defaultVolume)):100;
    else if(!initialized)next[key]=typeof stored==='boolean'?stored:defaults[key];
  }
  initialized=true;
  if(JSON.stringify(next)!==JSON.stringify(preferences)){preferences=next;notify();}
}
export function updateSoundPreferences(change:Partial<SoundPreferences>){
  const next={...preferences,...change};
  next.volume=Number.isFinite(next.volume)?Math.max(0,Math.min(100,next.volume)):70;
  next.narratorVolume=Number.isFinite(next.narratorVolume)?Math.max(0,Math.min(100,next.narratorVolume)):100;
  preferences=next;
  for(const key of Object.keys(change) as (keyof SoundPreferences)[]){
    try{localStorage.setItem('samar-audio-'+storageKeys[key],JSON.stringify(next[key]));}catch{/* Preferences remain usable when storage is disabled. */}
  }
  notify();
}
