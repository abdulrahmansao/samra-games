import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import type {AudioLibrary} from './audio-catalog';
import {PACKAGED_AUDIO} from './packaged-audio';
import {createElement} from 'react';
import {act,cleanup,fireEvent,render,renderHook,screen} from '@testing-library/react';

function parameter(){return {value:0,cancelScheduledValues:vi.fn(),setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()};}
class Node {
  connections:unknown[]=[];
  connect=vi.fn((target:unknown)=>{this.connections.push(target);});
  disconnect=vi.fn();start=vi.fn();stop=vi.fn();
  onended:(()=>void)|null=null;gain=parameter();frequency=parameter();playbackRate=parameter();
  type='';loop=false;buffer:unknown=null;
}
const contexts:FakeContext[]=[];
function buffer(seconds=1,channels=1){return {duration:seconds,numberOfChannels:channels,length:48000*seconds,getChannelData:()=>new Float32Array(66150)} as unknown as AudioBuffer;}
class FakeContext {
  state:AudioContextState='running';sampleRate=48000;currentTime=0;destination=new Node();
  onstatechange:(()=>void)|null=null;sources:Node[]=[];oscillators:Node[]=[];gains:Node[]=[];
  constructor(){contexts.push(this);}
  createGain=()=>{const value=new Node();this.gains.push(value);return value;};
  createBufferSource=()=>{const value=new Node();this.sources.push(value);return value;};
  createOscillator=()=>{const value=new Node();this.oscillators.push(value);return value;};
  createBiquadFilter=()=>new Node();createBuffer=()=>buffer();
  decodeAudioData=vi.fn(async()=>buffer());
  resume=vi.fn(async()=>{this.state='running';});
  suspend=vi.fn(async()=>{this.state='suspended';});
  close=vi.fn(async()=>{this.state='closed';});
}
const first='a'.repeat(64),second='b'.repeat(64),third='c'.repeat(64);
const response=()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(8)}) as Response;
const sound={enabled:true,volume:70,buttons:true,storm:false,narration:true};
let audio:typeof import('./game-audio'),stop:(()=>void)|undefined;
async function settle(){await vi.waitFor(()=>expect(vi.mocked(fetch).mock.results.every(r=>r.type==='return')).toBe(true));await new Promise(resolve=>setTimeout(resolve,0));}
function start(library:AudioLibrary={},scope:'crime'|'jarimah'|'letters'='crime'){
  stop=audio.listenForGameAudio();audio.configureSoundLibrary(library,scope);audio.enableFromGesture(sound);return contexts.at(-1)!;
}
beforeEach(async()=>{
  vi.resetModules();contexts.length=0;
  vi.stubGlobal('AudioContext',FakeContext);
  vi.stubGlobal('fetch',vi.fn(async()=>response()));
  Object.defineProperty(window,'speechSynthesis',{value:{speak:vi.fn(),cancel:vi.fn(),getVoices:vi.fn()},configurable:true});
  audio=await import('./game-audio');
});
afterEach(()=>{cleanup();stop?.();stop=undefined;vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('uploaded game audio',()=>{
  it.each(['stop','mute','close'] as const)('manual reference survives real phase transition and stale auto decode until explicit %s',async action=>{
    const {useMysteryNarration}=await import('../hooks/use-game-audio');const {default:Reference}=await import('../components/RoleGuideAudio');
    const ctx=start();let resolve:(value:AudioBuffer)=>void=()=>{};
    const hook=renderHook(({stage})=>useMysteryNarration(stage,'crime.narration.vote',true),{initialProps:{stage:'match/1/night'}});
    ctx.decodeAudioData.mockReturnValueOnce(new Promise(r=>{resolve=r;}));hook.rerender({stage:'match/1/vote'});await settle();
    const reference=render(createElement(Reference,{scope:'crime',role:'mafia'}));fireEvent.click(screen.getByRole('button',{name:'اسمع شرح الشخصية'}));await settle();
    const manual=ctx.sources.at(-1);if(!manual)throw new Error('manual reference missing');const count=ctx.sources.length;
    hook.rerender({stage:'match/2/night'});expect(audio.playGameAnnouncement('crime.narration.dawn')).toBe(false);
    resolve(buffer());await settle();expect(ctx.sources).toHaveLength(count);expect(manual.stop).not.toHaveBeenCalled();expect(audio.getNarrationBusy()).toBe(true);
    if(action==='stop')fireEvent.click(screen.getByRole('button',{name:'إيقاف الشرح الصوتي'}));
    if(action==='mute')act(()=>audio.configureSound({...sound,narration:false}));
    if(action==='close')reference.unmount();
    await settle();expect(manual.stop).toHaveBeenCalled();expect(audio.getNarrationBusy()).toBe(false);
    act(()=>audio.configureSound(sound));let resumed=false;act(()=>{resumed=audio.playGameAnnouncement('crime.narration.night');});expect(resumed).toBe(true);
  });
  it.each(['transition','exit'] as const)('real stage hook invalidates deferred effect on %s without cancelling newer speech',async action=>{
    const {useStageSound}=await import('../hooks/use-game-audio');const ctx=start({},'letters');let resolve:(value:AudioBuffer)=>void=()=>{};
    const initialProps:{stage:string;cue:'cardTurn'|undefined}={stage:'match/1',cue:undefined};
    const hook=renderHook(({stage,cue})=>useStageSound(stage,cue),{initialProps});
    ctx.decodeAudioData.mockReturnValueOnce(new Promise(r=>{resolve=r;}));hook.rerender({stage:'match/2',cue:'cardTurn'});await settle();
    audio.playGameCue('correct');await settle();const voice=ctx.sources.at(-1);if(!voice)throw new Error('new speech missing');const count=ctx.sources.length;
    if(action==='transition')hook.rerender({stage:'match/3',cue:undefined});else hook.unmount();
    resolve(buffer());await settle();expect(ctx.sources).toHaveLength(count);expect(voice.stop).not.toHaveBeenCalled();
  });
  it.each(['timeout','skip','cleanup'] as const)('real parent/child fresh intro survives baseline and newer speech survives intro %s',async action=>{
    vi.stubGlobal('matchMedia',()=>({matches:false}));HTMLDialogElement.prototype.show=function(){this.setAttribute('open','');};HTMLDialogElement.prototype.close=function(){};
    const {default:Opening}=await import('../components/GameOpening');const {useMysteryNarration}=await import('../hooks/use-game-audio');
    const ctx=start();
    function Parent({fresh}:{fresh:boolean}){useMysteryNarration('match/1/night','crime.narration.night',!fresh);return fresh?createElement(Opening,{game:'crime',title:'مافيا',onDone:()=>{}}):null;}
    const timers=vi.spyOn(window,'setTimeout');const view=render(createElement(Parent,{fresh:true}));await settle();expect(ctx.sources).toHaveLength(1);expect(ctx.sources[0].stop).not.toHaveBeenCalled();
    audio.playGameAnnouncement('crime.narration.vote');await settle();const latest=ctx.sources.at(-1);if(!latest)throw new Error('new voice missing');
    if(action==='timeout'){const timer=timers.mock.calls.find(call=>Number(call[1])>2450);if(!timer||typeof timer[0]!=='function')throw new Error('intro timer missing');timer[0]();}
    if(action==='skip')fireEvent.click(screen.getByRole('button',{name:'تخطّ المقدمة'}));
    if(action==='cleanup')view.unmount();
    expect(latest.stop).not.toHaveBeenCalled();view.unmount();audio.stopGameAnnouncement();
    const count=ctx.sources.length;render(createElement(Parent,{fresh:false}));await settle();expect(ctx.sources).toHaveLength(count);
  });
  it.each(['introLetters','introMafia','introNight'] as const)('old %s owner cannot stop replacement speech but can cancel its pending intro',async(cue)=>{
    const ctx=start({},cue==='introLetters'?'letters':cue==='introMafia'?'crime':'jarimah');
    const cancel=audio.ownAudio(()=>audio.playGameCue(cue));await settle();
    const cancelNew=audio.ownAudio(()=>cue==='introLetters'?audio.playGameCue('correct'):audio.playGameAnnouncement((cue==='introMafia'?'crime':'jarimah')+'.narration.vote'));await settle();
    const latest=ctx.sources.at(-1);if(!latest)throw new Error('missing speech');cancel();cancel();expect(latest.stop).not.toHaveBeenCalled();cancelNew();expect(latest.stop).toHaveBeenCalled();
    let resolve:(value:AudioBuffer)=>void=()=>{};ctx.decodeAudioData.mockReturnValueOnce(new Promise(r=>{resolve=r;}));
    audio.configureSoundLibrary({},'letters');const count=ctx.sources.length;const pending=audio.ownAudio(()=>audio.playGameCue('introQuiz'));await settle();pending();resolve(buffer());await settle();expect(ctx.sources).toHaveLength(count);
  });
  it('passive hunter disable prevents fetch and custom recording/level override default',async()=>{
    const ctx=start({'jarimah.narration.hunter':{enabled:false,volume:100}},'jarimah');expect(audio.playRoleGuide('jarimah.narration.hunter')).toBe(false);expect(fetch).not.toHaveBeenCalled();
    audio.configureSoundLibrary({'jarimah.narration.hunter':{enabled:true,assetId:first,volume:31}},'jarimah');
    expect(audio.playRoleGuide('jarimah.narration.hunter')).toBe(true);await settle();expect(vi.mocked(fetch).mock.calls[0][0]).toContain(first);
    expect((ctx.sources[0].connections[0] as Node).gain.value).toBe(.31);
  });
  it.each(['cardTurn','investigate'] as const)('pending %s is invalidated on phase/exit while current-phase effects play normally',async cue=>{
    const ctx=start();let resolve:(value:AudioBuffer)=>void=()=>{};ctx.decodeAudioData.mockReturnValueOnce(new Promise(r=>{resolve=r;}));
    audio.playGameCue(cue);await settle();audio.invalidatePendingEffects();resolve(buffer());await settle();expect(ctx.sources).toHaveLength(0);
    await new Promise(r=>setTimeout(r,110));audio.playGameCue(cue);await settle();expect(ctx.sources).toHaveLength(1);
  });
  it('an old media focus release does not cancel a newer manual reference',async()=>{
    const ctx=start();const old=audio.acquireMediaFocus();const next=audio.acquireMediaFocus();audio.playRoleGuide('role-guide.crime.mafia');await settle();const latest=ctx.sources.at(-1);old();expect(latest?.stop).not.toHaveBeenCalled();next();audio.stopGameAnnouncement();
  });
  it('tutorial focus cancels pending speech and rain without changing preferences or replaying old speech',async()=>{
    const ctx=start();audio.configureSound({...sound,storm:true});const leave=audio.enterStorm();
    audio.playGameAnnouncement('crime.narration.night');await settle();
    const before=audio.getSoundOptions(),count=ctx.sources.length;
    const release=audio.acquireMediaFocus();expect(ctx.sources.every(s=>s.stop.mock.calls.length>0)).toBe(true);
    expect(audio.playGameAnnouncement('crime.narration.dawn')).toBe(false);audio.playGameCue('introMafia');
    await settle();expect(ctx.sources).toHaveLength(count);expect(audio.getSoundOptions()).toEqual(before);
    release();await settle();expect(audio.getNarrationBusy()).toBe(false);expect(audio.getSoundOptions()).toEqual(before);leave();
  });
  it('adjusts active narrator gain immediately, ducks rain and skip restores rain without advancing anything',async()=>{
    const ctx=start();audio.configureSound({...sound,storm:true,narratorVolume:80});const leave=audio.enterStorm();
    audio.playGameAnnouncement('crime.narration.night');await settle();
    const voice=ctx.sources.find(s=>!s.loop),bed=ctx.sources.find(s=>s.loop);
    expect(voice).toBeDefined();expect(bed).toBeDefined();if(!voice||!bed)throw new Error('missing sources');
    const voiceGain=voice.connections[0] as Node,bedGain=bed.connections[0] as Node;
    expect(voiceGain.gain.value).toBe(.8);expect(bedGain.gain.value).toBe(.22);
    audio.configureSound({...sound,storm:true,narratorVolume:25});expect(voiceGain.gain.value).toBe(.25);
    audio.stopGameAnnouncement();expect(voice.stop).toHaveBeenCalledTimes(1);expect(bed.stop).not.toHaveBeenCalled();expect(bedGain.gain.value).toBe(1);expect(audio.getNarrationBusy()).toBe(false);leave();
  });
  it.each(['skip','master','phase','narrator'] as const)('invalidates pending speech on %s even if later unmuted',async(reason)=>{
    let release:(value:AudioBuffer)=>void=()=>{};
    const ctx=start();ctx.decodeAudioData.mockReturnValueOnce(new Promise(resolve=>{release=resolve;}));
    audio.playGameAnnouncement('crime.narration.night');await settle();expect(audio.getNarrationBusy()).toBe(true);
    if(reason==='skip')audio.stopGameAnnouncement();
    if(reason==='master')audio.configureSound({...sound,enabled:false});
    if(reason==='narrator')audio.configureSound({...sound,narration:false});
    if(reason==='phase')audio.configureSoundLibrary({},'jarimah');
    audio.configureSound(sound);release(buffer());await settle();expect(ctx.sources).toHaveLength(0);
  });
  it('classifies spoken generic uploads as narration while effects remain available when narration is muted',async()=>{
    const ctx=start({'global.correct':{assetId:first,enabled:true,volume:75}},'letters');
    audio.playGameCue('correct');await settle();expect(audio.getNarrationBusy()).toBe(true);
    audio.configureSound({...sound,narration:false});expect(ctx.sources[0].stop).toHaveBeenCalledTimes(1);
    audio.playGameCue('bell');await settle();expect(ctx.sources).toHaveLength(2);expect(ctx.sources[1].stop).not.toHaveBeenCalled();
  });
  it('prevents player-phone speech, manual passive role autoplay, simultaneous-night role calls and duplicate generic mystery speech',async()=>{
    start();audio.configureSound({...sound,publicNarrator:false});expect(audio.playGameAnnouncement('crime.narration.night')).toBe(false);
    audio.configureSound({...sound,publicNarrator:true,localNarrator:false});expect(audio.playGameAnnouncement('crime.narration.mafia')).toBe(false);expect(audio.playGameAnnouncement('crime.narration.citizen')).toBe(false);
    audio.playGameCue('night');audio.playGameCue('finish');expect(fetch).not.toHaveBeenCalled();
    audio.configureSound({...sound,localNarrator:true});expect(audio.playGameAnnouncement('crime.narration.doctor')).toBe(true);await settle();expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('loads only triggered recordings and reuses the bounded decoded cache',async()=>{
    start({},'letters');expect(fetch).not.toHaveBeenCalled();audio.playGameCue('question');await settle();audio.stopGameAnnouncement();
    await new Promise(resolve=>setTimeout(resolve,110));audio.playGameCue('question');await settle();expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('uses reviewed defaults but never browser speech synthesis',()=>{
    start();
    expect(audio.playGameAnnouncement('crime.narration.night')).toBe(true);
    expect(fetch).toHaveBeenCalledWith(PACKAGED_AUDIO['crime.narration.night'].url,{credentials:'same-origin'});
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
    expect(window.speechSynthesis.getVoices).not.toHaveBeenCalled();
  });

  it('prefers the active game recording and honors a disabled override without generated fallback',async()=>{
    const ctx=start({'global.finish':{assetId:first,enabled:true,volume:100},'letters.finish':{assetId:second,enabled:true,volume:40}},'letters');
    audio.playGameCue('finish');await settle();
    expect(fetch).toHaveBeenCalledWith('/api/audio?id='+second,{credentials:'same-origin'});
    expect(ctx.oscillators).toHaveLength(0);
    expect(ctx.sources).toHaveLength(1);
    expect((ctx.sources[0].connections[0] as Node).gain.value).toBe(.4);
    expect(ctx.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(.7,0);
    audio.configureSoundLibrary({'global.finish':{assetId:first,enabled:true,volume:100},'letters.finish':{enabled:false,volume:100}},'letters');
    audio.playGameCue('finish');
    expect(fetch).toHaveBeenCalledTimes(1);expect(ctx.oscillators).toHaveLength(0);
  });

  it('inherits the global recording for script-only overrides and after removing a game recording',async()=>{
    const shared={assetId:first,enabled:true,volume:80};
    const ctx=start({'global.finish':shared,'letters.finish':{enabled:true,volume:35,script:'مبروك للفائز'}},'letters');
    audio.playGameCue('finish');await settle();
    expect(fetch).toHaveBeenCalledWith('/api/audio?id='+first,{credentials:'same-origin'});
    expect(ctx.oscillators).toHaveLength(0);
    expect((ctx.sources[0].connections[0] as Node).gain.value).toBe(.35);
    audio.configureSoundLibrary({'global.finish':shared,'letters.finish':{assetId:second,enabled:true,volume:65}},'letters');
    audio.playGameCue('finish');await settle();
    expect(fetch).toHaveBeenLastCalledWith('/api/audio?id='+second,{credentials:'same-origin'});
    audio.configureSoundLibrary({'global.finish':shared,'letters.finish':{enabled:true,volume:65,script:'تسجيل جديد لاحقًا'}},'letters');
    audio.playGameCue('finish');await settle();
    expect(ctx.sources).toHaveLength(3);
    expect(ctx.sources[2].buffer).toBe(ctx.sources[0].buffer);
    expect((ctx.sources[2].connections[0] as Node).gain.value).toBe(.65);
    expect(ctx.oscillators).toHaveLength(0);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('discards narration loaded after its channel was muted and never plays another game announcement',async()=>{
    let release!:(value:Response)=>void;
    vi.mocked(fetch).mockReturnValue(new Promise(resolve=>{release=resolve;}));
    const ctx=start({'crime.narration.night':{assetId:first,enabled:true,volume:100},'jarimah.narration.seer':{assetId:second,enabled:true,volume:100}});
    expect(audio.playGameAnnouncement('jarimah.narration.seer')).toBe(false);
    expect(audio.playGameAnnouncement('crime.narration.night')).toBe(true);
    audio.configureSound({...sound,narration:false});release(response());await settle();
    expect(ctx.sources).toHaveLength(0);
  });

  it('keeps rain and narration independent and cancels a delayed cue when the game changes',async()=>{
    const ctx=start({'global.rain':{assetId:first,enabled:true,volume:30},'crime.narration.night':{assetId:second,enabled:true,volume:100},'crime.finish':{assetId:third,enabled:true,volume:100}});
    audio.configureSound({...sound,storm:true});const leave=audio.enterStorm();audio.playGameAnnouncement('crime.narration.night');await settle();
    const rain=ctx.sources.find(source=>source.loop)!,narration=ctx.sources.find(source=>!source.loop)!;
    expect(rain).toBeDefined();expect(narration).toBeDefined();
    audio.configureSound({...sound,storm:false});
    expect(rain.stop).toHaveBeenCalledTimes(1);expect(narration.stop).not.toHaveBeenCalled();
    audio.configureSound({...sound,narration:false});expect(narration.stop).toHaveBeenCalledTimes(1);
    let release!:(value:Response)=>void;vi.mocked(fetch).mockReturnValueOnce(new Promise(resolve=>{release=resolve;}));
    audio.playGameCue('finish');audio.configureSoundLibrary({},'jarimah');release(response());await settle();
    expect(ctx.sources).toHaveLength(2);leave();
  });

  it('keeps late recordings cancelled after hiding and returning to the tab',async()=>{
    let release!:(value:Response)=>void,hidden=false;
    vi.spyOn(document,'hidden','get').mockImplementation(()=>hidden);
    vi.mocked(fetch).mockReturnValueOnce(new Promise(resolve=>{release=resolve;}));
    const ctx=start({'crime.narration.night':{assetId:first,enabled:true,volume:100}});
    audio.playGameAnnouncement('crime.narration.night');
    hidden=true;document.dispatchEvent(new Event('visibilitychange'));
    hidden=false;document.dispatchEvent(new Event('visibilitychange'));
    release(response());await settle();
    expect(ctx.sources).toHaveLength(0);
  });

  it('honors zero ambient volume and rejects oversized decoded recordings',async()=>{
    const ctx=start({'global.rain':{enabled:true,volume:0},'crime.narration.night':{assetId:first,enabled:true,volume:100}});
    audio.configureSound({...sound,storm:true});const leave=audio.enterStorm();
    expect(ctx.sources).toHaveLength(0);
    ctx.decodeAudioData.mockResolvedValueOnce(buffer(91));
    audio.playGameAnnouncement('crime.narration.night');await settle();
    expect(ctx.sources).toHaveLength(0);leave();
  });

  it('can retry a failed rain recording on the next gesture without a tight retry loop',async()=>{
    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
    const ctx=start({'global.rain':{assetId:first,enabled:true,volume:50}});
    audio.configureSound({...sound,storm:true});const leave=audio.enterStorm();await settle();
    expect(fetch).toHaveBeenCalledTimes(1);expect(ctx.sources).toHaveLength(0);
    audio.enableFromGesture({...sound,storm:true});await settle();
    expect(fetch).toHaveBeenCalledTimes(2);expect(ctx.sources).toHaveLength(1);expect(ctx.sources[0].loop).toBe(true);leave();
  });
});

describe('isolated default audio previews',()=>{
  it('auditions the original sound without changing muted player preferences or uploaded overrides',async()=>{
    const game=start({'global.finish':{assetId:first,enabled:true,volume:45}},'letters');
    audio.configureSound({...sound,enabled:false});
    const preferences=audio.getSoundOptions(),ended=vi.fn();
    const preview=audio.startDefaultAudioPreview('finish',ended);await preview.ready;
    const audition=contexts.at(-1)!;
    expect(audition).not.toBe(game);expect(audition.oscillators).toHaveLength(5);
    expect(game.oscillators).toHaveLength(0);expect(fetch).not.toHaveBeenCalled();
    expect(audio.getSoundOptions()).toBe(preferences);
    preview.stop();preview.stop();
    expect(ended).toHaveBeenCalledTimes(1);expect(audition.close).toHaveBeenCalledTimes(1);
    expect(game.close).not.toHaveBeenCalled();
    audio.configureSound(sound);audio.playGameCue('finish');await settle();
    expect(fetch).toHaveBeenCalledWith('/api/audio?id='+first,{credentials:'same-origin'});
    expect(game.sources).toHaveLength(1);
  });

  it('keeps the legacy synthesized audition isolated from packaged playback',async()=>{
    const game=start();audio.playGameCue('roleSwap');await settle();
    const preview=audio.startDefaultAudioPreview('roleSwap',vi.fn());await preview.ready;
    const audition=contexts.at(-1)!;
    expect(audition.oscillators).toHaveLength(4);expect(game.oscillators).toHaveLength(0);
    expect(game.sources).toHaveLength(1);expect(fetch).toHaveBeenCalledWith(PACKAGED_AUDIO['global.roleSwap'].url,{credentials:'same-origin'});
    expect(audition.sources).toHaveLength(1);
    preview.stop();
  });

  it('resumes during the gesture and never starts a preview cancelled while resume is pending',async()=>{
    let release!:()=>void;
    vi.stubGlobal('AudioContext',class extends FakeContext{
      state:AudioContextState='suspended';
      resume=vi.fn(()=>new Promise<void>(resolve=>{release=()=>{this.state='running';resolve();};}));
    });
    const ended=vi.fn(),preview=audio.startDefaultAudioPreview('finish',ended),ctx=contexts.at(-1)!;
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    preview.stop();release();await preview.ready;
    expect(ctx.oscillators).toHaveLength(0);expect(ctx.sources).toHaveLength(0);
    expect(ctx.close).toHaveBeenCalledTimes(1);expect(ended).toHaveBeenCalledTimes(1);
  });

  it('finishes the bounded rain sample, including thunder, and releases its own audio context',async()=>{
    vi.useFakeTimers();const ended=vi.fn(),preview=audio.startDefaultAudioPreview('rain',ended);
    await preview.ready;const ctx=contexts.at(-1)!;
    expect(ctx.sources).toHaveLength(1);expect(ctx.sources[0].loop).toBe(true);
    await vi.advanceTimersByTimeAsync(3000);expect(ctx.sources).toHaveLength(2);
    expect(ctx.sources[1].playbackRate.value).toBe(.48);
    await vi.advanceTimersByTimeAsync(5000);
    expect(ended).toHaveBeenCalledTimes(1);expect(ctx.close).toHaveBeenCalledTimes(1);
    expect(ctx.sources.every(source=>source.stop.mock.calls.length>0)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends short effects naturally and cancels background previews without restarting them',async()=>{
    vi.useFakeTimers();const ended=vi.fn(),preview=audio.startDefaultAudioPreview('finish',ended);
    await preview.ready;await vi.advanceTimersByTimeAsync(1100);
    expect(ended).toHaveBeenCalledTimes(1);expect(contexts[0].close).toHaveBeenCalledTimes(1);
    const background=audio.startDefaultAudioPreview('rain',vi.fn());await background.ready;
    const ctx=contexts.at(-1)!;let hidden=true;
    vi.spyOn(document,'hidden','get').mockImplementation(()=>hidden);
    document.dispatchEvent(new Event('visibilitychange'));
    hidden=false;document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(10000);
    expect(ctx.sources).toHaveLength(1);expect(ctx.close).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reports unavailable audio and failed unlocks while releasing resources',async()=>{
    vi.stubGlobal('AudioContext',undefined);
    const unsupported=audio.startDefaultAudioPreview('finish',vi.fn());
    await expect(unsupported.ready).rejects.toThrow('not supported');
    vi.stubGlobal('AudioContext',class extends FakeContext{
      state:AudioContextState='suspended';
      resume=vi.fn(async()=>{throw new Error('blocked');});
    });
    const ended=vi.fn(),blocked=audio.startDefaultAudioPreview('finish',ended);
    await expect(blocked.ready).rejects.toThrow('blocked');
    expect(contexts.at(-1)!.close).toHaveBeenCalledTimes(1);
    expect(contexts.at(-1)!.oscillators).toHaveLength(0);expect(ended).toHaveBeenCalledTimes(1);
  });
});
