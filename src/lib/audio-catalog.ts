import type {GameId} from './types';
import {JARIMAH_ROLES} from './jarimah-roles';

export const MAX_AUDIO_BYTES=2*1024*1024;
export const MAX_AUDIO_SECONDS=90;
export type AudioScope='global'|GameId;
export type AudioKind='effect'|'narration'|'ambience';
export interface AudioClipConfig {assetId?:string;enabled:boolean;volume:number;script?:string;fileName?:string;}
export type AudioLibrary=Partial<Record<string,AudioClipConfig>>;
export interface AudioSlot {key:string;scope:AudioScope;kind:AudioKind;label:string;script:string;description:string;}
export const AUDIO_SCOPES:Record<AudioScope,string>={global:'أصوات مشتركة',letters:'حروف وألوف',quiz:'تحدّي سمرة',crime:'مافيا',live:'لمحة',jarimah:'لغز منتصف الليل',words:'ولا كلمة',hive:'خلية+',salfa:'برا السالفة',guess:'تحدي الصور'};
const cues={
  tap:['ضغط الأزرار','نقرة خفيفة قصيرة بلا كلام.'],bell:['جرس الإجابة','رنة جرس واضحة وقصيرة.'],bellOpen:['فتح الجرس','الجرس مفتوح، مين يسبق؟'],question:['ظهور السؤال','السؤال عليكم… ركّزوا!'],correct:['إجابة صحيحة','صح عليكم!'],reveal:['كشف الإجابة','وهذي هي الإجابة.'],next:['الدور التالي','جاهزين للتحدّي اللي بعده؟'],night:['حلول الليل','حلّ الليل… وبدأت الحكاية.'],dawn:['بداية النهار','طلع النهار… وش صار في الليل؟'],vote:['بداية التصويت','حان وقت القرار. صوّتوا الآن.'],finish:['الفوز ونهاية المباراة','مبروك للفائزين! ولمّتنا تحلى فيكم.'],tick:['اقتراب انتهاء الوقت','نبضة قصيرة لتنبيه الوقت، بلا كلام.'],wrong:['إجابة غير صحيحة','مو هذي الإجابة… الجاية لكم!'],introHive:['مقدمة خلية+','خلية بلس! اختاروا خليّتكم، وخلّوا التحدّي يبدأ.'],hiveClaim:['كسب خلية','الخلية لكم!'],introLetters:['مقدمة حروف وألوف','حروف وألوف! الحرف عليكم، والفوز لفريقكم.'],introQuiz:['مقدمة تحدّي سمرة','تحدّي سمرة! اختاروا فئاتكم، وتحدّوا معلوماتكم.'],introLive:['مقدمة لمحة','لمحة! سرعة بديهة، وإجابة في وقتها.'],introWords:['مقدمة ولا كلمة','ولا كلمة! خلّوا تمثيلكم يتكلم.'],introMafia:['مقدمة مافيا','المدينة هادئة… لكن بينكم مافيا.'],introSalfa:['مقدمة برا السالفة','برا السالفة! الكل يعرف السالفة إلا واحد… اسألوا، وخلّوا الشك يبدأ.'],introGuess:['مقدمة تحدي الصور','تحدي الصور! صورة سرّية، وسؤال ذكي… مين يكشفها أول؟'],introNight:['مقدمة لغز منتصف الليل','لغز منتصف الليل ليلة واحدة، وأسرار كثيرة… خلّوا الحكاية تبدأ.'],cardTurn:['فتح بطاقة سرية','حركة بطاقة قصيرة بلا كلام؛ لا تذكر اسم الدور.'],curtain:['فتح مشهد','حركة ستار قصيرة بلا كلام.'],boardReady:['جاهزية اللوحة','اللوحة جاهزة… والتحدّي لكم.'],roleReveal:['ظهور معلومة خاصة','لمعة صوتية قصيرة بلا كلام؛ لا تكشف النتيجة.'],roleSwap:['تبديل بطاقة','مؤثر تبديل قصير بلا كلام؛ لا تذكر البطاقات.'],roleTurn:['انتقال الدور الليلي','انتقال هادئ قصير بلا كلام.'],investigate:['نتيجة التحقيق','مؤثر اكتشاف قصير بلا كلام؛ لا تقرأ النتيجة.'],elimination:['خروج لاعب','مؤثر حسم قصير، بلا أسماء أو أدوار.'],eliminate:['خروج لاعب في مافيا','مؤثر حسم قصير، بلا أسماء أو أدوار.'],
} as const;
type Cue=keyof typeof cues;
const perGame:Record<GameId,readonly Cue[]>={
  letters:['finish','correct','wrong','question','reveal','bell','bellOpen','boardReady','introLetters','tick'],
  quiz:['finish','correct','wrong','question','reveal','next','bell','bellOpen','boardReady','cardTurn','introQuiz','tick'],
  crime:['finish','night','dawn','vote','cardTurn','investigate','eliminate','introMafia'],
  live:['finish','correct','wrong','question','reveal','next','introLive','tick'],
  jarimah:['finish','night','dawn','vote','cardTurn','roleReveal','roleSwap','roleTurn','investigate','elimination','introNight'],
  words:['finish','correct','wrong','next','cardTurn','curtain','introWords','tick'],
  hive:['finish','question','hiveClaim','wrong','cardTurn','introHive','tick'],
  salfa:['finish','next','question','reveal','vote','roleReveal','introSalfa'],
  guess:['finish','next','roleReveal','introGuess'],
};
export const SPOKEN_CUES=new Set<string>(['bellOpen','question','correct','reveal','next','night','dawn','vote','finish','wrong','hiveClaim','boardReady',...Object.keys(cues).filter(key=>key.startsWith('intro'))]);
const effect=(scope:AudioScope,cue:Cue):AudioSlot=>({key:scope+'.'+cue,scope,kind:SPOKEN_CUES.has(cue)?'narration':'effect',label:cues[cue][0],script:cues[cue][1],description:scope==='global'?'يُستخدم في الألعاب التي لم يُخصّص لها تسجيل مستقل.':'يستبدل الصوت المشترك في هذه اللعبة وحدها.'});
const narration=(scope:'crime'|'jarimah',slot:string,label:string,script:string,description='إلقاء عام على جهاز المضيف، دون أسماء لاعبين أو معلومات سرية.'):AudioSlot=>({key:scope+'.narration.'+slot,scope,kind:'narration',label,script,description});
const roleScripts:Record<typeof JARIMAH_ROLES[number]['id'],string>={
  wolf:'حان دور المجرم. استيقظوا بهدوء، وتعرّفوا على بعضكم من شاشاتكم الخاصة، ثم أكّدوا الاطلاع.',
  minion:'حان دور الشريك. أصحاب السرّ يظهرون لك وحدك. اطّلع على شاشتك، ثم أكّد الاطلاع.',
  mason:'حان دور الحليف. قد لا تكون وحدك في هذه الليلة. تعرّف على أصحاب دورك، ثم أكّد الاطلاع.',
  seer:'حان دور المحقّق. في هدوء القرية، دليل واحد قد يكشف الحكاية. افحص بطاقة لاعب آخر، أو بطاقتين من الوسط، بسرّية.',
  robber:'حان دور السارق. بطاقة تتبدّل، وحكايتك قد تتغيّر. اختر لاعبًا لتبدّل بطاقتك معه، دون أن ترى البطاقة.',
  troublemaker:'حان دور العابث. حركة صغيرة تغيّر وجه الليلة. اختر لاعبين آخرين لتبدّل بطاقتيهما، دون كشفهما.',
  insomniac:'حان دور المصحصح. قبل أن يطلع الفجر، تأكّد من بطاقتك الآن، ثم أخفها.',
  hunter:'أنت المنتقم. تنام هذه الليلة. وإذا خرجت وأنت تحمل هذه البطاقة، تختار لاعبًا يخرج معك.',
  villager:'أنت المواطن. تنام هذه الليلة. وفي النهار، استمع للروايات وصوّت على المشتبه به.',
  tanner:'أنت المستفز. تنام هذه الليلة. وفي النقاش، حاول أن تجعل الآخرين يصوّتون عليك؛ فخروجك ببطاقتك هو فوزك.',
  doppelganger:'حان دور المتقمّص. شخصية جديدة تنتظرك. اختر لاعبًا لتنسخ دوره، وتظل بطاقته معه.',
};
export const AUDIO_SLOTS:readonly AudioSlot[]=[
  ...(Object.keys(cues) as Cue[]).map(cue=>effect('global',cue)),
  ...Object.entries(perGame).flatMap(([scope,items])=>items.map(cue=>effect(scope as GameId,cue))),
  {key:'global.rain',scope:'global',kind:'ambience',label:'خلفية المطر',script:'مطر هادئ متصل، بلا كلام. اجعل البداية والنهاية متوافقتين للتكرار.',description:'خلفية متكررة في مافيا ولغز منتصف الليل؛ رفع ملف يستبدل المطر والرعد المولّدين.'},
  narration('crime','reveal','توزيع البطاقات','كل واحد يطّلع على بطاقته بسرّية، ويحفظ دوره، ثم يخفي البطاقة.'),
  narration('crime','night','بداية الليل','حلّ الليل. أغلقوا أعينكم. أصحاب الأدوار ينفّذون حركاتهم من شاشاتهم الخاصة، ثم يؤكّدونها.'),
  narration('crime','mafia','دور المافيا','حان دور المافيا. اختاروا ضحيّتكم بسرّية، ثم أكّدوا الاختيار.','نص مرجعي للدور؛ لا يُبث عند فتح بطاقة اللاعب كي لا يكشف هويته.'),
  narration('crime','doctor','دور الطبيب','حان دور الطبيب. اختر الشخص الذي تريد حمايته هذه الليلة، ثم أكّد اختيارك.','نص مرجعي للدور؛ لا يُبث عند فتح بطاقة اللاعب كي لا يكشف هويته.'),
  narration('crime','detective','دور المحقّق','حان دور المحقّق. اختر لاعبًا للتحقيق في هويته، واقرأ النتيجة وحدك.','نص مرجعي للدور؛ لا يُبث عند فتح بطاقة اللاعب كي لا يكشف هويته.'),
  narration('crime','citizen','دور المواطن','أنت مواطن. تنام في الليل، وتبحث مع أهل المدينة عن المافيا في النهار.','نص مرجعي للدور؛ لا يُبث عند فتح بطاقة اللاعب كي لا يكشف هويته.'),
  narration('crime','discussion','بداية النقاش','طلع النهار. افتحوا أعينكم، واسمعوا ما حدث. ناقشوا بهدوء، وابحثوا عن المافيا.'),
  narration('crime','vote','التصويت','انتهى النقاش. حان وقت القرار. كل لاعب يثبّت صوته بسرّية.'),
  narration('crime','verdict','نتيجة التصويت','اكتمل التصويت. لنعرف قرار المدينة.'),
  narration('crime','finished','نهاية المباراة','انتهت حكاية المدينة. مبروك للفائزين، ولمّتنا تحلى بالجميع.'),
  ...JARIMAH_ROLES.map(role=>narration('jarimah',role.id,'دور '+role.name,roleScripts[role.id],['hunter','villager','tanner'].includes(role.id)?'نص مرجعي لشخصية نائمة ليلًا؛ لا يُبث أثناء تسليم الجوال كي تبقى الهوية سرّية.':undefined)),
  narration('jarimah','copiedAction','حركة الشخصية المنسوخة','حان دور الشخصية المنسوخة. نفّذ قدرتك الجديدة من شاشتك الخاصة، واحتفظ بسرّك.'),
  narration('jarimah','reveal','توزيع الشخصيات','ليلة واحدة، وأسرار كثيرة. اطّلعوا على بطاقاتكم بسرّية، واحفظوا أدواركم ثم أخفوها.'),
  narration('jarimah','discussion','بداية النقاش','طلع الفجر. افتحوا أعينكم. قد تكون البطاقات تغيّرت… اسألوا، ناقشوا، وابحثوا عن الحقيقة.'),
  narration('jarimah','vote','التصويت','انتهى وقت الحكايات. اختاروا المشتبه به، وثبّتوا أصواتكم بسرّية.'),
  narration('jarimah','shot','حسم المنتقم','بقي قرار أخير قبل كشف الحكاية كاملة. تابعوا النتيجة على الشاشة.'),
  narration('jarimah','finished','نهاية الليلة','انكشفت أسرار الليلة. مبروك للفائزين! والحكاية الجاية تجمعنا.'),
];
const slotKeys=new Set(AUDIO_SLOTS.map(slot=>slot.key));
export function isAudioSlotKey(value:string):boolean{return slotKeys.has(value);}
export function validAudioAssetId(value:unknown):value is string{return typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);}
export function audioAssetUrl(assetId:string):string{return validAudioAssetId(assetId)?'/api/audio?id='+assetId:'';}
export function audioRecordingSheet(library:AudioLibrary={}):string {
  const rows=AUDIO_SLOTS.filter(slot=>slot.kind==='narration'||slot.scope==='global'||slot.key.endsWith('.finish'));
  return ['نصوص تسجيل ألعاب سمرة','سجّل كل موضع في ملف MP3 مستقل، وارفعه إلى موضعه في قسم الصوتيات.','النصوص المرجعية للأدوار الخاصة لا تُبث تلقائيًا عند كشف البطاقات. تغيير النص هنا لا يولّد صوتًا.','إذا غيّرت أسماء الأدوار في الأدمن، عدّل اسم الدور في النص قبل التسجيل.','',...rows.flatMap(slot=>[AUDIO_SCOPES[slot.scope]+' — '+slot.label, 'اسم الملف المقترح: '+slot.key+'.mp3',slot.description,library[slot.key]?.script??slot.script,''])].join('\n');
}
