import {AccountError} from '@/lib/accounts';
import {database} from '@/lib/store';
import {MAX_AUDIO_BYTES,MAX_AUDIO_SECONDS,validAudioAssetId,type AudioLibrary} from '@/lib/audio-catalog';

type AudioDocument={format:'samra-audio-v1';mime:'audio/mpeg';bytes:number;base64:string};
const invalid=()=>new AccountError(415,'الملف ليس MP3 صالحًا. أعد تصديره بصيغة MP3 ثم ارفعه.');

function audioFrame(bytes:Uint8Array,offset:number){
  if(offset+4>bytes.length||bytes[offset]!==255||(bytes[offset+1]&224)!==224)return null;
  const version=(bytes[offset+1]>>3)&3,layer=(bytes[offset+1]>>1)&3;
  const bitrate=(bytes[offset+2]>>4)&15,rate=(bytes[offset+2]>>2)&3,padding=(bytes[offset+2]>>1)&1;
  if(version===1||layer!==1||bitrate===0||bitrate===15||rate===3||(bytes[offset+3]&3)===2)return null;
  const kbps=(version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[bitrate];
  const sampleRate=[44100,48000,32000][rate]/(version===3?1:version===2?2:4);
  return {length:Math.floor((version===3?144000:72000)*kbps/sampleRate)+padding,seconds:(version===3?1152:576)/sampleRate};
}

/** Validate complete MPEG Layer III frames, with optional standard ID3 tags. */
export function validateMp3(bytes:Uint8Array){
  if(!bytes.length)throw new AccountError(400,'اختر ملف MP3 غير فارغ.');
  if(bytes.length>MAX_AUDIO_BYTES)throw new AccountError(413,'الحد الأقصى لملف الصوت ٢ ميجابايت.');
  let offset=0,frames=0,seconds=0;
  if(bytes[0]===73&&bytes[1]===68&&bytes[2]===51){
    if(bytes.length<10||bytes[3]<2||bytes[3]>4||bytes[4]===255||bytes.slice(6,10).some(n=>n>127))throw invalid();
    const size=bytes[6]*2097152+bytes[7]*16384+bytes[8]*128+bytes[9];
    offset=10+size+(bytes[3]===4&&(bytes[5]&16)?10:0);
    if(offset>=bytes.length)throw invalid();
  }
  while(offset<bytes.length){
    if(bytes.length-offset===128&&bytes[offset]===84&&bytes[offset+1]===65&&bytes[offset+2]===71){offset=bytes.length;break;}
    const frame=audioFrame(bytes,offset);
    if(!frame||offset+frame.length>bytes.length)throw invalid();
    offset+=frame.length;frames++;seconds+=frame.seconds;
    if(seconds>MAX_AUDIO_SECONDS+.000001)throw new AccountError(413,'مدة التسجيل يجب ألا تتجاوز ٩٠ ثانية.');
  }
  if(frames<2)throw invalid();
}

function encode(bytes:Uint8Array){
  let value='';
  for(let offset=0;offset<bytes.length;offset+=8192)value+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return btoa(value);
}
function decode(value:string){const raw=atob(value),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes;}
async function assetHash(bytes:Uint8Array){
  const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(bytes));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}
export async function saveAudioAsset(bytes:Uint8Array,ownerId:string){
  validateMp3(bytes);
  const assetId=await assetHash(bytes);
  const document:AudioDocument={format:'samra-audio-v1',mime:'audio/mpeg',bytes:bytes.length,base64:encode(bytes)};
  // Audio uses immutable namespaced rows; platform's revisioned main document is untouched.
  await database().prepare(`INSERT INTO platform (id,owner_id,document,revision,updated_at,content_version,last_mutation,import_summary)
    VALUES (?,?,?,1,?,1,'','{}') ON CONFLICT (id) DO NOTHING`)
    .bind('audio:'+assetId,ownerId,JSON.stringify(document),new Date().toISOString()).run();
  return {assetId,bytes:bytes.length};
}
export async function readAudioAsset(assetId:string){
  if(!validAudioAssetId(assetId))throw new AccountError(400,'معرّف التسجيل غير صالح.');
  const row=await database().prepare('SELECT document FROM platform WHERE id=?').bind('audio:'+assetId).first<{document:string}>();
  if(!row)throw new AccountError(404,'التسجيل غير موجود.');
  try{
    const item=JSON.parse(row.document) as AudioDocument;
    if(item.format!=='samra-audio-v1'||item.mime!=='audio/mpeg'||!Number.isInteger(item.bytes)||item.bytes<1||item.bytes>MAX_AUDIO_BYTES||typeof item.base64!=='string'||item.base64.length!==4*Math.ceil(item.bytes/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(item.base64))throw new Error('invalid');
    const bytes=decode(item.base64);
    if(bytes.length!==item.bytes||await assetHash(bytes)!==assetId)throw new Error('corrupt');
    return bytes;
  }catch{throw new AccountError(404,'التسجيل غير متاح. أعد رفعه من لوحة الصوتيات.');}
}
export async function assertAudioAssetsExist(library:AudioLibrary|undefined){
  const ids=[...new Set(Object.values(library??{}).flatMap(clip=>clip?.assetId?[clip.assetId]:[]))];
  if(!ids.length)return;
  if(ids.some(id=>!validAudioAssetId(id)))throw new AccountError(400,'معرّف أحد التسجيلات غير صالح.');
  const results=await database().batch(ids.map(id=>database().prepare('SELECT id FROM platform WHERE id=?').bind('audio:'+id)));
  if(results.some(result=>result.results.length!==1))throw new AccountError(400,'أحد التسجيلات غير موجود. أعد رفعه قبل حفظ الصوتيات.');
}
