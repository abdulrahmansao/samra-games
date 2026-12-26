import {SPOKEN_CUES,type AudioLibrary} from './audio-catalog';
import type {GameId} from './types';
import {resolveAudio,type ResolvedClip} from './audio-resolution';
import {packagedClip} from './packaged-audio';
// Web Audio unlocks only in a player gesture. All games share this tab's one mix.
const phrases = {
  tap:[659], bell:[783.99,1174.66,1567.98], bellOpen:[523.25,783.99], question:[392,523], correct:[523.25,659.25,783.99], reveal:[440,587],
  next:[392,494], night:[246,196,147], dawn:[330,440,554], vote:[349,349,466],
  finish:[392,523.25,659.25,783.99,1046.5], tick:[740], wrong:[329.6,277.2],
  introHive:[293.66,369.99,440,493.88,587.33,739.99],hiveClaim:[369.99,493.88,739.99],
  introLetters:[392,493.88,587.33,783.99],introQuiz:[293.66,392,493.88,587.33],
  introLive:[440,659.25,880,1318.51],introWords:[392,523.25,440,659.25],
  introSalfa:[392,523.25,440,659.25],introGuess:[293.66,392,493.88,587.33],
  introMafia:[196,233.08,185],introNight:[220,329.63,261.63,196],
  cardTurn:[554.37,830.61],curtain:[392,493.88,587.33],boardReady:[392,523.25],
  roleReveal:[293.66,440,587.33,880],roleSwap:[659.25,440,329.63,493.88],
  roleTurn:[146.83,220,293.66],investigate:[392,587.33,783.99],
  elimination:[164.81,123.47,82.41],eliminate:[164.81,123.47,82.41],
};
export type GameCue=keyof typeof phrases;
const voices:Partial<Record<GameCue,{wave:OscillatorType;step:number;duration:number}>>={
  bell:{wave:'sine',step:.045,duration:.49},bellOpen:{wave:'triangle',step:.09,duration:.15},
  introHive:{wave:'triangle',step:.074,duration:.20},hiveClaim:{wave:'sine',step:.06,duration:.18},
  introLetters:{wave:'sine',step:.09,duration:.25},introQuiz:{wave:'triangle',step:.095,duration:.21},
  introLive:{wave:'sine',step:.06,duration:.17},introWords:{wave:'triangle',step:.115,duration:.23},
  introMafia:{wave:'triangle',step:.19,duration:.38},introNight:{wave:'sine',step:.14,duration:.39},
  cardTurn:{wave:'sine',step:.06,duration:.13},curtain:{wave:'triangle',step:.09,duration:.17},
  boardReady:{wave:'sine',step:.09,duration:.2},
  roleReveal:{wave:'sine',step:.13,duration:.48},roleSwap:{wave:'triangle',step:.09,duration:.30},
  roleTurn:{wave:'triangle',step:.17,duration:.48},investigate:{wave:'sine',step:.14,duration:.46},
  elimination:{wave:'triangle',step:.21,duration:.65},eliminate:{wave:'triangle',step:.21,duration:.65},
};
export type SoundOptions={enabled:boolean;volume:number;buttons:boolean;storm:boolean;narration?:boolean;narratorVolume?:number;publicNarrator?:boolean;localNarrator?:boolean};

