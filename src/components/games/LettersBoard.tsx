'use client';
import {memo,useId,type Ref} from 'react';
import {arabicNumber} from '@/lib/types';
import type {LetterCell} from '@/lib/letters-engine';
import './letters-board-look.css';

export function readableText(hex:string){
  const rgb=hex.replace('#','');
  if(rgb.length!==6)return '#211d36';
  const brightness=parseInt(rgb.slice(0,2),16)*.299+parseInt(rgb.slice(2,4),16)*.587+parseInt(rgb.slice(4,6),16)*.114;
  return brightness>156?'#211d36':'#fff';
}
// A point-up hexagon tiles exactly at sqrt(3) * radius horizontally and
// 1.5 * radius vertically. Shared edges leave no background slivers.
const HEX_HALF_WIDTH=Math.sqrt(3)*25;
function hexPoints(x:number,y:number){
  return [[0,-50],[HEX_HALF_WIDTH,-25],[HEX_HALF_WIDTH,25],[0,50],[-HEX_HALF_WIDTH,25],[-HEX_HALF_WIDTH,-25]].map(([dx,dy])=>(x+dx)+','+(y+dy)).join(' ');
}
export interface LettersBoardProps {
  cells:(LetterCell&{available?:boolean})[]; options:{boardSize:number;colors:string[];names:string[];cellColor:string};
  path:number[];editing?:boolean;active?:number|null;captured?:number|null;onSelect?:(index:number)=>void;boardRef?:Ref<HTMLDivElement>;
}
export default memo(function LettersBoard({cells,options,path,active,captured,onSelect,boardRef,editing=false}:LettersBoardProps){
  const uid=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const shine='letter-shine-'+uid,clip='letter-field-'+uid;
  const width=options.boardSize*HEX_HALF_WIDTH*2+HEX_HALF_WIDTH+58,height=(options.boardSize-1)*75+172;
  return <div className="letters-board-scroll"><div className="letters-board" ref={boardRef} tabIndex={-1} aria-label={'لوحة حروف من '+arabicNumber(cells.length)+' خلية'}>
    <svg className="letters-svg" viewBox={`0 0 ${width} ${height}`} role="group" aria-label={editing?'اختر أي خلية للسؤال أو تعديل لونها':onSelect?'اختر خلية حرف':'لوحة الحروف'}><title>{'لوحة حروف وألوف · '+options.names[0]+' من اليمين إلى اليسار، '+options.names[1]+' من الأعلى إلى الأسفل'}</title>
      <defs><linearGradient id={shine} x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stopColor="white" stopOpacity=".2"/><stop offset=".55" stopColor="white" stopOpacity="0"/><stop offset="1" stopColor="black" stopOpacity=".05"/></linearGradient><clipPath id={clip}><rect width={width} height={height} rx="24"/></clipPath></defs>
      <g clipPath={'url(#'+clip+')'} aria-hidden="true" className="letters-board-field">
        <rect width={width} height={height} fill={options.colors[0]}/>
        <path d={`M0 0 H${width} L${width/2} ${height/2} Z M0 ${height} H${width} L${width/2} ${height/2} Z`} fill={options.colors[1]}/>
        <rect width={width} height={height} fill={'url(#'+shine+')'}/>
        <path d={`M${width/2-7} 20 L${width/2} 13 L${width/2+7} 20 M${width/2-7} ${height-20} L${width/2} ${height-13} L${width/2+7} ${height-20}`} fill="none" stroke={readableText(options.colors[1])} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity=".7"/>
        <path d={`M20 ${height/2-7} L13 ${height/2} L20 ${height/2+7} M${width-20} ${height/2-7} L${width-13} ${height/2} L${width-20} ${height/2+7}`} fill="none" stroke={readableText(options.colors[0])} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity=".7"/>
      </g>
      {cells.map((cell,i)=>{
        const row=Math.floor(i/options.boardSize),column=i%options.boardSize;
        const x=72+column*HEX_HALF_WIDTH*2+(row%2)*HEX_HALF_WIDTH,y=86+row*75;
        const fill=cell.owner===null?options.cellColor:options.colors[cell.owner];
        const canSelect=!!onSelect&&(editing||cell.owner===null&&cell.available!==false);
        const selected=active===i,winning=path.includes(i);
        return <g key={i} data-cell-index={i} role={onSelect?'button':'img'} tabIndex={canSelect?0:-1} aria-disabled={onSelect?!canSelect:undefined} aria-label={`${editing?'تعديل لون ':''}حرف ${cell.letter}${editing?'، الصف '+arabicNumber(row+1)+'، العمود '+arabicNumber(column+1):''}${cell.owner!==null?'، يملكه '+options.names[cell.owner]:cell.available===false?'، نفدت أسئلته':''}`}
          onClick={canSelect?()=>onSelect(i):undefined} onKeyDown={canSelect?e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(i);}}:undefined}
          className={`letters-cell ${captured===i?'scored':''} ${selected?'active':''} ${winning?'winning':''} ${canSelect?'':'taken'}`}>
          <polygon className="letters-cell-face" points={hexPoints(x,y)} fill={fill} stroke={selected||winning?'#f2c957':'#29223d'} strokeWidth={selected||winning?5:2}/>
          <polygon className="letters-cell-shine" points={hexPoints(x,y)} fill={'url(#'+shine+')'} aria-hidden="true"/>
          <text x={x} y={y+3} textAnchor="middle" dominantBaseline="middle" fill={readableText(fill)}>{cell.letter}</text>
          {cell.owner!==null&&<circle cx={x+25} cy={y-24} r={3.5} fill={readableText(fill)} opacity=".62"/>}
        </g>;
      })}
    </svg>
  </div></div>;
});
