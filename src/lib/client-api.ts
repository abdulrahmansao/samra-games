'use client';
export function clientRequestId():string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte=>byte.toString(16).padStart(2,'0')).join('');
}
export class ApiFailure extends Error {
  constructor(message:string, public status:number, public details:any[]=[], public reference?:string) { super(message); }
}
export type JsonRequestInit = RequestInit & { timeoutMs?:number };
function responseMessage(status:number){
  if(status===401)return 'انتهت جلسة الدخول. سجّل الدخول مجددًا ثم ارجع إلى طلبك.';
  if(status===403)return 'تعذّر السماح بهذا الطلب. افتح رابط سمرة الأصلي وتأكد من حسابك.';
  if(status===429)return 'وصلت طلبات كثيرة خلال وقت قصير. انتظر قليلًا قبل المحاولة مجددًا.';
  if(status>=500)return 'الخدمة مشغولة أو غير متاحة مؤقتًا. انتظر لحظة ثم حدّث الحالة.';
  return 'وصل رد غير مكتمل من الخدمة. حدّث الحالة قبل تكرار العملية.';
}
export function fetchJson<T=any>(path:string,init?:JsonRequestInit):Promise<T>;
export function fetchJson<T=any>(path:string,init:JsonRequestInit,allowUnchanged:true):Promise<T|null>;
export async function fetchJson<T=any>(path:string,options:JsonRequestInit={},allowUnchanged=false):Promise<T|null>{
  const {timeoutMs=15000,...init}=options;
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  if(init.signal?.aborted)cancel();
  else init.signal?.addEventListener('abort',cancel,{once:true});
  const timeout=setTimeout(()=>controller.abort(),Number.isFinite(timeoutMs)?Math.max(1000,Math.min(180000,timeoutMs)):15000);
  try{
    const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...init,signal:controller.signal});
    if(allowUnchanged && response.status===304)return null;
    if(!response.headers.get('content-type')?.includes('application/json')){
      throw new ApiFailure(responseMessage(response.status),response.ok?502:response.status);
    }
    let result:any;
    try{result=await response.json();}catch{throw new ApiFailure(responseMessage(response.status),response.ok?502:response.status);}
    if(!response.ok)throw new ApiFailure(typeof result?.error==='string'&&result.error.trim()?result.error:responseMessage(response.status),response.status,Array.isArray(result?.details)?result.details:[],typeof result?.reference==='string'&&/^[0-9a-f-]{36}$/.test(result.reference)?result.reference:undefined);
    return result as T;
  }catch(e){
    if(init.signal?.aborted)throw new DOMException('Request cancelled','AbortError');
    if(e instanceof ApiFailure)throw e;
    const financial=/^\/api\/(?:payments|admin-payments|subscriptions)(?:[/?]|$)/.test(path);
    throw new ApiFailure(financial?'لم يصل تأكيد من الخدمة. لا تعِد الدفع أو الاسترداد؛ افتح حالة الطلب للتحقق.':controller.signal.aborted?'تأخر رد المنصة. انتظر لحظة ثم حدّث الحالة.':'انقطع الاتصال بمنصة ألعاب سمرة. تحقق من الشبكة؛ ستتحدث الجلسة عند عودة الاتصال.',0);
  }finally{clearTimeout(timeout);init.signal?.removeEventListener('abort',cancel);}
}
export function postJson<T=any>(path:string,body:unknown,headers:Record<string,string>={}):Promise<T>{
  return fetchJson<T>(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
}
