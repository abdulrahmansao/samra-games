import type {Difficulty} from './types';

export interface WordCard {
  word:string;
  category:string;
  difficulty:Difficulty;
  points:number;
  note?:string;
  /** Older decks include taboo words. They are never sent to players. */
  forbidden?:string[];
}
export type WordCategory = {category:string;counts:Record<Difficulty,number>};
export const wordLevels:Difficulty[]=['easy','medium','hard'];
const points:Record<Difficulty,number>={easy:50,medium:100,hard:150};

const domains: Record<string,Record<Difficulty,string[]>> = {
  'أمثال عربية':{
    easy:['يد واحدة لا تصفق','يداك أوكتا وفوك نفخ','القرد في عين أمه غزال','مدّ رجليك على قد لحافك','الصبر مفتاح الفرج','عصفور في اليد خير من عشرة على الشجرة','العين بصيرة واليد قصيرة','رجع بخفي حنين'],
    medium:['من حفر حفرة لأخيه وقع فيها','الطيور على أشكالها تقع','القشة التي قصمت ظهر البعير','الجار قبل الدار','ضرب عصفورين بحجر واحد','حبل الكذب قصير','إذا كان الكلام من فضة فالسكوت من ذهب','لا تبكِ على اللبن المسكوب'],
    hard:['سبق السيف العذل','وافق شن طبقة','على نفسها جنت براقش','تمخض الجبل فولد فأرًا','الصيف ضيّعت اللبن','أُكلت يوم أُكل الثور الأبيض','كل إناء بما فيه ينضح','تجري الرياح بما لا تشتهي السفن'],
  },
  'خمن اللاعب':{
    easy:['كريستيانو رونالدو','ليونيل ميسي','محمد صلاح','نيمار','سالم الدوسري','كيليان مبابي','مايكل جوردان','محمد علي كلاي'],
    medium:['إيرلينغ هالاند','كريم بنزيما','زين الدين زيدان','رونالدينيو','سامي الجابر','ياسر القحطاني','سيرينا ويليامز','يوسين بولت'],
    hard:['محمد الشلهوب','محمد الدعيع','ماجد عبدالله','روبرتو كارلوس','جيانلويجي بوفون','دييغو مارادونا','مايكل فيلبس','رافاييل نادال'],
  },
  'مواقف يومية':{
    easy:['تصوير سيلفي','حمل صندوق ثقيل','تنظيف الأسنان','البحث عن النظارة','إطفاء شموع الميلاد','نفخ بالون','فتح علبة عالقة','ربط الحذاء'],
    medium:['فتح مظلة في مهب الريح','التزلج لأول مرة','إيقاف سيارة أجرة','حمل صينية أكواب','فك عقدة في سلك','تركيب خيمة','مطاردة قبعة طائرة','اللحاق بالحافلة'],
    hard:['التسلل دون إيقاظ النائم','المشي بحذاءين مختلفين','فتح الباب واليدان مشغولتان','المشي على جليد زلق','إخراج مفتاح من مصرف','تركيب أثاث بلا تعليمات','عبور طريق مزدحم','محاولة التقاط صابونة زلقة'],
  },
  'شخصيات وحكايات':{
    easy:['الرجل العنكبوت','سوبرمان','سندريلا','علاء الدين','طرزان','بينوكيو','باتمان','ربان سفينة'],
    medium:['روبن هود','شيرلوك هولمز','سندباد البحري','رائد فضاء','الساحر على المسرح','زورو','حارس القصر','قرصان بساق خشبية'],
    hard:['دون كيخوته','المحقق كونان','تشارلي تشابلن','الأحدب في برج الأجراس','الملك آرثر','عازف المزمار','فتاة أعواد الثقاب','حكواتي يروي قصة'],
  },
  'مهن وهوايات':{
    easy:['طبيب أسنان','حارس مرمى','حلاق','طباخ','مصور','سائق حافلة','خباز','عازف كمان'],
    medium:['مراقب مرور','نجار','قائد أوركسترا','غواص','بائع آيس كريم','ساعي بريد','متسلق جبال','حكم كرة قدم'],
    hard:['فنّي إصلاح ساعات','مخرج أفلام','مدرّب صقور','مترجم لغة إشارة','صانع فخار','لاعب جمباز','فنّي إضاءة مسرح','مشعوذ بخفة اليد'],
  },
  'أشياء وحيوانات':{
    easy:['بطريق','فيل','سلحفاة','كنغر','مروحة','مقص','ساعة منبّه','قاطرة بخارية'],
    medium:['أخطبوط','طاووس','قنفذ','بندول ساعة','أرجوحة','طائرة ورقية','مضخة هواء','آلة خياطة'],
    hard:['حرباء','عنكبوت ينسج بيته','نحلة ترقص','عجلة دوارة','دمية بخيوط','تمثال يتحرك','روبوت نفدت بطاريته','منظار بحري'],
  },
};
export const defaultWordCards:WordCard[]=Object.entries(domains).flatMap(([category,group])=>
  wordLevels.flatMap(difficulty=>group[difficulty].map(word=>({word,category,difficulty,points:points[difficulty]}))));

const clean=(value:unknown,max:number)=>typeof value==='string'&&value.trim().length<=max?value.trim():'';
function key(value:string){return value.normalize('NFKC').replace(/[\u064B-\u065F\u0670ـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/\s+/g,' ').toLowerCase();}
export function normalizeWordCards(raw:unknown):WordCard[]{
  if(raw===undefined)return defaultWordCards;
  if(!Array.isArray(raw)||!raw.length||raw.length>500)throw new Error('أضف من بطاقة واحدة إلى ٥٠٠ بطاقة للعبة.');
  const used=new Set<string>();
  return raw.map((item,i)=>{
    const word=clean(item?.word,72),category=clean(item?.category,48),difficulty=item?.difficulty as Difficulty;
    if(!word||!category||!wordLevels.includes(difficulty)||!Number.isInteger(item?.points)||item.points<1||item.points>5000){
      throw new Error('راجع العبارة والمجال والمستوى والنقاط في البطاقة '+(i+1).toLocaleString('ar-SA')+'.');
    }
    if(used.has(key(word)))throw new Error('العبارة «'+word+'» مكررة في البطاقات.');
    used.add(key(word));
    return {word,category,difficulty,points:item.points,...(item.note?{note:clean(item.note,240)}:{})};
  });
}
export function wordCatalog(cards?:unknown):WordCategory[]{
  const catalog=new Map<string,WordCategory>();
  for(const card of normalizeWordCards(cards)){
    const entry=catalog.get(card.category)??{category:card.category,counts:{easy:0,medium:0,hard:0}};
    entry.counts[card.difficulty]++;
    catalog.set(card.category,entry);
  }
  return [...catalog.values()];
}
