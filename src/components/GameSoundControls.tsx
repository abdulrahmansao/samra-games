'use client';
import {useEffect,useId,useRef,useState,useSyncExternalStore} from 'react';
import {CloudRain,Mic,SkipForward,Volume2,VolumeX,X} from 'lucide-react';
import {enableFromGesture,getSoundOptions,getNarrationBusy,getServerNarrationBusy,subscribeNarration,stopGameAnnouncement} from '@/lib/game-audio';
import {Button} from '@/components/ui/button';
import {getSoundPreferences,getServerSoundPreferences,subscribeSoundPreferences,updateSoundPreferences} from '@/lib/audio-preferences';
import './audio-scene.css';

type Props={enabled:boolean;allowed?:boolean;onToggle:()=>void;mystery?:boolean;className?:string};
export default function GameSoundControls({enabled,allowed=true,onToggle,mystery=false,className=''}:Props){
  const preferences=useSyncExternalStore(subscribeSoundPreferences,getSoundPreferences,getServerSoundPreferences);
  const speaking=useSyncExternalStore(subscribeNarration,getNarrationBusy,getServerNarrationBusy);
  const [open,setOpen]=useState(false),panelId=useId();
  const root=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);toggle.current?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',close);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',close);};
  },[open]);
  useEffect(()=>{if(!allowed)setOpen(false);},[allowed]);
  function toggleMaster(){enableFromGesture({...getSoundOptions(),enabled:!enabled&&allowed});onToggle();}
  const bothOff=!preferences.narration&&!preferences.rain;
  return <div className={'audio-scene game-audio-controls '+className} ref={root} data-sound-controls>
    <button ref={toggle} type="button" className="icon-button audio-toggle" disabled={!allowed} title={allowed?'إعدادات الصوت':'الصوت معطّل لهذه اللعبة'} aria-label={allowed?'إعدادات الصوت':'الصوت معطّل لهذه اللعبة'} aria-expanded={open} aria-controls={panelId} aria-haspopup="dialog" onClick={()=>setOpen(value=>!value)}>{enabled&&allowed&&preferences.volume>0?<Volume2 size={18}/>:<VolumeX size={18}/>}</button>
    {open&&<section id={panelId} className="audio-pop" role="dialog" aria-label="إعدادات صوت اللعبة">
      <div className="audio-head"><b>الصوت</b><button type="button" aria-label="إغلاق إعدادات الصوت" onClick={()=>{setOpen(false);toggle.current?.focus();}}><X size={16}/></button></div>
      <button type="button" className="audio-master" aria-pressed={!enabled} onClick={toggleMaster}>{enabled?<VolumeX size={17}/>:<Volume2 size={17}/>} {enabled?'كتم الصوت':'تشغيل الصوت'}</button>
      <div className="audio-channels">
        <label className="audio-option"><Mic size={16}/><span>الإلقاء</span><input type="checkbox" checked={preferences.narration} onChange={event=>updateSoundPreferences({narration:event.target.checked})}/></label>
        <label className="audio-volume">مستوى صوت الراوي <output>{preferences.narratorVolume.toLocaleString('ar-SA')}٪</output><input type="range" aria-label="مستوى صوت الراوي" min="0" max="100" step="1" value={preferences.narratorVolume} onChange={event=>updateSoundPreferences({narratorVolume:Number(event.target.value)})}/></label>
        <Button type="button" variant="outline" className="audio-both" disabled={!speaking} onClick={stopGameAnnouncement}><SkipForward size={16}/>تخطّ الإلقاء</Button>
        {mystery&&<>
        <label className="audio-option"><CloudRain size={16}/><span>المطر</span><input type="checkbox" checked={preferences.rain} onChange={event=>updateSoundPreferences({rain:event.target.checked})}/></label>
        <button type="button" className="audio-both" onClick={()=>updateSoundPreferences({narration:bothOff,rain:bothOff})}>{bothOff?'تشغيل الإلقاء والمطر':'إيقاف الإلقاء والمطر'}</button>
        </>}
      </div>
      <label className="audio-volume">مستوى الصوت <output>{preferences.volume.toLocaleString('ar-SA')}٪</output><input type="range" aria-label="مستوى الصوت" min="0" max="100" step="5" value={preferences.volume} onChange={event=>updateSoundPreferences({volume:Number(event.target.value)})}/></label>
      <label className="audio-option audio-taps"><span>أصوات الأزرار</span><input type="checkbox" checked={preferences.taps} onChange={event=>updateSoundPreferences({taps:event.target.checked})}/></label>
    </section>}
  </div>;
}
