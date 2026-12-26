import { AccountError, accountFailure, getPrincipal } from '@/lib/accounts';
import { buildQuizWorkbook } from '@/lib/quiz-export';
import { getGameRoom } from '@/lib/rooms';


export async function GET(request: Request): Promise<Response> {
  try {
    const user = await getPrincipal(request);
    if (!user) throw new AccountError(401, 'سجّل الدخول بحساب مضيف الجلسة لتنزيل النتائج.');

    const room = await getGameRoom(user, new URL(request.url).searchParams.get('code'), null);
    if (!room.host) throw new AccountError(403, 'تنزيل نتائج الجلسة متاح لمضيفها فقط.');
    if (room.kind !== 'quiz') throw new AccountError(400, 'هذا التصدير مخصّص لجلسات تحدّي سمرة.');
    if (!['result', 'roundEnd', 'finished'].includes(room.view.phase)) {
      throw new AccountError(409, 'يتاح ملف النتائج بعد اعتماد السؤال أو نهاية الجولة.');
    }

    const file = buildQuizWorkbook(room.code, room.view);
    const arabicName = encodeURIComponent('نتائج-سين-جيم-' + room.code + '.xlsx');
    return new Response(new Uint8Array(file).buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="samar-quiz-' + room.code + '.xlsx"; filename*=UTF-8\'\'' + arabicName,
        'Content-Length': String(file.byteLength),
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return accountFailure(error);
  }
}
