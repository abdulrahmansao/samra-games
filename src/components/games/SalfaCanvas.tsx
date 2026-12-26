'use client';
import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {Check,Paintbrush,RotateCcw,Trash2} from 'lucide-react';
import {arabicNumber} from '@/lib/types';

export interface SalfaStroke {color:string;width:number;points:[number,number][];}
export const salfaPalette=['#273044','#7c5ce7','#e85764','#db9e32','#299e88','#408adb'];
export interface SalfaDrawing {playerId:string;strokes:SalfaStroke[];}
// Decimate long gestures, retaining both ends, so the pen never freezes at the
// server's point limit. The payload remains bounded on long touch gestures.
export function appendSalfaPoint(points:[number,number][],point:[number,number]):[number,number][]{
  if(points.length<80)return [...points,point];
  return [...points.filter((_,i)=>i===0||i%2===0),points[points.length-1],point];
}
function path(stroke:SalfaStroke){return stroke.points.map((p,i)=>(i?'L':'M')+(p[0]*600).toFixed(1)+' '+(p[1]*420).toFixed(1)).join(' ');}
function Strokes({strokes}:{strokes:SalfaStroke[]}){return <>{strokes.map((stroke,i)=><path key={i} d={path(stroke)} stroke={stroke.color} strokeWidth={stroke.width} fill="none" strokeLinecap="round" strokeLinejoin="round"/>)}</>;}

export default function SalfaCanvas({drawing,editable=false,busy=false,onSubmit}:{drawing:SalfaDrawing[];editable?:boolean;busy?:boolean;onSubmit?:(strokes:SalfaStroke[])=>void}){
  const [color,setColor]=useState(salfaPalette[0]),[width,setWidth]=useState(4),[strokes,setStrokes]=useState<SalfaStroke[]>([]),[draft,setDraft]=useState<SalfaStroke|null>(null);
  const pending=useRef<SalfaStroke|null>(null),frame=useRef<number|null>(null),pointer=useRef<number|null>(null);
  useEffect(()=>()=>{if(frame.current!==null)cancelAnimationFrame(frame.current);},[]);
  function position(event:PointerEvent<SVGSVGElement>):[number,number]{
    const rect=event.currentTarget.getBoundingClientRect();
    return [Math.round(Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width))*1000)/1000,Math.round(Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))*1000)/1000];
  }
  function begin(event:PointerEvent<SVGSVGElement>){
    if(!editable||busy||strokes.length>=12||pointer.current!==null)return;
    event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);pointer.current=event.pointerId;
    const point=position(event);pending.current={color,width,points:[point,point]};setDraft({...pending.current});
  }
  function move(event:PointerEvent<SVGSVGElement>){
    const stroke=pending.current;if(!stroke||pointer.current!==event.pointerId)return;
    const point=position(event),last=stroke.points[stroke.points.length-1];
    if(Math.hypot(point[0]-last[0],point[1]-last[1])<0.004)return;
    stroke.points=appendSalfaPoint(stroke.points,point);
    if(frame.current===null)frame.current=requestAnimationFrame(()=>{setDraft(pending.current?{...pending.current,points:[...pending.current.points]}:null);frame.current=null;});
  }
  function end(event:PointerEvent<SVGSVGElement>,cancel=false){
    if(pointer.current!==event.pointerId)return;
    if(frame.current!==null){cancelAnimationFrame(frame.current);frame.current=null;}
    const stroke=pending.current;pending.current=null;pointer.current=null;setDraft(null);
    if(stroke&&!cancel)setStrokes(previous=>previous.length<12?[...previous,stroke]:previous);
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  const count=drawing.reduce((total,row)=>total+row.strokes.length,0)+strokes.length;
  return <div className={'sf-canvas-wrap '+(editable?'sf-canvas-editable':'')}>
    <div className="sf-canvas-surface"><svg viewBox="0 0 600 420" preserveAspectRatio="none" role="img" aria-label={editable?'لوحة الرسم، ارسم بإصبعك أو بالمؤشر':'الرسمة المشتركة للاعبين'} onPointerDown={begin} onPointerMove={move} onPointerUp={event=>end(event)} onPointerCancel={event=>end(event,true)}>
      <rect width="600" height="420" fill="#fffdf8"/>
      {drawing.map((row,i)=><g key={row.playerId+'-'+i}><Strokes strokes={row.strokes}/></g>)}<Strokes strokes={strokes}/>{draft&&<Strokes strokes={[draft]}/>}
    </svg>{!count&&!draft&&<div className="sf-canvas-empty" aria-hidden="true"><Paintbrush size={38}/><b>{editable?'لمستك الأولى تبدأ هنا':'لوحتنا تنتظر أول لمسة'}</b><span>{editable?'ارسم جزءًا صغيرًا… بدون ما تحرق السالفة':'تظهر الرسمة بعد انتهاء دور كل لاعب'}</span></div>}</div>
    {editable&&<><div className="sf-drawing-tools"><div className="sf-palette" role="group" aria-label="لون القلم">{salfaPalette.map((c,i)=><button key={c} type="button" disabled={busy} style={{background:c}} aria-label={['كحلي','بنفسجي','أحمر','ذهبي','أخضر','أزرق'][i]} aria-pressed={color===c} onClick={()=>setColor(c)}>{color===c&&<Check size={14}/>}</button>)}</div><label className="sf-pen-width">حجم القلم<select value={width} disabled={busy} onChange={e=>setWidth(Number(e.target.value))}><option value={3}>رفيع</option><option value={4}>وسط</option><option value={8}>عريض</option></select></label><button className="sf-icon-button" type="button" disabled={busy||!strokes.length} title="تراجع عن آخر خط" aria-label="تراجع عن آخر خط" onClick={()=>setStrokes(rows=>rows.slice(0,-1))}><RotateCcw size={17}/></button><button className="sf-icon-button" type="button" disabled={busy||!strokes.length} title="امسح رسمتك الحالية" aria-label="امسح رسمتك الحالية" onClick={()=>setStrokes([])}><Trash2 size={17}/></button></div><div className="sf-drawing-submit"><small>{arabicNumber(strokes.length)} / ١٢ خطوط · رسمتك ما تظهر إلا بعد الإرسال</small><button type="button" className="sf-primary" disabled={busy||!strokes.length||!!draft} onClick={()=>onSubmit?.(strokes)}><Check size={17}/>ثبت رسمتي</button></div></>}
  </div>;
}
