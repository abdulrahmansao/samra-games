import type {AppData} from './types';

/** Store a self-contained copy in D1. Imported and edited questions travel with the database. */
function base64(bytes:Uint8Array):string {
  let binary='';
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(binary);
}
export async function packBank(data:AppData):Promise<string>{
  const json=JSON.stringify(data);
  if(json.length<48000)return json;
  const compressed=new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes=new Uint8Array(await new Response(compressed).arrayBuffer());
  return JSON.stringify({format:'samar-gzip-v1',payload:base64(bytes)});
}
let lastRaw:string|null=null;
let lastData:AppData|null=null;
let pending:{raw:string;promise:Promise<AppData>}|null=null;
export async function unpackBank(raw:string):Promise<AppData>{
  if(raw===lastRaw&&lastData)return lastData;
  if(pending?.raw===raw)return pending.promise;
  const promise=decodeBank(raw);
  pending={raw,promise};
  try{return await promise;}finally{if(pending?.promise===promise)pending=null;}
}
async function decodeBank(raw:string):Promise<AppData>{
  const value=JSON.parse(raw);
  let data:AppData;
  if(value.format==='samar-gzip-v1'){
    const bytes=Uint8Array.from(atob(value.payload),c=>c.charCodeAt(0));
    const uncompressed=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    data=JSON.parse(await new Response(uncompressed).text());
  }else data=value;
  if(!Array.isArray(data.questions))throw new Error('Invalid stored question bank');
  lastRaw=raw;lastData=data;return data;
}
