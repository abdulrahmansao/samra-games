'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Check,CloudRain,Copy,Download,Loader2,Mic,Music2,RotateCcw,Search,Upload,Volume2} from 'lucide-react';
import type {SiteSettings} from '@/lib/types';
import {arabicNumber} from '@/lib/types';
import {AUDIO_SCOPES,AUDIO_SLOTS,MAX_AUDIO_BYTES,audioRecordingSheet,type AudioClipConfig,type AudioKind,type AudioScope,type AudioSlot} from '@/lib/audio-catalog';
import AudioSlotPreview from './AudioSlotPreview';
import './audio-admin.css';

type Props={settings:SiteSettings;change:<K extends keyof SiteSettings>(key:K,value:SiteSettings[K])=>void;onBusyChange?:(busy:boolean)=>void;};
export default function AudioAdmin({settings,change,onBusyChange}:Props){
  const [scope,setScope]=useState<AudioScope>('jarimah'),[kind,setKind]=useState<AudioKind|'all'>('all'),[search,setSearch]=useState(''),[expanded,setExpanded]=useState('jarimah.narration.seer');
  const [uploading,setUploading]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const latest=useRef(settings),controller=useRef<AbortController|null>(null);
  latest.current=settings;
  const library=settings.audioLibrary??{};
  const rows=useMemo(()=>AUDIO_SLOTS.filter(slot=>slot.scope===scope&&(kind==='all'||slot.kind===kind)&&(!search||(slot.label+' '+slot.script+' '+(library[slot.key]?.script??'')).includes(search))),[scope,kind,search,library]);
  const uploaded=Object.values(library).filter(clip=>clip?.assetId).length;
  useEffect(()=>{onBusyChange?.(!!uploading);},[uploading,onBusyChange]);
  useEffect(()=>()=>{controller.current?.abort();onBusyChange?.(false);},[onBusyChange]);
  function update(slot:AudioSlot,patch:Partial<AudioClipConfig>){
    const current=latest.current.audioLibrary??{};
    change('audioLibrary',{...current,[slot.key]:{enabled:true,volume:100,...current[slot.key],...patch}});
  }
  function restore(slot:AudioSlot){const current=latest.current.audioLibrary?.[slot.key];if(!current)return;const {assetId,fileName,...rest}=current;change('audioLibrary',{...latest.current.audioLibrary,[slot.key]:rest});setNotice('استُعيد الصوت الافتراضي مع الاحتفاظ بالنص ومستوى الصوت والتفعيل. احفظ التعديلات لاعتماده.');}
  async function upload(slot:AudioSlot,file?:File){
    if(!file||controller.current)return;
    setError('');setNotice('');
    if(!/\.mp3$/i.test(file.name)||!file.size){setError('اختر ملف MP3 غير فارغ.');return;}
    if(file.size>MAX_AUDIO_BYTES){setError('حجم الملف يتجاوز ٢ ميجابايت. صدّره بصيغة MP3 بحجم أصغر.');return;}
    const request=new AbortController();controller.current=request;setUploading(slot.key);
    try{
      const response=await fetch('/api/audio',{method:'POST',headers:{'Content-Type':'audio/mpeg'},credentials:'same-origin',body:file,signal:request.signal});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'تعذّر رفع التسجيل.');
      if(request.signal.aborted)return;
      update(slot,{assetId:result.assetId,fileName:file.name.slice(0,180),enabled:true});
      setNotice('رُفع التسجيل. استمع إليه، ثم احفظ التعديلات لتفعيله في اللعبة.');
    }catch(e){if(!request.signal.aborted)setError(e instanceof Error?e.message:'انقطع الاتصال أثناء رفع التسجيل.');}
    finally{if(!request.signal.aborted)setUploading('');if(controller.current===request)controller.current=null;}
  }
  async function copy(text:string){try{await navigator.clipboard.writeText(text);setNotice('نُسخ نص التسجيل.');}catch{setNotice('يمكنك تحديد النص ونسخه من حقل النص.');}}
  function download(){
    const blob=new Blob(['\ufeff'+audioRecordingSheet(library)],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='samra-audio-recording-scripts.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="ad-audio" data-sound-controls>
    <div className="ad-section-title"><div><span className="ad-eyebrow">صوتك، وجوّ لعبتك</span><h2>الصوتيات</h2><p>سجّل كل موضع في ملف مستقل، ارفعه هنا، ثم احفظ التعديلات.</p></div><button type="button" className="ad-btn" onClick={download}><Download size={17}/>تنزيل نصوص التسجيل</button></div>
    <div className="ad-audio-intro"><span className="ad-audio-symbol"><Mic size={26}/></span><div><strong>تسجيلات سمرة جاهزة</strong><p>تسجيلات v3 المراجعة افتراضية، وتقدر تستبدلها بتسجيلاتك أو تعطّلها.</p></div><span className="ad-audio-count">{arabicNumber(uploaded)} تسجيل</span></div>
    <section className="ad-panel ad-audio-defaults" aria-label="تفضيلات الصوت العامة">
      <label><input type="checkbox" checked={settings.soundEnabled} onChange={e=>change('soundEnabled',e.target.checked)}/>السماح بأصوات الألعاب</label>
      <label><input type="checkbox" checked={settings.buttonSounds!==false} onChange={e=>change('buttonSounds',e.target.checked)}/>أصوات الأزرار</label>
      <label><input type="checkbox" checked={settings.stormSounds!==false} onChange={e=>change('stormSounds',e.target.checked)}/>خلفية المطر</label>
      <label className="ad-audio-default-volume">مستوى الصوت الافتراضي · {arabicNumber(settings.soundVolume??70)}٪<input type="range" min={0} max={100} value={settings.soundVolume??70} onChange={e=>change('soundVolume',Number(e.target.value))}/></label>
    </section>
    <div className="ad-audio-filters"><label>اللعبة<select value={scope} onChange={e=>{setScope(e.target.value as AudioScope);setExpanded('');}}>{Object.entries(AUDIO_SCOPES).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>نوع الصوت<select value={kind} onChange={e=>setKind(e.target.value as AudioKind|'all')}><option value="all">الكل</option><option value="narration">الإلقاء والأدوار</option><option value="effect">المؤثرات والفوز</option><option value="ambience">الخلفية</option></select></label><label className="ad-audio-search"><Search size={17}/><input aria-label="البحث في الصوتيات" placeholder="ابحث عن دور أو مناسبة…" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
    {scope!=='global'&&<p className="ad-help">تسجيل اللعبة يتقدّم على الصوت المشترك، ثم تسجيل سمرة الافتراضي. التعطيل يمنع تشغيله.</p>}
    {error&&<p role="alert" className="ad-inline-error">{error}</p>}{notice&&<p role="status" className="ad-audio-notice"><Check size={16}/>{notice}</p>}
    <div className="ad-audio-list">{rows.map(slot=>{
      const clip=library[slot.key],isOpen=expanded===slot.key,hasAsset=!!clip?.assetId,script=clip?.script??slot.script;
      const Icon=slot.kind==='narration'?Mic:slot.kind==='ambience'?CloudRain:Music2;
      return <section className={'ad-audio-row'+(isOpen?' is-open':'')} key={slot.key}>
        <button type="button" className="ad-audio-row-head" aria-expanded={isOpen} onClick={()=>setExpanded(isOpen?'':slot.key)}><span className="ad-audio-row-icon"><Icon size={19}/></span><span><strong>{slot.label}</strong><small>{slot.description}</small></span><span className={'ad-audio-state'+(hasAsset?' has-file':'')}>{clip?.enabled===false?'معطّل':hasAsset?'تسجيل مرفوع':slot.kind==='narration'?'بانتظار التسجيل':'الصوت الافتراضي'}</span></button>
        {isOpen&&<div className="ad-audio-editor"><div className="ad-audio-script"><label>نص التسجيل<textarea aria-label={'نص '+slot.label} rows={3} maxLength={1000} value={script} onChange={e=>update(slot,{script:e.target.value})}/></label><div><small>اسم الملف المقترح: <bdi>{slot.key}.mp3</bdi></small><button type="button" className="ad-text-btn" onClick={()=>void copy(script)}><Copy size={15}/>نسخ النص</button></div></div>
          <div className="ad-audio-upload"><label className="ad-btn"><Upload size={17}/>{uploading===slot.key?'جارٍ الرفع…':hasAsset?'استبدال MP3':'رفع MP3'}<input type="file" accept=".mp3,audio/mpeg" aria-label={'رفع تسجيل '+slot.label} disabled={!!uploading} onChange={e=>{void upload(slot,e.target.files?.[0]);e.target.value='';}}/></label>{uploading===slot.key&&<Loader2 size={18} className="ad-spin"/>}<span>MP3 · حتى ٢ ميجابايت و٩٠ ثانية لكل ملف</span></div>
          <AudioSlotPreview slot={slot} clip={clip} shared={library['global.'+slot.key.split('.').at(-1)]}/>
          <div className="ad-audio-options"><label><input type="checkbox" checked={clip?.enabled!==false} onChange={e=>update(slot,{enabled:e.target.checked})}/>تفعيل هذا الموضع</label><label><Volume2 size={16}/>مستوى التسجيل · {arabicNumber(clip?.volume??100)}٪<input type="range" min={0} max={100} value={clip?.volume??100} aria-label={'مستوى '+slot.label} onChange={e=>update(slot,{volume:Number(e.target.value)})}/></label><button type="button" className="ad-btn" onClick={()=>restore(slot)} disabled={!hasAsset||!!uploading}><RotateCcw size={15}/>استعادة الصوت الافتراضي</button></div>
          <small className="ad-help">تعديل النص لا يغيّر الملف الصوتي. ارفع تسجيلًا جديدًا بعد تعديل النص، ثم احفظ التعديلات.</small>
        </div>}
      </section>;
    })}</div>{!rows.length&&<div className="ad-empty"><Search size={25}/><p>لا توجد صوتيات بهذا الاختيار. غيّر النوع أو البحث.</p></div>}
  </div>;
}
