'use client';
import {useEffect,useRef,useState,useId,type CSSProperties} from 'react';
import {Check,Paintbrush,Play,Undo2,X} from 'lucide-react';
import {arabicNumber} from '@/lib/types';
import LettersBoard,{readableText,type LettersBoardProps} from './LettersBoard';
import './letters-board-editor.css';

type Owner=0|1|null;
type Props=LettersBoardProps&{canEdit:boolean;busy?:boolean;onAdjust?:(index:number,team:Owner)=>void|Promise<void>};
export default function LettersBoardEditor({canEdit,busy=false,onAdjust,...board}:Props){
  const [selected,setSelected]=useState<number|null>(null);
  const wrapper=useRef<HTMLDivElement>(null),details=useRef<HTMLDivElement>(null);
  const titleId=useId(),enabled=canEdit&&!!onAdjust;
  const cell=enabled&&selected!==null?board.cells[selected]:null;
  const canOpen=!!cell&&cell.owner===null&&cell.available!==false&&!!board.onSelect;
  useEffect(()=>{if(!enabled)setSelected(null);},[enabled]);
  useEffect(()=>{
    if(selected===null)return;
    details.current?.focus();
    function outside(e:PointerEvent){if(!wrapper.current?.contains(e.target as Node))setSelected(null);}
    document.addEventListener('pointerdown',outside);
    return()=>document.removeEventListener('pointerdown',outside);
  },[selected]);
  function close(){const index=selected;setSelected(null);if(index!==null)wrapper.current?.querySelector<SVGGElement>('[data-cell-index="'+index+'"]')?.focus();}
  async function award(team:Owner){if(selected===null||busy)return;await onAdjust?.(selected,team);setSelected(null);}
  return <div className="letters-board-editor" ref={wrapper} onKeyDown={event=>{if(event.key==='Escape'&&selected!==null){event.stopPropagation();close();}}}>
    {enabled&&<div className="letters-board-tools"><span><Paintbrush size={15}/>اضغط أي خلية: سؤال أو لون فريقك</span><small>تعديل لون خلية متاح للمضيف دائمًا</small></div>}
    <LettersBoard {...board} active={cell?selected:board.active} editing={enabled}
      onSelect={enabled?(busy?undefined:setSelected):board.onSelect}/>
    {cell&&selected!==null&&<div className="letters-cell-actions" role="dialog" aria-labelledby={titleId} tabIndex={-1} ref={details}>
      <header><span className="letters-cell-action-letter">{cell.letter}</span><div><h3 id={titleId}>خلية «{cell.letter}»</h3><small>الصف {arabicNumber(Math.floor(selected/board.options.boardSize)+1)} · العمود {arabicNumber(selected%board.options.boardSize+1)} · {cell.owner===null?'متاحة':board.options.names[cell.owner]}</small></div><button type="button" className="letters-cell-close" onClick={close} aria-label="إغلاق خيارات الخلية"><X size={17}/></button></header>
      {canOpen&&<button type="button" className="letters-cell-open" disabled={busy} onClick={()=>{const index=selected;setSelected(null);board.onSelect?.(index);}}><Play size={17} fill="currentColor"/>افتح سؤال الحرف</button>}
      <span className="letters-cell-action-label">أو امنحها مباشرة لأحد الفريقين</span>
      <div className="letters-owner-choices">{([0,1] as const).map(team=><button type="button" key={team} disabled={busy||team===cell.owner} aria-pressed={team===cell.owner}
        style={{'--cell-team':board.options.colors[team],'--cell-team-ink':readableText(board.options.colors[team])} as CSSProperties} onClick={()=>void award(team)}><i><Check size={16}/></i><span>{board.options.names[team]}</span>{team===cell.owner&&<small>المالك الحالي</small>}</button>)}</div>
      {cell.owner!==null&&<button type="button" className="letters-cell-neutral" disabled={busy} onClick={()=>void award(null)}><Undo2 size={15}/>إعادة إلى خلية محايدة</button>}
      {!canOpen&&cell.owner===null&&<small className="letters-cell-action-note">{cell.available===false?'لا توجد أسئلة متاحة لهذا الحرف. يمكنك منح الخلية يدويًا.':'يمكنك تعديل اللون الآن، واختيار سؤال جديد بعد إغلاق السؤال الحالي.'}</small>}
    </div>}
  </div>;
}
