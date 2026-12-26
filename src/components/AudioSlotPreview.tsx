'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Music2,Play,Square,VolumeX} from 'lucide-react';
import {audioAssetUrl,type AudioClipConfig,type AudioSlot} from '@/lib/audio-catalog';
import {startDefaultAudioPreview,type GameCue} from '@/lib/game-audio';
import {packagedSlot} from '@/lib/packaged-audio';

type Props={slot:AudioSlot;clip?:AudioClipConfig;shared?:AudioClipConfig};
export default function AudioSlotPreview({slot,clip,shared}:Props){
  const [playing,setPlaying]=useState(false),[error,setError]=useState('');
  const original=useRef<HTMLAudioElement|null>(null),custom=useRef<HTMLAudioElement|null>(null);
  const synth=useRef<ReturnType<typeof startDefaultAudioPreview>|null>(null),generation=useRef(0);
  const attachOriginal=useCallback((node:HTMLAudioElement|null)=>{if(original.current!==node)original.current?.pause();original.current=node;},[]);
  const attachCustom=useCallback((node:HTMLAudioElement|null)=>{if(custom.current!==node)custom.current?.pause();custom.current=node;},[]);
  const stop=useCallback(()=>{
    generation.current++;synth.current?.stop();synth.current=null;
    original.current?.pause();custom.current?.pause();setPlaying(false);
  },[]);
  const inherited=slot.scope!=='global'&&!slot.key.includes('.narration.')?shared:undefined;
  const packaged=packagedSlot(slot.key)??(!slot.key.includes('.narration.')?packagedSlot('global.'+slot.key.split('.').at(-1)):undefined);
  const volume=(clip?.volume??inherited?.volume??100)/100;
  useEffect(()=>{
    setError('');
    return stop;
  },[slot.key,clip?.assetId,inherited?.assetId,stop]);
  useEffect(()=>{
    const hide=()=>{if(document.hidden)stop();};
    document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',stop);
    return()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',stop);};
  },[stop]);
  function playDefault(){
    if(playing){stop();return;}
    stop();setError('');
    const current=generation.current;
    try{
      const handle=startDefaultAudioPreview(slot.key.split('.').at(-1) as GameCue|'rain',()=>{if(current===generation.current){synth.current=null;setPlaying(false);}});
      synth.current=handle;setPlaying(true);
      void handle.ready.catch(()=>{if(current===generation.current){setPlaying(false);setError('تعذّر تشغيل المعاينة. جرّب مرة أخرى من متصفح يدعم الصوت.');}});
    }catch{setPlaying(false);setError('تعذّر تشغيل المعاينة في هذا المتصفح.');}
  }
  function playFile(element:HTMLAudioElement){
    generation.current++;synth.current?.stop();synth.current=null;setPlaying(false);setError('');
    if(original.current!==element)original.current?.pause();
    if(custom.current!==element)custom.current?.pause();
    element.volume=volume;
  }
  return <div className="ad-audio-previews">
    <section className="ad-audio-preview" aria-label={'الصوت الافتراضي لـ '+slot.label}>
      <strong><Music2 size={16}/>الصوت الافتراضي</strong>
      {inherited?.assetId?<>
        <span className="ad-audio-preview-name">الصوت المشترك · <bdi>{inherited.fileName||'global.'+slot.key.split('.').at(-1)+'.mp3'}</bdi></span>
        <audio key={inherited.assetId} ref={attachOriginal} aria-label={'معاينة الصوت الافتراضي لـ '+slot.label} controls preload="none" src={audioAssetUrl(inherited.assetId)} onPlay={e=>playFile(e.currentTarget)} onError={()=>setError('تعذّر تحميل التسجيل المشترك. حاول مرة أخرى.')}/>
      </>:packaged?<>
        <span className="ad-audio-preview-name">تسجيل سمرة · v3</span>
        <audio ref={attachOriginal} aria-label={'معاينة الصوت الافتراضي لـ '+slot.label} controls preload="none" src={packaged.url} onPlay={e=>playFile(e.currentTarget)}/>
      </>:slot.kind==='narration'?<p className="ad-audio-silent"><VolumeX size={18}/>لا يوجد تسجيل افتراضي لهذا الموضع.</p>:<>
        <span className="ad-audio-preview-name">{slot.label} · صوت سمرة الأصلي</span>
        <button type="button" className="ad-btn ad-audio-listen" aria-label={(playing?'إيقاف':'سماع')+' الصوت الافتراضي لـ '+slot.label} onClick={playDefault}>{playing?<Square size={16}/>:<Play size={16}/>} {playing?'إيقاف المعاينة':'اسمع الافتراضي'}</button>
        {slot.kind==='ambience'&&<small className="ad-help">معاينة قصيرة · ٨ ثوانٍ</small>}
      </>}
      {inherited?.enabled===false&&<small className="ad-help">الصوت المشترك معطّل في إعدادات اللعب.</small>}
    </section>
    <section className={'ad-audio-preview'+(clip?.assetId?' has-file':'')} aria-label={'الصوت المرفوع لـ '+slot.label}>
      <strong><Music2 size={16}/>الصوت المرفوع</strong>
      {clip?.assetId?<>
        <bdi className="ad-audio-preview-name">{clip.fileName||slot.key+'.mp3'}</bdi>
        <audio key={clip.assetId} ref={attachCustom} aria-label={'معاينة '+slot.label} controls preload="none" src={audioAssetUrl(clip.assetId)} onPlay={e=>playFile(e.currentTarget)} onError={()=>setError('تعذّر تحميل التسجيل المرفوع. حاول مرة أخرى.')}/>
      </>:<p className="ad-help">لم ترفع تسجيلًا مخصصًا لهذا الموضع بعد.</p>}
    </section>
    {error&&<p role="alert" className="ad-inline-error">{error}</p>}
  </div>;
}
