'use client';
import {arabicNumber as n} from '@/lib/types';
import type {HiveRoomView} from '@/lib/hive-room';

type Props={
  cells:HiveRoomView['cells']; teams:HiveRoomView['teams']; winningCells:number[];
  active?:number; mode:'view'|'open'|'target'|'shield'; turn:number; onSelect?:(index:number)=>void;
};

const points='0,-40 34.6,-20 34.6,20 0,40 -34.6,20 -34.6,-20';
const point=(index:number)=>({x:42+(index%6)*70+(Math.floor(index/6)%2)*35,y:43+Math.floor(index/6)*61});
function categoryLines(name:string){
  const words=name.split(/\s+/u);
  if(name.length<11||words.length<2)return [name];
  let at=1;
  while(at+1<words.length&&words.slice(0,at+1).join(' ').length<=name.length/2+1)at++;
  return [words.slice(0,at).join(' '),words.slice(at).join(' ')];
}
function colorText(color:string){
  const rgb=parseInt(color.slice(1),16);
  const l=((rgb>>16)*.299+((rgb>>8)&255)*.587+(rgb&255)*.114);
  return l>150?'#102039':'#fff';
}

/** Uses the same odd-row offset coordinates as the engine's six-neighbor graph. */
export default function HiveBoard({cells,teams,winningCells,active,mode,turn,onSelect}:Props){
  return <svg viewBox="0 0 470 395" className="hv-grid" role="group" aria-label="لوحة خلية+، ست وثلاثون خلية">
    <title>{mode==='shield'?'اختر خلية من فريقك لتحميها':mode==='target'?'اختر خلية من الفريق المنافس':mode==='open'?'اختر خلية من شبكة سداسية':'شبكة خلايا الجولة'}</title>
    {cells.map(c=>{
      const {x,y}=point(c.index),owner=c.owner==null?null:teams[c.owner],win=winningCells.includes(c.index),selected=active===c.index;
      const target=owner!=null&&(mode==='target'&&owner.id!==turn||mode==='shield'&&owner.id===turn&&!c.shielded);
      const clickable=!!onSelect&&(mode==='open'?c.available&&owner===null:target);
      const fill=owner?owner.color:!c.available?'#192638':c.value===600?'#344272':c.value===400?'#293b5d':'#23314c';
      const label='خلية '+n(c.index+1)+'، '+c.categoryName+'، '+n(c.value)+' نقطة'+(owner?'، يملكها '+owner.name:!c.available?'، غير متاحة':'')+(c.shielded?'، محمية بدرع':'');
      const lines=categoryLines(c.categoryName);
      return <g key={c.index} transform={'translate('+x+' '+y+')'} role={mode==='view'?'img':'button'}
        aria-label={label} tabIndex={clickable?0:-1} aria-disabled={mode==='view'?undefined:!clickable}
        data-shielded={c.shielded||undefined} data-active={selected||undefined} data-win={win||undefined} data-target={target||undefined} className={clickable?'hv-hex actionable':'hv-hex'}
        onClick={clickable?()=>onSelect(c.index):undefined}
        onKeyDown={clickable?e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(c.index);}}:undefined}>
        <title>{label}</title><polygon points={points} fill={fill}/>
        {win&&<polygon className="hv-winmark" points={points} transform="scale(.89)"/>}
        <text className="hv-value" y={-2} textAnchor="middle" fill={owner?colorText(owner.color):'#fff'}>{n(c.value)}</text>
        <text className="hv-domain" fill={owner?colorText(owner.color):'#d2def5'} textAnchor="middle">{lines.map((line,i)=>
          <tspan x="0" y={lines.length===1?12:9+i*10} key={i}>{line.length>14?line.slice(0,13)+'…':line}</tspan>)}</text>
        {owner&&(c.shielded?<path className="hv-cell-shield" d="M0 -34 -6 -31v4c0 3 2.4 5.3 6 7.2 3.6-1.9 6-4.2 6-7.2v-4z" fill={colorText(owner.color)}/>:<circle cx="0" cy="-27" r={2.7} fill={colorText(owner.color)}/>)}
      </g>;
    })}
  </svg>;
}
