'use client';
import {useEffect,useRef,useState} from 'react';
import {playGameCue} from '@/hooks/use-game-audio';
import {ChevronLeft} from 'lucide-react';

export default function LettersOpening({name, finish}: {name: string; finish: () => void}) {
  const [leaving, setLeaving] = useState(false);
  const complete = useRef(finish),sounded=useRef(false);
  complete.current = finish;
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      complete.current();
      return;
    }
    if(!sounded.current){playGameCue('introLetters');sounded.current=true;}
    const exitTimer = setTimeout(() => setLeaving(true), 1600);
    return () => clearTimeout(exitTimer);
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => complete.current(), 360);
    return () => clearTimeout(timer);
  }, [leaving]);
  useEffect(() => {
    const esc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLeaving(true);
      if (event.key === 'Tab') event.preventDefault();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  return <div className={`letters-opening ${leaving ? 'closing' : ''}`} role="dialog" aria-modal="true" aria-label={`مقدمة ${name}`}>
    <div className="letters-opening-grid" aria-hidden="true">{['ح','ر','و','ف','أ','ل','و','ف','س'].map((l,i) => <i key={i}>{l}</i>)}</div>
    <div className="letters-opening-title"><span>حروف وألوف</span><h2>{name}</h2><p>الجولة تبدأ الآن</p></div>
    <button type="button" autoFocus onClick={() => setLeaving(true)}>تخطّي المقدمة <ChevronLeft size={16}/></button>
  </div>;
}
