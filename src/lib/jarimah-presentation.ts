import type {JarimahNames,JarimahRole} from './jarimah-roles';

const stories:Record<JarimahRole,string>={
  wolf:'ليلٌ هادئ… والسرّ بينكم.',
  minion:'تعرف أصحاب السرّ، لكنهم لا يعرفونك.',
  mason:'في هذه الليلة، قد لا تكون وحدك في الحكاية.',
  seer:'في هدوء القرية، دليل واحد قد يكشف الحكاية.',
  robber:'بطاقة تتبدّل… وحكايتك قد تتغيّر.',
  troublemaker:'حركة صغيرة تغيّر وجه الليلة.',
  drunk:'بطاقة من الوسط… ومصير لا تعرفه بعد.',
  insomniac:'قبل أن يطلع الفجر، تأكّد مما بقي معك.',
  hunter:'قرارك الأخير قد يغيّر مصير القرية.',
  villager:'أنصت للحكايات… والتقط ما لا يُقال.',
  tanner:'دع الشك يصل إليك، واحتفظ بخطتك لنفسك.',
  doppelganger:'شخصية جديدة تنتظر خلف بطاقة أخرى.',
};
const instructions:Partial<Record<JarimahRole,string>>={
  wolf:'تعرّفوا على بعضكم من شاشاتكم الخاصة، ثم أكّدوا الاطلاع.',
  minion:'تعرّف على المجرمين من شاشتك الخاصة، ثم أكّد الاطلاع.',
  mason:'اطّلع على أصحاب دورك من شاشتك الخاصة، ثم أكّد الاطلاع.',
  seer:'افحص بطاقة لاعب آخر، أو بطاقتين من الوسط، من شاشتك الخاصة.',
  robber:'اختر لاعبًا لتبدّل بطاقتك معه دون كشفها.',
  troublemaker:'اختر لاعبين آخرين لتبدّل بطاقتيهما دون كشفهما.',
  drunk:'اختر بطاقة من الوسط لتستبدلها ببطاقتك دون كشفها.',
  insomniac:'افتح شاشتك الخاصة، واطّلع على بطاقتك ثم أكّد القراءة.',
  doppelganger:'اختر لاعبًا آخر لتنسخ دوره، وتبقى بطاقته معه.',
};

/** Public role schedule only: never accepts a player, a dealt card or an investigation result. */
export function jarimahTurnPresentation(step:JarimahRole|'copiedAction'|null,names:JarimahNames){
  if(!step)return {title:'القرية تنتظر',story:'تستكمل الليلة أسرارها… تابع من شاشتك الخاصة.',narration:''};
  if(step==='copiedAction')return {title:'حان دور الشخصية المنسوخة',story:'دور جديد، وقدرة جديدة… نفّذها بسرّية.',narration:'حان دور الشخصية المنسوخة. نفّذ قدرتك الجديدة من شاشتك الخاصة.'};
  const title='حان دور '+names[step],story=stories[step];
  return {title,story,narration:[title,story,instructions[step]??'تابع تعليمات شاشتك الخاصة.'].join('. ')};
}
