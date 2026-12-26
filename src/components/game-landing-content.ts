import {Fingerprint,Grid2X2,Hand,Hexagon,MessageCircle,Moon,Search,Type,Zap} from 'lucide-react';
import type {GameId} from '@/lib/types';

// Short editorial accents complement the owner's title, description and guide.
// They describe the experience; configurable game rules remain in the existing guide.
export const landingIdentity = {
  letters:{icon:Type,hook:'كل حرف يقرّبكم للفوز.',caption:'الحرف عليكم… والطريق لفريقكم',tags:['حروف وأسئلة','منافسة فريقين','خلايا مترابطة']},
  quiz:{icon:Grid2X2,hook:'اختاروا التحدّي… وارفعوا الرصيد.',caption:'كل سؤال، فرصة تقلب النتيجة',tags:['فئات متنوعة','بطاقات مساعدة','تنافس بالنقاط']},
  crime:{icon:Fingerprint,hook:'الكل مشتبه فيه… حتى يثبت العكس.',caption:'ثق بحدسك. وراقب اللي حولك.',tags:['أدوار سرّية','نقاش وتصويت','خداع واستنتاج']},
  live:{icon:Zap,hook:'ثانية تفرق. وإجابة تقلب النتيجة.',caption:'السؤال واحد… والسرعة تفرق',tags:['جواب من الجوال','سؤال للجميع','سرعة ودقة']},
  jarimah:{icon:Moon,hook:'ناموا على دور… واصحوا على لغز.',caption:'في هالليلة، كل بطاقة لها حكاية',tags:['ليلة واحدة','بطاقات تتبدّل','تصويت أخير']},
  words:{icon:Hand,hook:'خلّ حركاتك تقول كل شيء.',caption:'مثّلها… بس ولا كلمة!',tags:['تمثيل وتخمين','بطاقة سرّية','ضحك مع الفريق']},
  hive:{icon:Hexagon,hook:'خلية وراء خلية… تكبر حكاية الفوز.',caption:'فكّروا بالسؤال، وخطّطوا للخلية',tags:['أسئلة بنقاط','بطاقات مساعدة','تخطيط ومنافسة']},
  salfa:{icon:MessageCircle,hook:'كلنا فاهمين السالفة… صح؟',caption:'السؤال بسيط. الشك مو بسيط.',tags:['أسئلة ذكية','سوالف وشكوك','كشف المختلف']},
  guess:{icon:Search,hook:'اسأل صح… واكشفها قبل خصمك.',caption:'صورتك سرّك. وسؤالك مفتاحك.',tags:['واحد ضد واحد','صور وتخمين','أسئلة بنعم أو لا']},
} satisfies Record<GameId,{icon:typeof Type;hook:string;caption:string;tags:string[]}>;
