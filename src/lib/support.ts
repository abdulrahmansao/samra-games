import {whatsAppNumber} from './site-footer';
import {normalizeRoomCode} from './room-types';

export const reportTopics=['مشكلة أثناء اللعب','الدخول أو الحساب','الدفع أو الباقة','سؤال أو صورة غير صحيحة','بلاغ عن محتوى أو إساءة','طلب يخص بياناتي','اقتراح لتحسين سمرة'] as const;
export type SupportReport={topic:string;name:string;reference:string;message:string};
export function supportMessage(report:SupportReport):string{
  const topic=reportTopics.includes(report.topic as never)?report.topic:reportTopics[0];
  return ['أهلًا فريق ألعاب سمرة،',`نوع الطلب: ${topic}`,report.name.trim()?`الاسم: ${report.name.trim().slice(0,60)}`:'',report.reference.trim()?`رمز الجلسة أو مرجع الطلب: ${normalizeRoomCode(report.reference).slice(0,100)}`:'',report.message.trim().slice(0,1500)].filter(Boolean).join('\n');
}
export function supportWhatsAppUrl(phone:string,message=''){
  const number=whatsAppNumber(phone);
  return /^[1-9]\d{6,14}$/.test(number)?'https://wa.me/'+number+(message?'?text='+encodeURIComponent(message):''):null;
}
