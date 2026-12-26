import {AccountError,accountFailure,adminIdentityFor,getPrincipal,jsonResponse,limitRequest,requireSameSite} from '@/lib/accounts';
import {MAX_AUDIO_BYTES} from '@/lib/audio-catalog';
import {readAudioAsset,saveAudioAsset} from '@/server/audio-assets';

async function readAudio(request:Request){
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='audio/mpeg')throw new AccountError(415,'ارفع التسجيل بصيغة MP3.');
  if(Number(request.headers.get('content-length')??0)>MAX_AUDIO_BYTES)throw new AccountError(413,'الحد الأقصى لملف الصوت ٢ ميجابايت.');
  const reader=request.body?.getReader();if(!reader)throw new AccountError(400,'ملف الصوت مفقود.');
  const chunks:Uint8Array[]=[];let size=0;
  while(true){
    const {value,done}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>MAX_AUDIO_BYTES){await reader.cancel();throw new AccountError(413,'الحد الأقصى لملف الصوت ٢ ميجابايت.');}
    chunks.push(value);
  }
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;
}
export async function POST(request:Request){
  try{
    requireSameSite(request);
    const user=await getPrincipal(request),ownerId=await adminIdentityFor(user);
    if(!user||!ownerId)throw new AccountError(403,'رفع التسجيلات متاح لإدارة المنصة فقط.');
    await limitRequest(request,'audio-upload',100,user.id);
    return jsonResponse(await saveAudioAsset(await readAudio(request),ownerId),201);
  }catch(error){return accountFailure(error);}
}
function byteRange(header:string,size:number){
  const match=/^bytes=(\d*)-(\d*)$/.exec(header);
  if(!match||(!match[1]&&!match[2]))return null;
  let first=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
  let last=match[1]?(match[2]?Math.min(Number(match[2]),size-1):size-1):size-1;
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<0||first>=size||last<first||(!match[1]&&Number(match[2])===0))return null;
  return {first,last};
}
export async function GET(request:Request){
  try{
    const assetId=new URL(request.url).searchParams.get('id')??'',bytes=await readAudioAsset(assetId),etag='"'+assetId+'"';
    const headers:Record<string,string>={'Content-Type':'audio/mpeg','Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','ETag':etag,'Content-Disposition':'inline; filename="samra-audio.mp3"','Cross-Origin-Resource-Policy':'same-origin'};
    if(request.headers.get('if-none-match')?.split(',').map(v=>v.trim()).some(v=>v===etag||v==='*'))return new Response(null,{status:304,headers});
    const range=request.headers.get('range'),ifRange=request.headers.get('if-range');
    if(range&&(!ifRange||ifRange===etag)){
      const parsed=byteRange(range,bytes.length);
      if(!parsed)return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+bytes.length,'Content-Length':'0'}});
      const part=bytes.slice(parsed.first,parsed.last+1);
      return new Response(part,{status:206,headers:{...headers,'Content-Range':`bytes ${parsed.first}-${parsed.last}/${bytes.length}`,'Content-Length':String(part.length)}});
    }
    return new Response(bytes,{headers:{...headers,'Content-Length':String(bytes.length)}});
  }catch(error){return accountFailure(error);}
}
