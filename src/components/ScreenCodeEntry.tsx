'use client';
import {useRef,type KeyboardEvent} from 'react';
import {Delete} from 'lucide-react';
import {normalizeRoomCode} from '@/lib/room-types';

/** Big, physical left-to-right keypad for touch, keyboard and directional TV remotes. */
export default function ScreenCodeEntry({label,value,onChange,length=6,disabled=false}:{label:string;value:string;onChange:(value:string)=>void;length?:number;disabled?:boolean}){
  const keypad=useRef<HTMLDivElement>(null);
  const keys=['1','2','3','4','5','6','7','8','9','delete','0','clear'];
  function set(next:string){onChange(normalizeRoomCode(next).replace(/\D/g,'').slice(0,length));}
  function keydown(event:KeyboardEvent<HTMLDivElement>){
    if(disabled)return;
    const buttons=Array.from(keypad.current?.querySelectorAll<HTMLButtonElement>('button')??[]);
    const index=buttons.indexOf(event.target as HTMLButtonElement);
    const direction={ArrowRight:1,ArrowLeft:-1,ArrowDown:3,ArrowUp:-3}[event.key];
    if(direction!==undefined&&index>=0){
      event.preventDefault();
      if(event.key==='ArrowDown'&&index>=9)keypad.current?.closest('form')?.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled),button:not([type]):not(:disabled)')?.focus();
      else if(event.key==='ArrowUp'&&index<3)keypad.current?.parentElement?.querySelector('input')?.focus();
      else buttons[Math.max(0,Math.min(buttons.length-1,index+direction))]?.focus();
    }
    else if(index>=0&&/^\d$/.test(event.key)){event.preventDefault();set(value+event.key);}
    else if(index>=0&&event.key==='Backspace'){event.preventDefault();set(value.slice(0,-1));}
  }
  return <div className="screen-code-entry">
    <label>{label}<input dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={length} value={value} disabled={disabled} onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();keypad.current?.querySelector('button')?.focus();}}} placeholder={length===8?'0000 0000':'000 000'} required/></label>
    <div ref={keypad} className="screen-keypad" dir="ltr" role="group" aria-label={'لوحة أرقام '+label} onKeyDown={keydown}>{keys.map(key=><button key={key} type="button" disabled={disabled} aria-label={key==='delete'?'حذف آخر رقم':key==='clear'?'مسح الرمز':key} onClick={()=>set(key==='delete'?value.slice(0,-1):key==='clear'?'':value+key)}>{key==='delete'?<Delete size={22}/>:key==='clear'?'مسح':key}</button>)}</div>
  </div>;
}