let options:SoundOptions={enabled:false,volume:70,buttons:true,storm:true};
let context:AudioContext|null=null;
let master:GainNode|null=null;
let rain:{source:AudioBufferSourceNode;filter:BiquadFilterNode;gain:GainNode}|null=null;
let cloudNoise:AudioBuffer|null=null;
let thunderTimer:ReturnType<typeof setTimeout>|null=null;
let stormScenes=0,activeStorm=false;
const rumbling=new Set<AudioBufferSourceNode>();
const tones=new Set<OscillatorNode>();
const effects=new Set<AudioBufferSourceNode>();
type UploadChannel='effect'|'narration'|'rain';
type UploadPlayback={source:AudioBufferSourceNode;gain:GainNode;channel:UploadChannel;volume:number};
const uploads=new Set<UploadPlayback>();
const decoded=new Map<string,{promise:Promise<AudioBuffer>;bytes:number}>();
let library:AudioLibrary={},audioScope:GameId|undefined,librarySignature='';
let cueEpoch=0,narrationEpoch=0,rainEpoch=0;
const lastCue=new Map<GameCue,number>();
let speechBusy=false;
let mediaFocus=0;
const mediaInterrupts=new Set<()=>void>();
export function subscribeMediaInterrupt(listener:()=>void){mediaInterrupts.add(listener);return()=>{mediaInterrupts.delete(listener);};}
/** Local focus only; does not modify preferences or game clocks. */
export function acquireMediaFocus(){
  mediaFocus++;stopCues();stopGameAnnouncement();stopStorm();
  let released=false;
  return ()=>{if(released)return;released=true;mediaFocus=Math.max(0,mediaFocus-1);reconcile();};
}
const speechListeners=new Set<()=>void>();
export const getNarrationBusy=()=>speechBusy;
export const getServerNarrationBusy=()=>false;
export function subscribeNarration(listener:()=>void){speechListeners.add(listener);return()=>{speechListeners.delete(listener);};}
function setSpeechBusy(value:boolean){speechBusy=value;for(const listener of speechListeners)listener();updateMix();}
function narratorLevel(){return Math.max(0,Math.min(100,options.narratorVolume??100))/100;}
function updateMix(){
  for(const item of uploads)item.gain.gain.value=item.volume*(item.channel==='narration'?narratorLevel():item.channel==='rain'&&speechBusy?.22:1);
  if(rain)rain.gain.gain.value=.067*(speechBusy?.22:1);
}
function stopNode(source:AudioScheduledSourceNode){try{source.stop();}catch{/* Already finished. */}source.disconnect();}
function stopUploads(channel?:UploadChannel){
  for(const item of uploads)if(!channel||item.channel===channel){uploads.delete(item);stopNode(item.source);item.gain.disconnect();}
}
function stopCues(){cueEpoch++;for(const note of tones)stopNode(note);tones.clear();for(const effect of effects)stopNode(effect);effects.clear();stopUploads('effect');}
export function stopGameAnnouncement(){narrationEpoch++;stopUploads('narration');setSpeechBusy(false);}
export function invalidatePendingEffects(){cueEpoch++;}
/** A caller can cancel only the playback it started, never a later replacement. */
export function ownAudio(start:()=>unknown){
  const beforeSpeech=narrationEpoch;
  start();
  const speech=narrationEpoch;
  return ()=>{if(speech!==beforeSpeech&&speech===narrationEpoch)stopGameAnnouncement();};
}
function clipFor(slot:string){return resolveAudio(library,audioScope?audioScope+'.'+slot:'global.'+slot,'global.'+slot);}
function clipVolume(clip:{volume:number}){return Math.max(0,Math.min(100,Number.isFinite(clip.volume)?clip.volume:100))/100;}
function loadClip(id:string,ctx:AudioContext){
  const cached=decoded.get(id);if(cached)return cached.promise;
  const entry={promise:Promise.resolve(null as unknown as AudioBuffer),bytes:0};
  entry.promise=fetch(id,{credentials:'same-origin'}).then(response=>{
    if(!response.ok)throw new Error('Audio unavailable');return response.arrayBuffer();
  }).then(bytes=>ctx.decodeAudioData(bytes)).then(buffer=>{
    if(buffer.duration>90||buffer.numberOfChannels>2)throw new Error('Recording exceeds playback limit');
    entry.bytes=buffer.length*buffer.numberOfChannels*Float32Array.BYTES_PER_ELEMENT;
    let total=Array.from(decoded.values()).reduce((sum,item)=>sum+item.bytes,0);
    for(const [key,item] of decoded){if(total<=24*1024*1024)break;decoded.delete(key);total-=item.bytes;}
    return buffer;
  });
  decoded.set(id,entry);if(decoded.size>8){const oldest=decoded.keys().next().value;if(oldest)decoded.delete(oldest);}
  void entry.promise.catch(()=>{if(decoded.get(id)===entry)decoded.delete(id);});
  return entry.promise;
}

