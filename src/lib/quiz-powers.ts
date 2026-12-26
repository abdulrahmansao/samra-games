export const QUIZ_POWER_IDS = ['pit','double','friend','steal','eliminate','extend','pass','review','retry','block','silence'] as const;
export type QuizPowerId = typeof QUIZ_POWER_IDS[number];
export const quizPowerChoices:ReadonlyArray<{id:QuizPowerId;name:string;description:string;timing:string}> = [
  {id:'pit',name:'الحفرة',timing:'قبل السؤال',description:'اختر خصمًا. إذا كسب فريقك السؤال تُخصم قيمة النقاط التي كسبها من رصيد الخصم.'},
  {id:'double',name:'مضاعفة النقاط',timing:'قبل السؤال',description:'ضاعف نقاط فريقك إن أجاب عن سؤاله إجابة صحيحة.'},
  {id:'friend',name:'اتصال بصديق',timing:'أثناء السؤال',description:'استشر صديقًا لمدة دقيقة قبل إرسال الإجابة.'},
  {id:'steal',name:'سرقة السؤال',timing:'بعد محاولة المنافس',description:'إذا أخطأ الخصم أو انتهى وقته يستطيع المضيف منح فريقك محاولة بالقيمة المحددة للسرقة.'},
  {id:'eliminate',name:'حذف خيارين',timing:'أثناء السؤال',description:'احذف إجابتين خاطئتين من سؤال له أربعة خيارات.'},
  {id:'extend',name:'تمديد الوقت',timing:'أثناء السؤال',description:'أضف دقيقة إلى الوقت المتبقي.'},
  {id:'pass',name:'تمرير السؤال',timing:'أثناء السؤال',description:'انقل حق الإجابة إلى فريق آخر قبل أن يجيب فريقك.'},
  {id:'review',name:'مراجعة',timing:'بعد فتح السؤال',description:'اطلب من المضيف مراجعة السؤال أو الإجابة وسجّل السبب.'},
  {id:'retry',name:'إجابتين',timing:'أثناء السؤال',description:'فعّل البطاقة قبل إجابتك. إذا كانت الأولى خاطئة، جرّب إجابة مختلفة خلال الوقت نفسه.'},
  {id:'block',name:'بلوك',timing:'قبل الإجابة',description:'امنع فريقًا منافسًا من الإجابة أو ضغط الجرس أو سرقة هذا السؤال.'},
  {id:'silence',name:'سكت لاعب',timing:'قبل الإجابة',description:'سمِّ لاعبًا منافسًا. يلتزم الصمت لهذه الجولة ويُعطّل جرسه وإرساله لهذا السؤال.'},
];
interface PowerOptions {
  mode:string; passLimit?:number;
  enablePit?:boolean; enableDouble?:boolean; enableFriend?:boolean; enableSteal?:boolean; enableEliminate?:boolean;
  enableTime?:boolean; enablePause?:boolean; enablePass?:boolean; enableReview?:boolean; enableRetry?:boolean; enableBlock?:boolean; enableSilence?:boolean;
}
export function availableQuizPowers(o:PowerOptions):QuizPowerId[]{
  const directed=o.mode==='phone'||o.mode==='verbal';
  const enabled:Record<QuizPowerId,boolean|undefined>={pit:o.enablePit,double:o.enableDouble,friend:o.enableFriend,
    steal:directed&&o.enableSteal,eliminate:o.enableEliminate,extend:o.enableTime??o.enablePause,
    pass:directed&&!!o.enablePass&&(o.passLimit??1)>0,review:o.enableReview,retry:o.mode!=='buzzer'&&o.enableRetry,block:o.enableBlock,
    silence:o.mode!=='verbal'&&o.enableSilence};
  return QUIZ_POWER_IDS.filter(id=>enabled[id]);
}
export function selectQuizPowers(raw:unknown,allowed:readonly QuizPowerId[],limit:number):QuizPowerId[]{
  if(!Array.isArray(raw)||raw.length>limit||new Set(raw).size!==raw.length)throw new Error('اختر بطاقات مختلفة ضمن الحد المسموح.');
  if(!raw.every(id=>allowed.includes(id)))throw new Error('إحدى البطاقات غير متاحة لهذا النمط أو بإعدادات الإدارة.');
  return [...raw] as QuizPowerId[];
}
