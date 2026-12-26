import {useId,useState} from 'react';
import {Check,Copy,Link2,Share2} from 'lucide-react';
import type {GameConfig} from '@/lib/types';
import {gamePath,SITE_ORIGIN} from '@/lib/seo';

export default function GameShare({game}:{game:GameConfig}){
  const fieldId=useId();
  const url=SITE_ORIGIN+gamePath(game);
  const [message,setMessage]=useState(''),[copied,setCopied]=useState(false),[busy,setBusy]=useState(false);
  async function copy(){
    setCopied(false);setMessage('');
    try{await navigator.clipboard.writeText(url);setCopied(true);setMessage('تم نسخ رابط اللعبة. أرسله للي ودّك تلعب معهم.');}
    catch{setMessage('اضغط على الرابط لتحديده، ثم انسخه من جهازك.');}
  }
  async function share(){
    setBusy(true);setMessage('');setCopied(false);
    try{
      const payload={title:`${game.title} | ألعاب سمرة`,text:`وش رأيكم نلعب ${game.title}؟`,url};
      if(typeof navigator.share==='function'&&(!navigator.canShare||navigator.canShare(payload)))await navigator.share(payload);
      else await copy();
    }catch(error){if(!(error&&typeof error==='object'&&'name' in error&&error.name==='AbortError'))await copy();}
    finally{setBusy(false);}
  }
  return <section className="gl-share" aria-label="مشاركة اللعبة">
    <div className="gl-share-heading"><span className="gl-share-symbol"><Share2 size={22}/></span><div><h2>اللمّة تبدأ برسالة.</h2><p>أرسل اللعبة لأصحابك… واتفقوا على التحدّي.</p></div></div>
    <div className="gl-share-tools"><label className="gl-share-url" htmlFor={fieldId}><Link2 size={17} aria-hidden="true"/><span className="sr-only">رابط مشاركة {game.title}</span><input id={fieldId} type="text" dir="ltr" value={url} readOnly onFocus={e=>e.currentTarget.select()} onClick={e=>e.currentTarget.select()}/></label><button type="button" className="gl-copy" onClick={()=>void copy()} disabled={busy} aria-label="نسخ رابط اللعبة">{copied?<Check size={17}/>:<Copy size={17}/>}<span>{copied?'تم النسخ':'نسخ الرابط'}</span></button><button type="button" className="button primary gl-share-button" onClick={()=>void share()} disabled={busy}><Share2 size={17}/>{busy?'لحظة…':'مشاركة اللعبة'}</button></div>
    <p className="gl-share-status" role="status" aria-live="polite">{message}</p>
  </section>;
}
