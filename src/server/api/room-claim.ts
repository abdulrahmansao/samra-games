import {AccountError, accountFailure, getPrincipal, jsonResponse, readSmallJson, requireSameSite} from '@/lib/accounts';
import {claimGuestRoom} from '@/lib/room-claim';

export async function POST(request: Request) {
  try {
    requireSameSite(request);
    const user = await getPrincipal(request);
    const body = await readSmallJson(request, 1024);
    if (!user) throw new AccountError(401, 'سجّل الدخول أولًا لربط هذه الجلسة بحسابك.');
    if(body.ownerId!==user.id) throw new AccountError(409, 'تغيّر الحساب. حدّث الصفحة ثم اختر الجلسة مجددًا.');
    return jsonResponse(await claimGuestRoom(user, body.code, request.headers.get('x-samar-seat')));
  } catch (error) {
    return accountFailure(error);
  }
}
