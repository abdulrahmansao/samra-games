'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {Cast, ChevronDown, CirclePlay, Expand, Gamepad2, Minimize2, SlidersHorizontal} from 'lucide-react';
import './game-display.css';
import ScreenConnect from './ScreenConnect';
import GameSoundControls from './GameSoundControls';

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void | Promise<void>;
};
type FullscreenElement = HTMLElement & {webkitRequestFullscreen?: () => void | Promise<void>};
type Props = {
  active: boolean;
  scope: string;
  focused: boolean;
  onFocusChange: (focused: boolean) => void;
  sound: boolean;
  soundAllowed: boolean;
  onSoundChange: () => void;
  onGuide?: () => void;
  roomCode?: string;
  mystery?: boolean;
};

function fullscreenElement() {
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}
async function exitFullscreen() {
  if (!fullscreenElement()) return;
  const doc = document as FullscreenDocument;
  if (doc.exitFullscreen) await doc.exitFullscreen();
  else await doc.webkitExitFullscreen?.();
}

export default function GameDisplayControls({active, scope, focused, onFocusChange, sound, soundAllowed, onSoundChange, onGuide, roomCode, mystery=false}: Props) {
  const [notice, setNotice] = useState('');
  const [expanded,setExpanded]=useState(false);
  const [showScreen,setShowScreen]=useState(false);
  useEffect(()=>setShowScreen(false),[roomCode]);
  const savedView = useRef<{x: number; y: number; element: HTMLElement | null} | null>(null);
  const pending = useRef(false);
  const previousScope = useRef(scope);
  const ownsFullscreen = useRef(false);
  const wantsFullscreen = useRef(false);
  const mounted = useRef(true);

  const restoreView = useCallback((restoreScroll: boolean) => {
    const previous = savedView.current;
    savedView.current = null;
    if (restoreScroll && previous) requestAnimationFrame(() => {
      window.scrollTo({left: previous.x, top: previous.y, behavior: 'instant'});
      if (previous.element?.isConnected) previous.element.focus({preventScroll: true});
    });
  }, []);

  const leave = useCallback((restoreScroll = true) => {
    wantsFullscreen.current = false;
    onFocusChange(false);
    setExpanded(false);
    setNotice('');
    restoreView(restoreScroll);
    if (ownsFullscreen.current) void exitFullscreen().catch(() => {});
  }, [onFocusChange, restoreView]);

  async function togglePlayDisplay() {
    // A second tap may cancel a pending fullscreen request without touching the game.
    if (focused || wantsFullscreen.current) {leave(); return;}
    if (pending.current) return;
    if (!savedView.current) savedView.current = {
      x: window.scrollX,
      y: window.scrollY,
      element: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    };
    onFocusChange(true);
    setExpanded(false);
    window.scrollTo({top: 0, behavior: 'instant'});
    setNotice('');
    pending.current = true;
    wantsFullscreen.current = true;
    try {
      const root = document.documentElement as FullscreenElement;
      const request = root.requestFullscreen ?? root.webkitRequestFullscreen;
      if (!request) throw new Error('page-mode');
      ownsFullscreen.current = true;
      if(root.requestFullscreen)await root.requestFullscreen({navigationUI:'hide'});
      else await request.call(root);
      if (!wantsFullscreen.current || !mounted.current) await exitFullscreen();
      else if (!fullscreenElement()) throw new Error('page-mode');
    } catch {
      ownsFullscreen.current = false;
      if (mounted.current && wantsFullscreen.current) {
        setNotice('وضع العرض الكامل جاهز.');
      }
    } finally {pending.current = false;}
  }

  useEffect(() => {
    mounted.current = true;
    const changed = () => {
      const entered = !!fullscreenElement();
      if (entered && ownsFullscreen.current && !wantsFullscreen.current) void exitFullscreen().catch(() => {});
      if (!entered && ownsFullscreen.current) {
        ownsFullscreen.current = false;
        leave();
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[role="dialog"], dialog[open]')) return;
      if (savedView.current) leave();
    };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('webkitfullscreenchange', changed);
    document.addEventListener('keydown', escape);
    return () => {
      mounted.current = false;
      wantsFullscreen.current = false;
      document.removeEventListener('fullscreenchange', changed);
      document.removeEventListener('webkitfullscreenchange', changed);
      document.removeEventListener('keydown', escape);
      if (ownsFullscreen.current) void exitFullscreen().catch(() => {});
    };
  }, [leave]);

  useEffect(() => {
    if (!active || previousScope.current !== scope) leave(false);
    previousScope.current = scope;
  }, [active, scope, leave]);

  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),4500);return()=>clearTimeout(timer);},[notice]);

  if (!active) return null;
  return <div className={'game-display-toolbar' + (focused ? ' is-focused'+(expanded?' is-expanded':' is-collapsed') : '')} role="group" aria-label="أدوات اللعب">
    <span className="game-display-caption" aria-hidden="true"><Gamepad2 size={18}/><span>خذوا جوّكم</span><i/></span>
    {focused&&<div className="game-display-dock"><button type="button" aria-label={expanded?'إخفاء أدوات اللعب':'إظهار أدوات اللعب'} title={expanded?'إخفاء الأدوات':'أدوات اللعب'} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?<ChevronDown size={19}/>:<SlidersHorizontal size={19}/>}</button><button type="button" aria-label="الخروج من العرض الكامل" title="الخروج من العرض الكامل" onClick={()=>leave()}><Minimize2 size={19}/></button></div>}
    {(!focused||expanded)&&<div className="game-display-actions">
      {!focused&&<button type="button" className="game-play-control" aria-pressed={focused} onClick={() => void togglePlayDisplay()}>
        <span className="game-control-icon">{focused ? <Minimize2 size={18}/> : <Expand size={18}/>}</span>
        <span>عرض كامل</span>
      </button>}
      {roomCode&&<button type="button" className="game-screen-control" aria-label="العرض على الشاشة" title="العرض على الشاشة" aria-haspopup="dialog" onClick={()=>setShowScreen(true)}><Cast size={19}/><span>الشاشة</span></button>}
      {onGuide && <button type="button" className="game-guide-control" aria-haspopup="dialog" onClick={onGuide}>
        <span className="game-control-icon"><CirclePlay size={19}/></span><span>شرح سريع</span>
      </button>}
      <GameSoundControls className="game-sound-control" enabled={sound} allowed={soundAllowed} onToggle={onSoundChange} mystery={mystery}/>
    </div>}
    {showScreen&&roomCode&&<ScreenConnect code={roomCode} onClose={()=>setShowScreen(false)}/>}
    {notice && <span className="game-display-notice" role="status">{notice}</span>}
  </div>;
}
