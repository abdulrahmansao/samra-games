'use client';
import {useMemo} from 'react';
import QRCode from '@/vendor/room-qr/index.js';

export default function InviteQr({url,label}:{url:string;label:string}){
  const matrix=useMemo(()=>{
    if(!url)return null;
    const qr=new QRCode(-1,0);
    qr.addData(url);qr.make();
    const size=qr.getModuleCount(),segments:string[]=[];
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(qr.isDark(y,x))segments.push('M'+(x+4)+' '+(y+4)+'h1v1h-1z');
    return {size:size+8,path:segments.join('')};
  },[url]);
  return matrix?<svg role="img" aria-label={label} viewBox={'0 0 '+matrix.size+' '+matrix.size} shapeRendering="crispEdges">
    <rect width="100%" height="100%" fill="white"/><path d={matrix.path} fill="#16131e"/>
  </svg>:null;
}
