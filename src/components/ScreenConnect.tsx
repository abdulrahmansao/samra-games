'use client';
import {useEffect,useRef,useState} from 'react';
import {Cast,Check,Copy,ExternalLink,Monitor,RefreshCw,ShieldCheck,Unplug,X} from 'lucide-react';
import {ApiFailure,postJson} from '@/lib/client-api';
import {screenPairingUrl,sessionUrl} from '@/lib/session-links';
import {createScreenPresentation,screenPresentationError,type ScreenPresentationConnection,type ScreenPresentationRequest} from '@/lib/screen-presentation';
import type {ScreenPairing} from '@/lib/screen-types';
import InviteQr from './InviteQr';
import './screen.css';

// Keep an unconsumed code when this dialog is reopened. It grants public-screen access only.
const pendingCodes=new Map<string,ScreenPairing>();

export default function ScreenConnect({code,onClose}:{code:string;onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null),request=useRef<ScreenPresentationRequest|null>(null),connection=useRef<ScreenPresentationConnection|null>(null);
  const currentCode=useRef(code);currentCode.current=code;
  const mounted=useRef(false),operation=useRef(false),initialization=useRef<{code:string;promise:Promise<{active:boolean;pairing:ScreenPairing|null}>}|null>(null);
  const [pairing,setPairing]=useState<ScreenPairing|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[active,setActive]=useState(false);
  const [url,setUrl]=useState(''),[native,setNative]=useState(false),[available,setAvailable]=useState<boolean|null>(null),[choosing,setChoosing]=useState(false),[now,setNow]=useState(Date.now);
  const handoff=pairing&&url?screenPairingUrl(code,pairing.pairCode,new URL(url).origin):'';
  const expired=!!pairing&&pairing.pairExpiresAt<=now;

  useEffect(()=>{
    mounted.current=true;let alive=true;
    setUrl(sessionUrl(code,location.origin,'screen'));setPairing(null);setActive(false);setBusy(true);setError('');setNotice('');
    if(!dialog.current?.open)dialog.current?.showModal();
    // The same task survives React's effect replay; opening the dialog never rotates an active screen.
    if(initialization.current?.code!==code){
      const promise=postJson<{active:boolean}>('/api/screen',{op:'status',code}).then(async status=>{
        if(status.active){pendingCodes.delete(code);return {active:true,pairing:null};}
        const cached=pendingCodes.get(code);
        if(cached&&cached.pairExpiresAt>Date.now())return {active:false,pairing:cached};
        let next:ScreenPairing;
        try{next=await postJson<ScreenPairing>('/api/screen',{op:'issue',code,replace:false});}
        catch(error){if(error instanceof ApiFailure&&error.status===409){const status=await postJson<{active:boolean}>('/api/screen',{op:'status',code});if(status.active){pendingCodes.delete(code);return {active:true,pairing:null};}}throw error;}
        if(pendingCodes.size>20)pendingCodes.clear();pendingCodes.set(code,next);
        return {active:false,pairing:next};
      });
      initialization.current={code,promise};
    }
    void initialization.current.promise.then(result=>{if(alive){setActive(result.active);setPairing(result.pairing);}}).catch(e=>{if(alive)setError(e instanceof Error?e.message:'تعذّر تجهيز الشاشة.');}).finally(()=>{if(alive)setBusy(false);});
    return()=>{alive=false;mounted.current=false;};
  },[code]);

  useEffect(()=>{
    let alive=true,availability:{removeEventListener:(type:string,listener:EventListener)=>void}|undefined;
    setAvailable(null);request.current=handoff&&!expired?createScreenPresentation(handoff):null;setNative(!!request.current);
    const change:EventListener=event=>{if(alive)setAvailable((event.target as unknown as {value:boolean}).value);};
    if(request.current?.getAvailability)void request.current.getAvailability().then(value=>{if(!alive)return;availability=value;setAvailable(value.value);value.addEventListener('change',change);}).catch(()=>{/* Availability monitoring is optional; the picker may still work. */});
    return()=>{alive=false;availability?.removeEventListener('change',change);};
  },[handoff,expired]);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  useEffect(()=>{
    let alive=true;
    if(!pairing&&!active)return;
    const timer=setInterval(()=>{if(document.hidden||operation.current)return;void postJson<{active:boolean}>('/api/screen',{op:'status',code}).then(status=>{if(!alive)return;setActive(status.active);if(status.active){pendingCodes.delete(code);setPairing(null);setChoosing(false);setNotice('');}}).catch(()=>{});},15000);
    return()=>{alive=false;clearInterval(timer);};
  },[code,pairing,active]);

  async function change(op:'issue'|'revoke'){
    if(busy||operation.current)return;operation.current=true;setBusy(true);setError('');setNotice('');
    try{
      const result=await postJson<ScreenPairing>('/api/screen',{op,code,...(op==='issue'?{replace:active}:{})});
      if(!mounted.current||currentCode.current!==code)return;
      if(op==='revoke'){try{connection.current?.terminate();}catch{}connection.current=null;pendingCodes.delete(code);setNotice('فُصلت شاشة العرض.');}
      else pendingCodes.set(code,result);
      setPairing(op==='issue'?result:null);setActive(false);setChoosing(false);
    }catch(e){
      if(mounted.current&&currentCode.current===code){
        setError(e instanceof Error?e.message:'تعذّر ربط الشاشة.');
        if(e instanceof ApiFailure&&e.status===409)try{const status=await postJson<{active:boolean}>('/api/screen',{op:'status',code});if(mounted.current&&currentCode.current===code&&status.active){setActive(true);setPairing(null);pendingCodes.delete(code);}}catch{}
      }
    }finally{operation.current=false;if(mounted.current&&currentCode.current===code)setBusy(false);}
  }
  function cast(){
    if(!request.current||busy||expired||choosing)return;
    setError('');setNotice('');setChoosing(true);
    // start() must run directly in the tap handler, after the pairing code was prepared.
    void request.current.start().then(value=>{
      if(currentCode.current!==code)return;
      connection.current=value;
      if(!mounted.current)return;
      setChoosing(false);setNotice('فُتحت شاشة العرض. ننتظر اكتمال الربط…');
      void postJson<{active:boolean}>('/api/screen',{op:'status',code}).then(status=>{if(mounted.current&&currentCode.current===code&&status.active){setActive(true);setPairing(null);pendingCodes.delete(code);setNotice('');}}).catch(()=>{});
    }).catch(e=>{if(mounted.current&&currentCode.current===code){setChoosing(false);setNotice(screenPresentationError(e));}});
  }
  async function copy(){try{await navigator.clipboard.writeText(url);setNotice('نُسخ رابط شاشة العرض.');}catch{setNotice('انسخ الرابط الظاهر أدناه.');}}
  return <dialog className="screen-connect" ref={dialog} onCancel={onClose} aria-labelledby="screen-connect-title">
    <button className="screen-close" type="button" onClick={onClose} aria-label="إغلاق ربط الشاشة"><X size={21}/></button>
    <span className="screen-kicker"><Cast size={18}/> اللمّة على الشاشة الكبيرة</span><h2 id="screen-connect-title">كبّروا جوّ اللعب</h2>
    <p className="screen-safe"><ShieldCheck size={17}/> العرض للجميع، والتحكم والأسرار معك.</p>
    {active?<div className="screen-connected"><Check size={30}/><strong>شاشة مرتبطة بهذه الجلسة</strong><div className="screen-pair-actions"><button type="button" className="button" disabled={busy} onClick={()=>void change('revoke')}><Unplug size={16}/>فصل الشاشة</button><button type="button" className="button" disabled={busy} onClick={()=>void change('issue')}><RefreshCw size={16}/>فصل وربط شاشة أخرى</button></div></div>:<>
      {native&&<button type="button" className="button primary screen-cast-now" disabled={busy||expired||choosing} onClick={cast}><Cast size={21}/>{choosing?'اختر الشاشة من المتصفح…':'اختيار شاشة'}</button>}
      {native&&available===false&&<p className="screen-brief">لم يرصد المتصفح شاشة متوافقة حاليًا. استخدم الربط أدناه.</p>}
      {busy?<p role="status">نجهّز الربط…</p>:pairing&&!expired?<div className="screen-quick-pair">
        <div className="screen-pair-qr"><InviteQr url={handoff} label="رمز QR لربط جهاز العرض مرة واحدة"/></div>
        <div><span className="screen-kicker"><Monitor size={17}/> أو افتح الرابط على جهاز العرض</span><strong className="screen-short-url" dir="ltr">{url.replace(/^https?:\/\//,'')}</strong><small>أدخل رمز الربط، أو امسح QR بجهاز العرض.</small><b className="screen-pair-digits" dir="ltr">{pairing.pairCode.slice(0,4)} {pairing.pairCode.slice(4)}</b><small>صالح ١٠ دقائق · استخدام واحد</small></div>
      </div>:<button type="button" className="button primary" onClick={()=>void change('issue')}><RefreshCw size={17}/>{expired?'تجديد رمز الربط':'تجهيز رمز الربط'}</button>}
    </>}
    <div className="screen-secondary-actions">{url&&<a className="button screen-open" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/>فتح العرض العام</a>}<button type="button" className="button" disabled={!url} onClick={copy}><Copy size={17}/>نسخ الرابط</button></div>
    <details><summary>لم تظهر شاشتك؟</summary><p>على شبكة Wi-Fi نفسها: من Chrome ابث تبويب العرض العام، أو من جهاز عرض مستقل استخدم انعكاس AirPlay. يعتمد الاتصال المباشر على دعم الجهاز والمتصفح.</p><small>اعكس صفحة العرض العام فقط؛ شاشة التحكم قد تحتوي أسرار اللاعبين.</small></details>
    {error&&<p className="inline-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </dialog>;
}
