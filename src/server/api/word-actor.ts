import {accountFailure,getPrincipal,jsonResponse,readSmallJson,requireSameSite} from '@/lib/accounts';
import {claimWordActor} from '@/lib/rooms';

export async function POST(request:Request){
  try{
    requireSameSite(request);
    const body=await readSmallJson(request,2048);
    return jsonResponse(await claimWordActor(await getPrincipal(request),body),200,{'Referrer-Policy':'no-referrer'});
  }catch(error){return accountFailure(error);}
}
