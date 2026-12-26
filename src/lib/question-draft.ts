import type {Category, Difficulty, Question} from './types';
import {arabicNumber,difficultyLabels} from './types';

export interface DraftBrief {game:Question['game'];categoryId:string;difficulty:Difficulty;count:number;letter:string;choices:boolean}
const games={letters:'حروف وألوف',quiz:'تحدّي سمرة',live:'لمحة'};

export function questionBrief(brief:DraftBrief,category:Category,existing:Question[]){
  const rows=existing.filter(q=>q.game===brief.game&&q.categoryId===brief.categoryId&&q.difficulty===brief.difficulty);
  const sample=rows.filter(q=>brief.game!=='letters'||q.letter===brief.letter).slice(0,12).map(q=>'• '+q.question.slice(0,180));
  const multiple=brief.game==='live'||brief.game==='quiz'&&brief.choices;
  const example={game:brief.game,categoryId:category.id,difficulty:brief.difficulty,question:'نص السؤال',answer:'الإجابة الصحيحة',
    ...(multiple?{options:['الإجابة الصحيحة','بديل أول','بديل ثانٍ','بديل ثالث']}:{}),
    ...(brief.game==='letters'?{letter:brief.letter}:{}),source:'رابط مصدر إن وجد'};
  const lines=[`اكتب ${arabicNumber(brief.count)} أسئلة عربية أصلية للعبة «${games[brief.game]}»، في «${category.name}» وعلى المستوى ${difficultyLabels[brief.difficulty]}.`,
    'استخدم معلومات ثابتة، وصياغة محددة لها إجابة واحدة. تجنّب الألغاز الملتبسة والتكرار وإعادة صياغة سؤال موجود.',
    'لا تخترع مصدرًا. استخدم مصدرًا موثوقًا إن عرفته، واترك حقل المصدر فارغًا إذا لم تتحقق منه.'];
  if(brief.game==='letters')lines.push(`يجب أن تبدأ الإجابة بالحرف «${brief.letter}»، دون حساب «ال» التعريف. لا تكشف الإجابة في السؤال.`);
  if(multiple)lines.push('أرفق أربعة خيارات مختلفة، فيها ثلاثة بدائل معقولة. طابق نص الإجابة الصحيحة مع أحد الخيارات.');
  if(sample.length)lines.push('أمثلة موجودة في البنك يجب تجنّب تكرارها:',...sample);
  lines.push('أعد مصفوفة JSON فقط وفق المثال التالي. لا ترسل معرّفًا للسؤال.',JSON.stringify([example]));
  return lines.join('\n');
}

/** The reviewer can paste just question/answer/options without manually adding context fields. */
export function applyBrief(raw:unknown,brief:DraftBrief){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('يجب أن يكون السؤال كائنًا يتضمن نص السؤال والإجابة.');
  const item=raw as Record<string,unknown>;
  const context:Record<string,string>={game:brief.game,categoryId:brief.categoryId,difficulty:brief.difficulty};
  if(brief.game==='letters')context.letter=brief.letter;
  for(const [key,value] of Object.entries(context)){
    if(item[key]!==undefined&&item[key]!==value)throw new Error('بيانات السؤال لا تخص اللعبة أو الفئة أو المستوى أو الحرف المحدد.');
  }
  const needsChoices=brief.game==='live'||brief.game==='quiz'&&brief.choices;
  if(needsChoices&&!Array.isArray(item.options))throw new Error('أضف أربعة خيارات لهذا السؤال.');
  if(!needsChoices&&item.options!==undefined)throw new Error('هذا الطلب مخصص لأسئلة بلا خيارات.');
  return {...item,...context};
}
