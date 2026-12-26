'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {ImagePlus,Link2,LoaderCircle,RotateCcw,Trash2} from 'lucide-react';
import {isContentImageUrl} from '@/lib/site-content';
import './admin-image-field.css';

export type AdminImageFieldProps={
  label:string;value:string;onChange:(value:string)=>void;alt?:string;
  onAltChange?:(value:string)=>void;defaultValue?:string;help?:string;
};
const MAX_FILE_BYTES=8*1024*1024;
const MAX_OUTPUT_BYTES=100*1024;

async function readRaster(file:File):Promise<string>{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('اختر صورة PNG أو JPG أو WebP.');
  if(file.size>MAX_FILE_BYTES)throw new Error('حجم الملف أكبر من ٨ ميجابايت. اختر صورة أصغر.');
  const head=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const png=head.length>=8&&[137,80,78,71,13,10,26,10].every((byte,index)=>head[index]===byte);
  const jpeg=head[0]===255&&head[1]===216&&head[2]===255;
  const webp=head.length>=12&&String.fromCharCode(...head.slice(0,4))==='RIFF'&&String.fromCharCode(...head.slice(8,12))==='WEBP';
  if(!(file.type==='image/png'?png:file.type==='image/jpeg'?jpeg:webp))throw new Error('محتوى الملف لا يطابق صيغة الصورة.');
  let source:ImageBitmap|HTMLImageElement;
  let release:()=>void=()=>{};
  if(typeof createImageBitmap==='function'){
    const bitmap=await createImageBitmap(file);source=bitmap;release=()=>bitmap.close();
  }else{
    const url=URL.createObjectURL(file);release=()=>URL.revokeObjectURL(url);
    const image=new Image();
    try{await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('تعذّر قراءة الصورة.'));image.src=url;});source=image;}
    catch(error){release();throw error;}
  }
  try{
    const width=source instanceof HTMLImageElement?source.naturalWidth:source.width;
    const height=source instanceof HTMLImageElement?source.naturalHeight:source.height;
    if(!width||!height||width*height>64_000_000)throw new Error('أبعاد الصورة كبيرة جدًا. استخدم نسخة أصغر.');
    let scale=Math.min(1,1400/Math.max(width,height));
    const canvas=document.createElement('canvas');
    for(let size=0;size<6;size++){
      canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
      const context=canvas.getContext('2d');if(!context)throw new Error('المتصفح لا يدعم تجهيز الصورة.');
      context.drawImage(source,0,0,canvas.width,canvas.height);
      for(const quality of [.86,.72,.56]){
        const data=canvas.toDataURL('image/webp',quality);
        const bytes=Math.floor((data.length-data.indexOf(',')-1)*3/4);
        if(bytes<=MAX_OUTPUT_BYTES&&/^data:image\/(webp|png|jpeg);base64,/.test(data))return data;
      }
      scale*=.74;
    }
    throw new Error('تعذّر تصغير الصورة للحجم المناسب. جرّب صورة أبسط.');
  }finally{release();}
}

export default function AdminImageField({label,value,onChange,alt='',onAltChange,defaultValue='',help}:AdminImageFieldProps){
  const id=useId(),fileRef=useRef<HTMLInputElement>(null),sequence=useRef(0);
  const [url,setUrl]=useState(value.startsWith('data:')?'':value),[error,setError]=useState(''),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  useEffect(()=>{setUrl(value.startsWith('data:')?'':value);setFailed(false);},[value]);
  useEffect(()=>()=>{sequence.current++;},[]);
  function replace(next:string){sequence.current++;setBusy(false);setError('');setFailed(false);onChange(next);}
  async function upload(file:File|undefined){
    if(!file)return;const current=++sequence.current;setBusy(true);setError('');
    try{const result=await readRaster(file);if(current===sequence.current){onChange(result);setFailed(false);}}
    catch(cause){if(current===sequence.current)setError(cause instanceof Error?cause.message:'تعذّر قراءة الصورة. جرّب ملفًا آخر.');}
    finally{if(current===sequence.current)setBusy(false);}
  }
  function applyUrl(){const next=url.trim();if(next&&!isContentImageUrl(next)){setError('استخدم رابط HTTPS أو مسار صورة محليًا.');return;}replace(next);}
  const safe=!!value&&isContentImageUrl(value);
  return <fieldset className="ad-image-field" aria-describedby={id+'-help'}>
    <legend>{label}</legend>
    <div className="ad-image-layout">
      <div className="ad-image-preview">{safe&&!failed?<img key={value} src={value} alt={alt||'معاينة '+label} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span><ImagePlus size={28}/><small>{failed?'تعذّر تحميل الصورة':'الصورة الافتراضية'}</small></span>}</div>
      <div className="ad-image-controls">
        <div className="ad-image-actions"><input ref={fileRef} className="ad-image-file" id={id+'-file'} type="file" accept="image/png,image/jpeg,image/webp" tabIndex={-1} onChange={event=>{void upload(event.target.files?.[0]);event.target.value='';}}/><button type="button" className="ad-btn" disabled={busy} onClick={()=>fileRef.current?.click()}>{busy?<LoaderCircle className="ad-image-spinner" size={16}/>:<ImagePlus size={16}/>}<span>{busy?'نجهّز الصورة…':'رفع صورة'}</span></button>{value&&<button type="button" className="ad-btn" onClick={()=>replace('')}><Trash2 size={15}/>إزالة</button>}{value!==defaultValue&&<button type="button" className="ad-btn" onClick={()=>replace(defaultValue)}><RotateCcw size={15}/>استعادة الافتراضي</button>}</div>
        <label htmlFor={id+'-url'}>أو رابط الصورة</label><div className="ad-image-url"><input id={id+'-url'} type="text" inputMode="url" dir="ltr" maxLength={2000} value={url} placeholder={value.startsWith('data:')?'الصورة المرفوعة محفوظة':'https://…/image.webp'} onChange={event=>setUrl(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();applyUrl();}}}/><button type="button" className="ad-btn" onClick={applyUrl} disabled={busy}><Link2 size={15}/>اعتماد الرابط</button></div>
        {onAltChange&&<label className="ad-image-alt" htmlFor={id+'-alt'}>وصف الصورة<input id={id+'-alt'} type="text" maxLength={160} value={alt} onChange={event=>onAltChange(event.target.value)} placeholder="وصف قصير لقارئ الشاشة"/></label>}
        <small id={id+'-help'} className="ad-help">{help||'PNG أو JPG أو WebP حتى ٨ ميجابايت. تُصغّر الصورة تلقائيًا لعرض سريع، ثم احفظ التعديلات.'}</small>
        {error&&<p className="ad-image-error" role="alert">{error}</p>}
      </div>
    </div>
  </fieldset>;
}
