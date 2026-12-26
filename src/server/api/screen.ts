import {AccountError,accountFailure,getPrincipal,jsonResponse,limitRequest,readSmallJson,requireSameSite} from '@/lib/accounts';
import {getRoomScreen,manageRoomScreen,pairRoomScreen} from '@/lib/rooms';
import {validSessionCode} from '@/lib/session-links';

function code(value:unknown){try{return validSessionCode(String(value??''));}catch{throw new AccountError(400,'رمز الجلسة غير صالح.');}}
function cookieName(code:string){return 'samra_screen_'+code;}
function screenCookie(request:Request,code:string){
  const item=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName(code)+'='));
  return item?.slice(cookieName(code).length+1)??null;
}
export async function GET(request:Request){
  try{
    const roomCode=code(new URL(request.url).searchParams.get('code'));
    const view=await getRoomScreen(await getPrincipal(request),roomCode,screenCookie(request,roomCode));
    // Always authorize against the current room before considering a 304. Revocation is immediate.
    const {serverNow,...stable}=view;
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(stable)));
    const pollTag='"screen-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')+'"';
    const headers={'Referrer-Policy':'no-referrer','Cache-Control':'no-store',ETag:pollTag};
    if(request.headers.get('if-none-match')===pollTag)return new Response(null,{status:304,headers});
    return jsonResponse({...view,pollTag},200,headers);
  }catch(e){return accountFailure(e);}
}
export async function POST(request:Request){
  try{
    requireSameSite(request);const body=await readSmallJson(request,2000),roomCode=code(body.code);
    if(body.op==='pair'){
      await limitRequest(request,'screen-pair-ip',20);
      await limitRequest(request,'screen-pair-room',30,roomCode);
      const paired=await pairRoomScreen(roomCode,body.pairCode);
      const maxAge=Math.max(0,Math.floor((paired.expiresAt-Date.now())/1000));
      const cookie=`${cookieName(roomCode)}=${paired.token}; Path=/api/screen; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${new URL(request.url).protocol==='https:'?'; Secure':''}`;
      return jsonResponse({paired:true,expiresAt:paired.expiresAt},200,{'Set-Cookie':cookie,'Referrer-Policy':'no-referrer'});
    }
    if(body.op==='issue'||body.op==='revoke'||body.op==='status'){
      const user=await getPrincipal(request);
      if(!user)throw new AccountError(401,'سجّل الدخول بحساب مضيف الجلسة.');
      await limitRequest(request,'screen-manage',80,user.id);
      return jsonResponse(await manageRoomScreen(user,roomCode,body.op,body.replace===true));
    }
    throw new AccountError(400,'طلب شاشة العرض غير صالح.');
  }catch(e){return accountFailure(e);}
}
