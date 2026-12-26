'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Pause,Play} from 'lucide-react';
import './home-motion.css';
import {Button} from '@/components/ui/button';

/** Progressive enhancement: content is visible without JS, observers or motion. */
export default function HomeMotion({children,refreshKey}:{children:ReactNode;refreshKey:string}){
  const root=useRef<HTMLElement>(null);
  const [enabled,setEnabled]=useState(true),[ready,setReady]=useState(false),[reduced,setReduced]=useState(false),[background,setBackground]=useState(false);
  useEffect(()=>{try{setEnabled(localStorage.getItem('samar-home-motion')!=='off');}catch{/* Motion preferences are optional. */}setReady(true);},[]);
  useEffect(()=>{
    const element=root.current;
    if(!element||!ready)return;
    const preference=typeof window.matchMedia==='function'?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
    const cards=[...element.querySelectorAll<HTMLElement>('[data-reveal]')];
    const illustrations=[...element.querySelectorAll<HTMLElement>('.hero-visual,.card-art-wrap,.sf-screen-preview,[data-ambient]')];
    let observer:IntersectionObserver|undefined;
    const show=(card:HTMLElement)=>{card.dataset.reveal='visible';observer?.unobserve(card);};
    const reset=()=>{
      observer?.disconnect();
      setReduced(!!preference?.matches);
      // Read geometry together before dataset writes; avoid repeated layout flushes.
      const alreadyVisible=new Set(cards.filter(card=>card.dataset.reveal==='visible'||card.getBoundingClientRect().top<window.innerHeight||card.contains(document.activeElement)));
      illustrations.forEach(art=>{art.dataset.ambient='idle';});
      if(!enabled||preference?.matches||typeof IntersectionObserver==='undefined'){cards.forEach(show);return;}
      observer=new IntersectionObserver(entries=>{for(const entry of entries){
        const target=entry.target as HTMLElement;
        if(target.hasAttribute('data-ambient'))target.dataset.ambient=entry.isIntersecting?'visible':'idle';
        if(entry.isIntersecting&&target.hasAttribute('data-reveal'))show(target);
      }},{threshold:0,rootMargin:'0px 0px -24px 0px'});
      for(const card of cards){
        if(card.dataset.reveal==='visible')continue;
        // Do not hide content already onscreen or focused when hydrating/filtering.
        if(alreadyVisible.has(card))show(card);
        else{card.dataset.reveal='pending';observer.observe(card);}
      }
      illustrations.forEach(art=>observer?.observe(art));
    };
    const visibility=()=>setBackground(document.visibilityState==='hidden');
    const focus=(event:FocusEvent)=>{if(event.target instanceof Element){const card=event.target.closest<HTMLElement>('[data-reveal]');if(card)show(card);}};
    reset();visibility();element.addEventListener('focusin',focus);preference?.addEventListener?.('change',reset);document.addEventListener('visibilitychange',visibility);
    return()=>{observer?.disconnect();cards.forEach(card=>{if(card.dataset.reveal==='pending')card.dataset.reveal='';});element.removeEventListener('focusin',focus);preference?.removeEventListener?.('change',reset);document.removeEventListener('visibilitychange',visibility);};
  },[refreshKey,enabled,ready]);
  function toggle(){const next=!enabled;setEnabled(next);try{localStorage.setItem('samar-home-motion',next?'on':'off');}catch{/* Preference still applies in this view. */}}
  return <main ref={root} className="home-main samra-motion home-experience" data-motion={ready&&enabled&&!reduced&&!background?'on':'off'}><div className="home-motion-tools"><Button variant="ghost" type="button" onClick={toggle} disabled={reduced} aria-pressed={enabled&&!reduced} title={reduced?'تقليل الحركة مفعّل من جهازك':enabled?'إيقاف الحركات التلقائية':'تشغيل الحركات التلقائية'} aria-label={reduced?'تقليل الحركة مفعّل من جهازك':enabled?'إيقاف الحركات التلقائية':'تشغيل الحركات التلقائية'}>{enabled&&!reduced?<Pause size={16}/>:<Play size={16}/>}<span>{reduced?'الحركة مخفّفة':enabled?'إيقاف الحركات':'تشغيل الحركات'}</span></Button></div>{children}</main>;
}
