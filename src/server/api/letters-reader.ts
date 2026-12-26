import {accountFailure,getPrincipal,jsonResponse} from '@/lib/accounts';
import {getLettersReader} from '@/lib/rooms';

export async function GET(request:Request){
  try {
    const user=await getPrincipal(request);
    const reading=await getLettersReader(user,new URL(request.url).searchParams.get('code'));
    return jsonResponse(reading,200,{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','Vary':'Cookie'});
  } catch (error) { return accountFailure(error); }
}