function playUpload(clip:ResolvedClip,channel:UploadChannel,valid:()=>boolean,loop=false,onFailure?:()=>void){
  const ctx=context;
  if(!ctx||!master||!clip.url)return false;
  void loadClip(clip.url,ctx).then(buffer=>{
    if(context!==ctx||ctx.state!=='running'||!master||!available()||!valid())return;
    const source=ctx.createBufferSource(),gain=ctx.createGain(),volume=clipVolume(clip);
    source.buffer=buffer;source.loop=loop;gain.gain.value=volume*(channel==='narration'?narratorLevel():channel==='rain'&&speechBusy?.22:1);
    const item={source,gain,channel,volume};uploads.add(item);
    source.connect(gain);gain.connect(master);
    source.onended=()=>{uploads.delete(item);source.disconnect();gain.disconnect();if(channel==='narration'&&valid())setSpeechBusy(false);};
    source.start();
  }).catch(()=>{if(context===ctx&&valid()){if(channel==='narration')setSpeechBusy(false);onFailure?.();}/* Missing recordings stay silent. */});
  return true;
}
/** Uploaded public announcements only. Never pass player identities or private results. */
export function playGameAnnouncement(key:string){
  // Suppressed automatic phase speech must not replace a focused manual reference.
  if(mediaFocus)return false;
  stopGameAnnouncement();
  const clip=resolveAudio(library,key),epoch=narrationEpoch;
  if(!audioScope||!key.startsWith(audioScope+'.narration.')||!canSpeak()||context?.state!=='running'||!clip?.enabled||clip.metadata?.manual||clip.metadata?.localNarrator&&!options.localNarrator)return false;
  setSpeechBusy(true);
  return playUpload(clip,'narration',()=>epoch===narrationEpoch&&options.narration!==false);
}
function canSpeak(){return !mediaFocus&&available()&&!!audioScope&&options.publicNarrator!==false&&options.narration!==false&&narratorLevel()>0;}
/** Only intentional atlas controls may request manual recordings. Never receives identities. */
export function playRoleGuide(key:string){
  for(const listener of mediaInterrupts)listener();
  stopStorm();
  stopGameAnnouncement();const metadata=packagedClip(key),epoch=narrationEpoch;
  const clip=key.startsWith('role-guide.')&&metadata?.manual?{url:metadata.url,enabled:true,volume:100}:['jarimah.narration.hunter','jarimah.narration.villager','jarimah.narration.tanner','crime.narration.citizen'].includes(key)?resolveAudio(library,key):undefined;
  if(!clip?.enabled||!available()||options.narration===false||narratorLevel()===0||context?.state!=='running')return false;
  setSpeechBusy(true);return playUpload(clip,'narration',()=>epoch===narrationEpoch&&options.narration!==false);
}
export function configureSoundLibrary(next:AudioLibrary={},scope?:GameId){
  const signature=JSON.stringify(next);
  if(signature===librarySignature&&scope===audioScope)return;
  library=next;librarySignature=signature;audioScope=scope;
  stopCues();stopGameAnnouncement();stopStorm();lastCue.clear();reconcile();
}
export function getSoundOptions():Readonly<SoundOptions>{return options;}

