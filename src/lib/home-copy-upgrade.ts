import {contentTextDefaults,type ContentTextKey} from './site-content';
import type {SiteSettings} from './types';
const previous:Partial<Record<ContentTextKey,string>>={
  featuresEyebrow:'كل التفاصيل تخدم اللمّة',featuresTitle:'أنتم تجمعوا،',featuresTitleAccent:'والجوّ علينا.',
  featuresIntro:'من أول رمز غرفة لآخر صيحة فوز… تفاصيل تقرّبكم من اللعب وتخلّي اللمّة أحلى.',
  featureScreenTitle:'شاشة تجمعكم، وسرّك عندك.',featureScreenText:'اعرضوا الأسئلة والنتائج على الشاشة، وخَلّوا الأدوار والبطاقات السرّية في جوالات أصحابها.',
  featurePhonesTitle:'جوالك، ورقتك الرابحة.',featurePhonesText:'ادخل برمز الغرفة، وجاوب أو اكشف دورك من جوالك حسب اللعبة.',
  featureVarietyTitle:'لكل لمّة، لعبة.',featureVarietyText:'معلومات، تمثيل، تخمين وأدوار خفيّة… بدّلوا الجو وأنتم مجتمعين.',
  featureControlTitle:'اللعب على جوّكم.',featureControlText:'اضبطوا الجولات والوقت وخيارات اللعبة، وخلّوا التحدّي على مقاسكم.',
  featureScoreTitle:'الفوز له طعم.',featureScoreText:'تابعوا النقاط والنتائج، وشوفوا مين يحسمها في آخر جولة.',
  subscriptionFaq3Answer:'لا، ما فيه تجديد تلقائي ولا خصم تلقائي. التجربة المجانية مرة لكل حساب: مباراة لكل لعبة، وثلاث مباريات لمافيا ولغز منتصف الليل، خلال ١٢ ساعة.',
  howTitle:"ثلاث خطوات، وتبدأ الحكاية",
  howStep1Title:"اختاروا اللعبة",
  howStep1Text:"حروف، معلومات، أو ليلة مليانة غموض.",
  howStep2Title:"جهّزوا اللمّة",
  howStep2Text:"سمّوا فرقكم واضبطوا الجولة على مزاجكم.",
  howStep3Title:"خذوا جوّكم",
  howStep3Text:"المقدّم يدير اللعب، والكل يدخل التحدّي.",
  homeFaqTitle:"قبل ما تبدأ اللمّة",
  homeFaqIntro:"أسئلة على بالك، وإجابات تختصر عليك.",
  homeFaq1Question:"كيف نعرض اللعبة على التلفزيون؟",
  homeFaq1Answer:"من داخل الجلسة افتح خيار بث الشاشة، ثم اربط صفحة العرض بمتصفح التلفزيون باستخدام رمز الربط. وتقدر تستخدم Cast أو AirPlay إذا كان جهازك يدعمهما. اعرض الشاشة العامة وحدها، وخَلّ الأدوار السرّية وأدوات المضيف على جواله.",
  homeFaq2Question:"نحتاج ننزّل تطبيق؟",
  homeFaq2Answer:"ما تحتاجون تنزيل. افتحوا سمرة من المتصفح على الجوال أو التابلت أو الكمبيوتر، واختاروا لعبتكم. ولأفضل تجربة، استخدموا متصفحًا محدّثًا.",
  homeFaq3Question:"كم شخص يقدر يشارك؟",
  homeFaq3Answer:"يعتمد على اللعبة وطريقة اللعب. تلقون عدد اللاعبين أو الفرق على بطاقة كل لعبة، وتفاصيل الخيارات في شرحها قبل البداية.",
  homeFaq4Question:"كل لاعب يحتاج جوال لحاله؟",
  homeFaq4Answer:"حسب اللعبة والنمط اللي تختارونه. فيه ألعاب يقودها المضيف من شاشة واحدة، وألعاب يشارك فيها كل لاعب بجواله، وبعضها يتيح تمرير جهاز بين اللاعبين. اختاروا النمط من إعدادات اللعبة، وانتبهوا لخصوصية البطاقات والأدوار السرّية.",
  homeFaq5Question:"نقدر نلعب بدون إنترنت؟",
  homeFaq5Answer:"تحتاجون اتصالًا بالإنترنت للدخول وإنشاء الغرف ومزامنة اللعب وحفظ الجلسات. إذا انقطع الاتصال، ارجعوا إلى نفس الجلسة بعد عودته؛ لا تنشئون غرفة جديدة لمجرد تأخر التحديث.",
  homeFaq6Question:"نقدر نجرّب سمرة مجانًا؟",
  homeFaq6Answer:"أكيد، فيه تجربة مرة واحدة لكل حساب خلال المدة الموضّحة في صفحة الباقات: مباراة لكل لعبة، وثلاث مباريات لمافيا ولغز منتصف الليل. بعد التجربة تختارون الباقة اللي تناسبكم، بدون تجديد تلقائي.",
  homeFaq7Question:"وش الألعاب المناسبة للّمة العائلية؟",
  homeFaq7Answer:"تلقون تحديات معلومات وحروف وتمثيل وتخمين تناسب أجواء مختلفة. راجعوا وصف اللعبة وشرحها، واختاروا الفئات والمحتوى المناسب لأعمار المشاركين. ألعاب الغموض والأدوار الخفية تحتاج اختيارًا يناسب مجموعتكم.",
};
export function upgradeHomeCopy(settings:SiteSettings):SiteSettings{
  const next={...settings};
  for(const key of Object.keys(previous) as ContentTextKey[])if(next[key]===previous[key])next[key]=contentTextDefaults[key];
  const recent:Partial<Record<ContentTextKey,string>>={"howStep2Title":"خلّوا اللمّة تدخل","howStep2Text":"امسحوا باركود الجلسة أو اكتبوا رمزها. كل واحد يدخل باسمه، واللعبة تجمعكم.","howStep3Title":"والحين… ورّونا لعبكم","howStep3Text":"جاوبوا، خمّنوا وتنافسوا. السؤال والنتيجة على الشاشة، وكل سر يبقى عند صاحبه."};
  for(const key of Object.keys(recent) as ContentTextKey[])if(next[key]===recent[key])next[key]=contentTextDefaults[key];
  return next;
}
