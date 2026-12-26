import {AccountError,accountFailure,getPrincipal,jsonResponse,readSmallJson,requireSameSite} from '@/lib/accounts';
import {actControlledNight,readSharedNight,startControlledNight} from '@/server/shared-night';
export async function GET(request:Request){
  try{const user=await getPrincipal(request);if(!user)throw new AccountError(401,'سجّل الدخول بحسابك.');
    return jsonResponse({session:await readSharedNight(user,new URL(request.url).searchParams.get('key'))});
  }catch(error){return accountFailure(error);}
}
export async function POST(request:Request){
  try{requireSameSite(request);const user=await getPrincipal(request);if(!user)throw new AccountError(401,'سجّل الدخول بحسابك.');
    const body=await readSmallJson(request,12000);
    return jsonResponse({session:body.action==='start'?await startControlledNight(user,body):await actControlledNight(user,body)});
  }catch(error){return accountFailure(error);}
}
