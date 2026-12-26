export interface ScreenPresentationConnection extends EventTarget {
  state:'connecting'|'connected'|'closed'|'terminated';
  terminate:()=>void;
}
export interface ScreenPresentationAvailability extends EventTarget {value:boolean;}
export interface ScreenPresentationRequest {
  start:()=>Promise<ScreenPresentationConnection>;
  getAvailability?:()=>Promise<ScreenPresentationAvailability>;
}
type PresentationWindow=Window&{PresentationRequest?:new(url:string)=>ScreenPresentationRequest};

/** The browser decides which displays can open this public URL; no control page is mirrored. */
export function createScreenPresentation(url:string):ScreenPresentationRequest|null {
  if(typeof window==='undefined'||!window.isSecureContext)return null;
  const Constructor=(window as PresentationWindow).PresentationRequest;
  if(!Constructor)return null;
  try{return new Constructor(url);}catch{return null;}
}

export function screenPresentationError(error:unknown):string {
  const name=error&&typeof error==='object'&&'name' in error?String(error.name):'';
  if(name==='NotAllowedError'||name==='AbortError')return 'لم يتم اختيار شاشة. يمكنك المحاولة مجددًا.';
  if(name==='NotFoundError')return 'لم تظهر شاشة متوافقة. استخدم رمز الربط أدناه.';
  return 'البث المباشر غير متاح هنا. استخدم رمز الربط أو افتح العرض العام.';
}