function available(){return typeof document!=='undefined'&&!document.hidden&&options.enabled&&options.volume>0;}
function stopStorm(){
  if(thunderTimer!==null)clearTimeout(thunderTimer);
  thunderTimer=null;activeStorm=false;rainEpoch++;stopUploads('rain');
  const bed=rain;rain=null;
  if(bed){stopNode(bed.source);bed.filter.disconnect();bed.gain.disconnect();}
  for(const source of rumbling)stopNode(source);
  rumbling.clear();
}
function createNoise(ctx:AudioContext){
  // A short, cross-faded mono loop keeps the stadium cue bundle free of audio downloads.
  const rate=Math.min(ctx.sampleRate,22050),n=rate*3,fade=Math.floor(rate*.13);
  const buffer=ctx.createBuffer(1,n,rate),samples=buffer.getChannelData(0);
  const texture=new Float32Array(n+fade);
  for(let i=0;i<texture.length;i++)texture[i]=Math.random()*2-1;
  samples.set(texture.subarray(0,n));
  for(let i=0;i<fade;i++)samples[i]=texture[i+n]*(1-i/fade)+texture[i]*(i/fade);
  return buffer;
}
function noise(ctx:AudioContext){return cloudNoise??(cloudNoise=createNoise(ctx));}
function createRainBed(ctx:AudioContext,destination:AudioNode,buffer:AudioBuffer,level=1){
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain(),now=ctx.currentTime;
  source.buffer=buffer;source.loop=true;filter.type='lowpass';filter.frequency.value=3200;
  gain.gain.setValueAtTime(.001,now);gain.gain.linearRampToValueAtTime(.067*level,now+1.5);
  source.connect(filter);filter.connect(gain);gain.connect(destination);source.start();
  return {source,filter,gain};
}
function createThunder(ctx:AudioContext,destination:AudioNode,buffer:AudioBuffer,level=1){
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain(),t=ctx.currentTime;
  source.buffer=buffer;source.loop=true;source.playbackRate.value=.48;
  filter.type='lowpass';filter.frequency.setValueAtTime(360,t);filter.frequency.exponentialRampToValueAtTime(80,t+2.8);
  gain.gain.setValueAtTime(.001,t);gain.gain.exponentialRampToValueAtTime(Math.max(.001,.42*level),t+.16);
  gain.gain.exponentialRampToValueAtTime(Math.max(.001,.10*level),t+.72);gain.gain.exponentialRampToValueAtTime(Math.max(.001,.26*level),t+1.05);
  gain.gain.exponentialRampToValueAtTime(.001,t+3.1);
  source.connect(filter);filter.connect(gain);gain.connect(destination);
  return {source,filter,gain};
}
function scheduleThunder(ctx:AudioContext,delay:number){
  thunderTimer=setTimeout(()=>{
    thunderTimer=null;
    if(!activeStorm||!available()||ctx!==context||ctx.state!=='running'||!master)return;
    const clip=clipFor('rain'),level=clip?clipVolume(clip):1;
    const {source,filter,gain}=createThunder(ctx,master,noise(ctx),level);rumbling.add(source);
    source.onended=()=>{rumbling.delete(source);source.disconnect();filter.disconnect();gain.disconnect();};
    source.start();source.stop(ctx.currentTime+3.2);
    scheduleThunder(ctx,14000+Math.random()*12000);
  },delay);
}
function reconcile(){
  const ctx=context;
  if(!ctx||!master)return;
  const allowed=available();
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.setValueAtTime(allowed?options.volume/100:0,ctx.currentTime);
  if(!allowed){stopCues();stopGameAnnouncement();}
  const rainClip=clipFor('rain');
  const shouldRain=allowed&&!mediaFocus&&options.storm&&rainClip?.enabled!==false&&(!rainClip||clipVolume(rainClip)>0)&&stormScenes>0&&ctx.state==='running';
  if(!shouldRain){if(activeStorm)stopStorm();return;}
  if(activeStorm)return;
  if(rainClip?.url){const epoch=rainEpoch;activeStorm=true;const requested=playUpload(rainClip,'rain',()=>epoch===rainEpoch&&activeStorm&&options.storm,true,()=>{activeStorm=false;});if(!requested)activeStorm=false;return;}
  rain=createRainBed(ctx,master,noise(ctx),rainClip?clipVolume(rainClip):1);
  activeStorm=true;scheduleThunder(ctx,3000+Math.random()*4500);
}
export function configureSound(next:SoundOptions){
  const lostAuthority=options.publicNarrator!==false&&next.publicNarrator===false;
  options={...next,volume:Math.max(0,Math.min(100,Number.isFinite(next.volume)?next.volume:70))};
  if(options.narration===false||narratorLevel()===0||lostAuthority)stopGameAnnouncement();
  updateMix();
  reconcile();
}
export function enterStorm(){
  stormScenes++;reconcile();
  let released=false;
  return ()=>{if(!released){released=true;stormScenes--;reconcile();}};
}
let listening=false;
function unlock(){
  if(!listening||!available())return;
  try{
    const Audio=window.AudioContext || (window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
    if(!Audio)return;
    if(!context){
      context=new Audio();master=context.createGain();master.connect(context.destination);
      context.onstatechange=reconcile;
    }
    const ctx=context;
    if(ctx.state==='suspended'){
      void ctx.resume().then(()=>{if(ctx===context)reconcile();}).catch(()=>{});
    }
    reconcile();
  }catch{/* Browser sound support is optional. */}
}
export function playGameCue(cue:GameCue){
  const ctx=context;
  if(mediaFocus)return;
  if(!audioScope||!ctx||ctx.state!=='running'||!master||!available()||(cue==='tap'&&!options.buttons))return;
  const time=performance.now(),last=lastCue.get(cue);
  if(last!==undefined&&time-last<100)return;
  lastCue.set(cue,time);
  const clip=clipFor(cue);
  if(clip?.enabled===false)return;
  if(clip?.url){
    const spoken=SPOKEN_CUES.has(cue);
    if(spoken){
      if(!canSpeak()||clip.metadata?.manual)return;
      // Exact mystery stage speech owns public phases, not generic congratulations/cues.
      if((audioScope==='crime'||audioScope==='jarimah')&&!cue.startsWith('intro'))return;
      stopGameAnnouncement();const epoch=narrationEpoch;setSpeechBusy(true);
      playUpload(clip,'narration',()=>epoch===narrationEpoch&&canSpeak());
    }else {const epoch=cueEpoch;playUpload(clip,'effect',()=>epoch===cueEpoch&&(cue!=='tap'||options.buttons));}
    return;
  }
  synthesizeCue(ctx,master,cue,clip?clipVolume(clip):1,tones,effects,()=>noise(ctx));
}
function synthesizeCue(ctx:AudioContext,destination:AudioNode,cue:GameCue,cueVolume:number,tones:Set<OscillatorNode>,effects:Set<AudioBufferSourceNode>,getNoise:()=>AudioBuffer){
  const voice=voices[cue],tap=cue==='tap',step=voice?.step??(cue==='finish'?.135:cue==='correct'?.085:.12);
  let durationSeconds=0;
  phrases[cue].forEach((hz,index)=>{
    const osc=ctx.createOscillator(),gain=ctx.createGain(),start=ctx.currentTime+.005+index*step;
    const duration=voice?.duration??(tap?.055:cue==='finish'&&index===phrases[cue].length-1?.49:.23);
    osc.type=voice?.wave??(tap||cue==='night'?'triangle':'sine');osc.frequency.value=hz;
    if(tap)osc.frequency.exponentialRampToValueAtTime(420,start+.045);
    gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(Math.max(.0001,(tap?.027:cue==='finish'?.09:.075)*cueVolume),start+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    tones.add(osc);osc.connect(gain);gain.connect(destination);osc.onended=()=>{tones.delete(osc);osc.disconnect();gain.disconnect();};
    osc.start(start);osc.stop(start+duration+.01);
    durationSeconds=Math.max(durationSeconds,.005+index*step+duration+.01);
  });
  if(['roleSwap','roleTurn','elimination','eliminate'].includes(cue)){
    const impact=cue==='elimination'||cue==='eliminate';
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain(),now=ctx.currentTime;
    source.buffer=getNoise();filter.type=impact?'lowpass':'bandpass';
    filter.frequency.setValueAtTime(impact?240:420,now);
    filter.frequency.exponentialRampToValueAtTime(impact?65:1800,now+.45);
    gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(Math.max(.0001,(impact?.12:.035)*cueVolume),now+.09);
    gain.gain.exponentialRampToValueAtTime(.0001,now+.8);
    source.connect(filter);filter.connect(gain);gain.connect(destination);effects.add(source);
    source.onended=()=>{effects.delete(source);source.disconnect();filter.disconnect();gain.disconnect();};
    source.start();source.stop(now+.82);durationSeconds=Math.max(durationSeconds,.82);
  }
  return durationSeconds;
}

/** A gesture-only audition, isolated from player preferences and uploaded overrides. */
export function startDefaultAudioPreview(cue:GameCue|'rain',onEnded:()=>void):{stop:()=>void;ready:Promise<void>}{
  let ctx:AudioContext|null=null,output:GainNode|null=null,stopped=false;
  let endTimer:ReturnType<typeof setTimeout>|undefined,previewThunderTimer:ReturnType<typeof setTimeout>|undefined;
  const previewTones=new Set<OscillatorNode>(),previewEffects=new Set<AudioBufferSourceNode>();
  const beds=new Set<ReturnType<typeof createRainBed>>();
  const onVisibility=()=>{if(document.hidden)stop();};
  function stop(){
    if(stopped)return;stopped=true;
    clearTimeout(endTimer);clearTimeout(previewThunderTimer);
    if(typeof document!=='undefined')document.removeEventListener('visibilitychange',onVisibility);
    if(typeof window!=='undefined')window.removeEventListener('pagehide',stop);
    for(const node of previewTones)stopNode(node);previewTones.clear();
    for(const node of previewEffects)stopNode(node);previewEffects.clear();
    for(const bed of beds){stopNode(bed.source);bed.filter.disconnect();bed.gain.disconnect();}beds.clear();
    output?.disconnect();
    if(ctx&&ctx.state!=='closed')void ctx.close().catch(()=>{});
    onEnded();
  }
  let ready:Promise<void>;
  try{
    const Audio=typeof window!=='undefined'&&(window.AudioContext||(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext);
    if(!Audio)throw new Error('Audio preview is not supported');
    ctx=new Audio();
    const previewContext=ctx;
    // Resume immediately in the click handler, before any asynchronous boundary.
    const resumed=ctx.state==='running'?Promise.resolve():ctx.resume();
    document.addEventListener('visibilitychange',onVisibility);window.addEventListener('pagehide',stop);
    ready=resumed.then(()=>{
      if(stopped)return;
      if(document.hidden){stop();return;}
      if(previewContext.state!=='running')throw new Error('Audio preview could not start');
      output=previewContext.createGain();output.gain.value=.7;output.connect(previewContext.destination);
      let previewNoise:AudioBuffer|undefined;
      const getNoise=()=>previewNoise??(previewNoise=createNoise(previewContext));
      if(cue==='rain'){
        beds.add(createRainBed(previewContext,output,getNoise()));
        previewThunderTimer=setTimeout(()=>{
          if(stopped||!output)return;
          const thunder=createThunder(previewContext,output,getNoise());beds.add(thunder);
          thunder.source.onended=()=>{beds.delete(thunder);thunder.source.disconnect();thunder.filter.disconnect();thunder.gain.disconnect();};
          thunder.source.start();thunder.source.stop(previewContext.currentTime+3.2);
        },3000);
        endTimer=setTimeout(stop,8000);
      }else{
        const duration=synthesizeCue(previewContext,output,cue,1,previewTones,previewEffects,getNoise);
        endTimer=setTimeout(stop,Math.ceil(duration*1000)+50);
      }
    }).catch(error=>{if(stopped)return;stop();throw error;});
  }catch(error){stop();ready=Promise.reject(error);}
  return {stop,ready};
}

function visibility(){
  reconcile();
  if(document.hidden){if(context?.state==='running')void context.suspend().catch(()=>{});}
  else if(context)unlock();
}
export function enableFromGesture(next:SoundOptions){configureSound(next);unlock();}
export function listenForGameAudio(){
  listening=true;
  const click=(event:MouseEvent)=>{
    if(!(event.target instanceof Element))return;
    const button=event.target.closest('button,a[href],summary,[role="button"]');
    if(!button||button.matches(':disabled,[aria-disabled="true"]')||button.closest('[data-sound-controls]'))return;
    unlock();playGameCue('tap');
  };
  document.addEventListener('pointerdown',unlock,{passive:true,capture:true});
  document.addEventListener('keydown',unlock,true);document.addEventListener('click',click,true);
  document.addEventListener('visibilitychange',visibility);
  return ()=>{
    listening=false;
    document.removeEventListener('pointerdown',unlock,true);document.removeEventListener('keydown',unlock,true);
    document.removeEventListener('click',click,true);document.removeEventListener('visibilitychange',visibility);
    stopCues();stopStorm();stopGameAnnouncement();const ctx=context;context=null;master?.disconnect();master=null;cloudNoise=null;decoded.clear();lastCue.clear();
    if(ctx){ctx.onstatechange=null;if(ctx.state!=='closed')void ctx.close().catch(()=>{});}
  };
}
