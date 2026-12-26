import { AccountError, adminIdentityFor, adminRoleFor, getPrincipal } from '@/lib/accounts';
import { PlatformError, projectForPlayer, readPlatform, updatePlatform } from '@/lib/store';
import { isSameOrigin, MAX_BODY_BYTES, updateSchema } from '@/lib/platform-validation';
import { findNewQuestionDuplicates } from '@/lib/question-duplicates';
import { importedLetterReview } from '@/lib/imported-letter-bank';
import { applyPlatformPatch } from '@/lib/platform-patch';
import { platformInputWithinLimits } from '@/lib/platform-input-limits';
import { assertAudioAssetsExist } from '@/server/audio-assets';
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
function failure(e:unknown){if(e instanceof PlatformError||e instanceof AccountError)return respond({error:e.message},e.status);console.error('platform request failed',e instanceof Error?e.name:'unknown');return respond({error:'تعذّر إتمام الطلب. حاول مجددًا بعد التحقق من الاتصال.'},503);}
export async function GET(req:Request){
  try{
    const user=await getPrincipal(req,true);const {data,revision,canAdmin,importSummary}=await readPlatform(await adminIdentityFor(user));
    const showAdmin=canAdmin&&new URL(req.url).searchParams.get('scope')!=='player';
    return respond({data:showAdmin?data:projectForPlayer(data,!!user&&!user.mustChangePassword),revision,canAdmin,ownerMethod:'email',...(showAdmin?{importSummary,letterReview:importedLetterReview}:{}),user:user?{id:user.id,name:user.name,email:user.email??null,emailVerified:!!user.emailVerified,phone:user.phone??null,mustChangePassword:!!user.mustChangePassword,adminRole:await adminRoleFor(user),siteUser:!!user.siteUserId}:null,questionCount:data.questions.filter(q=>q.enabled).length});
  }catch(e){return failure(e);}
}
async function readPayload(request:Request) {
  if(!request.headers.get('content-type')?.includes('application/json'))throw new PlatformError(415,'صيغة الطلب غير صالحة.');
  if(Number(request.headers.get('content-length')||'0')>MAX_BODY_BYTES)throw new PlatformError(413,'الطلب يتجاوز الحد المسموح.');
  const reader=request.body?.getReader();if(!reader)throw new PlatformError(400,'طلب فارغ.');
  let total=0;const decoder=new TextDecoder();let raw='';
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY_BYTES){await reader.cancel();throw new PlatformError(413,'الطلب يتجاوز الحد المسموح.');}raw+=decoder.decode(value,{stream:true});}
  try{return JSON.parse(raw+decoder.decode());}catch{throw new PlatformError(400,'تعذرت قراءة التعديل.');}
}
async function save(request:Request){
  try{
    if(!isSameOrigin(request))throw new PlatformError(403,'افتح لوحة الإدارة من رابط المنصة نفسه للمحافظة على تسجيل الدخول.');
    const principal=await getPrincipal(request);const siteId=await adminIdentityFor(principal);
    if(!siteId)throw new PlatformError(403,'سجّل الدخول بحساب له صلاحية إدارة المنصة لحفظ التعديلات.');
    const current=await readPlatform(siteId);
    if(!current.canAdmin)throw new PlatformError(403,'التعديل متاح لإدارة المنصة فقط.');
    const body=await readPayload(request);
    if(!platformInputWithinLimits(body))throw new PlatformError(413,'التعديلات تتجاوز حجم المحتوى المسموح. قسّم الاستيراد إلى ملفات أصغر.');
    let next;
    try{next=body.patch?applyPlatformPatch(current.data,body.patch):body.data;}catch{throw new PlatformError(400,'بنية التعديلات غير صالحة.');}
    if(!platformInputWithinLimits(next))throw new PlatformError(413,'المحتوى الناتج يتجاوز الحدود المسموحة. قلّل عدد العناصر قبل الحفظ.');
    const parsed=updateSchema.safeParse({data:next,revision:body.revision});
    if(!parsed.success)return respond({error:'راجع الحقول قبل الحفظ.',details:parsed.error.issues.slice(0,8).map(x=>({field:x.path.join('.'),message:x.message}))},400);
    const conflicts=findNewQuestionDuplicates(current.data.questions,parsed.data.data.questions);
    if(conflicts.length)return respond({error:'يوجد سؤال مكرر. افتح فحص التكرار وراجع النسختين قبل الحفظ.'},400);
    await assertAudioAssetsExist(parsed.data.data.settings.audioLibrary);
    const mutationId=typeof body.mutationId==='string'&&/^[\w-]{8,80}$/.test(body.mutationId)?body.mutationId:'';
    const result=await updatePlatform(siteId,parsed.data.data,parsed.data.revision,mutationId);
    return body.patch?respond({revision:result.revision,saved:true}):respond(result);
  }catch(e){return failure(e);}
}
export const POST=save;
export const PUT=save;
