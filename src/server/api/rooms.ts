import { AccountError, accountFailure, limitRequest, getPrincipal, jsonResponse, readSmallJson, requireSameSite } from '@/lib/accounts';
import { createGameRoom, getGameRoom, joinGameRoom, moveGameRoom, manageGameRoom, myRooms } from '@/lib/rooms';
import { requirePlayEntitlement } from '@/lib/subscriptions';
export async function GET(req:Request){
  try {
    const url=new URL(req.url),user=await getPrincipal(req);
    if(url.searchParams.has('mine'))return jsonResponse({rooms:await myRooms(user)});
    const tag=req.headers.get('if-none-match');
    const room=await getGameRoom(user,url.searchParams.get('code'),req.headers.get('x-samar-seat'),req.headers.get('x-samar-presence')==='1',tag);
    if(!room)return new Response(null,{status:304,headers:{'Cache-Control':'private, no-store',ETag:tag!}});
    return jsonResponse(room,200,{ETag:room.pollTag!});
  }catch(e){return accountFailure(e);}
}
export async function POST(req:Request){
  try{
    requireSameSite(req);const body=await readSmallJson(req,180_000),user=await getPrincipal(req);
    if(body.op==='create'){await requirePlayEntitlement(req);await limitRequest(req,'room-create',60,user!.id);return jsonResponse(await createGameRoom(user,body));}
    if(body.op==='join'){await limitRequest(req,'room-join',80,user?.id);return jsonResponse(await joinGameRoom(user,body));}
    if(body.op==='rename'||body.op==='delete')return jsonResponse(await manageGameRoom(user,body));
    if(body.op==='act')return jsonResponse(await moveGameRoom(user,req.headers.get('x-samar-seat'),body));
    throw new AccountError(400,'طلب الغرفة غير معروف.');
  }catch(e){return accountFailure(e);}
}
