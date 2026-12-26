import type {Category, Difficulty, Question} from './types';
import {difficultyLabels} from './types';
import {checkLiveOptions, letterMatchesAnswer, questionFieldsSchema} from './platform-validation';
import {deduplicateIncoming, normalizedQuestionText} from './question-duplicates';

export const importGames = {quiz:'تحدّي سمرة', letters:'حروف وألوف', live:'لمحة'} as const;
export type ImportGame = keyof typeof importGames;
export const importColumns = {
  game:'اللعبة', category:'الفئة', difficulty:'المستوى', question:'السؤال', answer:'الإجابة',
  letter:'الحرف', option1:'الخيار الأول', option2:'الخيار الثاني', option3:'الخيار الثالث', option4:'الخيار الرابع',
  source:'المصدر', enabled:'مفعّل', points:'النقاط', explanation:'شرح الإجابة',
} as const;
export type ImportField = keyof typeof importColumns;
export type ImportRow = {id:string; line:number; values:Partial<Record<ImportField,string>>};
export type ImportRowResult = {row:ImportRow; question?:Question; errors:string[]; duplicate?:Question};
const requiredFields:ImportField[] = ['category','difficulty','question','answer'];
const fieldsFor = (game:ImportGame):ImportField[] => [
  'game','category','difficulty','question','answer',
  ...(game==='letters'?['letter'] as const:['option1','option2','option3','option4'] as const),
  'source','enabled',...(game==='quiz'?['points','explanation'] as const:[]),
];

/** Quote every exported cell and neutralize spreadsheet formula prefixes. */
export function csvCell(value:string):string {
  const safe=/^[\s\uFEFF]*[=+\-@]/u.test(value)||/^[\t\r]/.test(value)?"'"+value:value;
  return '"'+safe.replace(/"/g,'""')+'"';
}

export function questionTemplate(game:ImportGame, categoryName:string):string {
  const fields=fieldsFor(game);
  const sample:Partial<Record<ImportField,string>>={
    game:importGames[game],category:categoryName,difficulty:'سهل',question:'ما عاصمة المملكة العربية السعودية؟',
    answer:'الرياض',letter:'ر',option1:'الرياض',option2:'جدة',option3:'مكة',option4:'الدمام',
    source:'مثال للتعبئة — عدّله أو احذفه',enabled:'لا',points:'200',explanation:'',
  };
  return '\uFEFF'+fields.map(f=>csvCell(importColumns[f])).join(',')+'\r\n'+fields.map(f=>csvCell(sample[f]??'')).join(',')+'\r\n';
}

type CsvRow={line:number;cells:string[]};
function delimiterFor(text:string):string {
  let quoted=false;
  const counts=new Map([[',',0],[';',0],['\t',0]]);
  for(let i=0;i<text.length;i++){
    if(text[i]==='"'){if(quoted&&text[i+1]==='"')i++;else quoted=!quoted;}
    else if(!quoted){if(text[i]==='\r'||text[i]==='\n')break;if(counts.has(text[i]))counts.set(text[i],counts.get(text[i])!+1);}
  }
  return [...counts].sort((a,b)=>b[1]-a[1])[0][0];
}

/** RFC-style quoted cells, embedded newlines, UTF-8 BOM, and Excel separators. */
export function parseCsv(input:string):CsvRow[] {
  if(new TextEncoder().encode(input).length>1024*1024)throw new Error('حجم الملف يتجاوز ١ ميجابايت.');
  let text=input.replace(/^\uFEFF/,'');
  if(text.includes('\0'))throw new Error('احفظ الملف بصيغة CSV UTF-8 ثم ارفعه من جديد.');
  const separatorLine=/^sep=([,;\t])\r?\n/i.exec(text);
  const delimiter=separatorLine?.[1]??delimiterFor(text);
  if(separatorLine)text=text.slice(separatorLine[0].length);
  const rows:CsvRow[]=[];
  let cells:string[]=[],value='',quoted=false,closed=false,line=separatorLine?2:1,startLine=line;
  const endCell=()=>{cells.push(value);value='';closed=false;if(cells.length>20)throw new Error('الصف '+startLine+' يحتوي على أعمدة أكثر من القالب.');};
  const endRow=()=>{endCell();if(cells.some(cell=>cell.trim()))rows.push({line:startLine,cells});cells=[];if(rows.length>1001)throw new Error('الحد الأقصى ١٠٠٠ سؤال في الملف.');};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c==='"'){if(text[i+1]==='"'){value+='"';i++;}else {quoted=false;closed=true;}}
      else if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;value+='\n';line++;}
      else value+=c;
      continue;
    }
    if(c===delimiter){endCell();continue;}
    if(c==='\r'||c==='\n'){endRow();if(c==='\r'&&text[i+1]==='\n')i++;line++;startLine=line;continue;}
    if(closed){if(c===' ')continue;throw new Error('الصف '+line+': يوجد نص بعد علامة الاقتباس المغلقة.');}
    if(c==='"'){if(value!=='')throw new Error('الصف '+line+': ضع النص المحتوي على اقتباس داخل علامتي اقتباس.');quoted=true;}
    else value+=c;
  }
  if(quoted)throw new Error('الصف '+startLine+': علامة اقتباس غير مغلقة.');
  if(value||cells.length||closed)endRow();
  return rows;
}

export function parseQuestionCsv(input:string):ImportRow[] {
  const rows=parseCsv(input);
  if(rows.length<2)throw new Error('الملف يحتاج عناوين الأعمدة وصف سؤال واحد على الأقل.');
  const aliases=new Map<string,ImportField>();
  for(const [field,label] of Object.entries(importColumns)){
    aliases.set(normalizedQuestionText(label),field as ImportField);
    aliases.set(field.toLowerCase(),field as ImportField);
  }
  aliases.set('categoryid','category');aliases.set('مفعل','enabled');
  const columns=rows[0].cells.map(label=>aliases.get(normalizedQuestionText(label)));
  const invalid=columns.findIndex(c=>!c);
  if(invalid!==-1)throw new Error('عنوان العمود «'+rows[0].cells[invalid]+'» غير معروف. استخدم عناوين القالب دون تغيير.');
  if(new Set(columns).size!==columns.length)throw new Error('يوجد عنوان عمود مكرر.');
  for(const field of requiredFields)if(!columns.includes(field))throw new Error('عمود «'+importColumns[field]+'» مطلوب.');
  return rows.slice(1).map((row,index)=>{
    if(row.cells.length!==columns.length)throw new Error('الصف '+row.line+': عدد الأعمدة لا يطابق العناوين.');
    const values:ImportRow['values']={};
    columns.forEach((field,i)=>{values[field!]=row.cells[i].trim();});
    return {id:'import-'+crypto.randomUUID(),line:row.line,values};
  });
}

function normalizeDigits(value:string):string {
  return value.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
}

export function validateImportRow(row:ImportRow,game:ImportGame,categories:Category[]):ImportRowResult {
  const v=row.values,errors:string[]=[];
  const categoryText=normalizedQuestionText(v.category??'');
  const categoryMatches=categories.filter(c=>c.id===v.category||normalizedQuestionText(c.name)===categoryText);
  if(categoryMatches.length!==1)errors.push(categoryMatches.length?'اسم الفئة ملتبس؛ اختر معرّف الفئة.':'اختر اسم فئة موجودة في المنصة.');
  const gameValue=normalizedQuestionText(v.game??'');
  if(gameValue&&gameValue!==game&&gameValue!==normalizedQuestionText(importGames[game]))errors.push('هذا الصف لا يخص اللعبة المختارة.');
  const difficulty=(Object.keys(difficultyLabels) as Difficulty[]).find(level=>v.difficulty===level||normalizedQuestionText(v.difficulty??'')===normalizedQuestionText(difficultyLabels[level]));
  if(!difficulty)errors.push('المستوى يجب أن يكون سهل أو متوسط أو صعب.');
  const enabledValue=normalizedQuestionText(v.enabled??'');
  const yes=['نعم','true','1','مفعل'],no=['','لا','false','0','معطل'];
  if(!yes.includes(enabledValue)&&!no.includes(enabledValue))errors.push('حقل مفعّل يقبل نعم أو لا.');
  const options=[v.option1??'',v.option2??'',v.option3??'',v.option4??''];
  let answer=v.answer??'';
  let checkedOptions:string[]|undefined;
  if(game==='live'||options.some(Boolean)){
    if(game==='letters')errors.push('قالب الحروف لا يستخدم خيارات الإجابة.');
    else {const result=checkLiveOptions(options,answer);if(result.error)errors.push(result.error);else {checkedOptions=result.choices;answer=result.correct!;}}
  }
  if(game==='letters'&&(!v.letter||!/^[ابتثجحخدذرزسشصضطظعغفقكلمنهوي]$/.test(normalizedQuestionText(v.letter))||!letterMatchesAnswer(v.letter,answer)))errors.push('اختر حرفًا واحدًا تبدأ به الإجابة؛ يُسمح بأل التعريف.');
  const points=v.points?Number(normalizeDigits(v.points)):undefined;
  if(game!=='quiz'&&(v.points||v.explanation))errors.push('النقاط وشرح الإجابة مخصصان لقالب تحدّي سمرة.');
  const candidate={id:row.id,game,categoryId:categoryMatches[0]?.id??'',difficulty:difficulty??'easy',
    question:v.question??'',answer,enabled:yes.includes(enabledValue),
    ...(game==='letters'?{letter:v.letter}:{}),...(checkedOptions?{options:checkedOptions}:{}),
    ...(v.source?{source:v.source}:{}),...(points!==undefined?{points}:{}),...(v.explanation?{explanation:v.explanation}:{}),
  };
  const checked=questionFieldsSchema.safeParse(candidate);
  if(!checked.success)for(const issue of checked.error.issues){
    const field=issue.path[0] as ImportField;
    errors.push((importColumns[field]??'الحقل')+': '+(/[ء-ي]/.test(issue.message)?issue.message:'راجع القيمة والطول المطلوب.'));
  }
  return {row,errors:[...new Set(errors)],...(!errors.length&&checked.success?{question:checked.data as Question}:{})};
}

export function reviewQuestionImport(rows:ImportRow[],game:ImportGame,categories:Category[],existing:Question[]):ImportRowResult[] {
  const reviewed=rows.map(row=>validateImportRow(row,game,categories));
  const valid=reviewed.flatMap(item=>item.question?[item.question]:[]);
  const {duplicates}=deduplicateIncoming(existing,valid);
  const duplicateById=new Map(duplicates.map(item=>[item.incoming.id,item.existing]));
  return reviewed.map(item=>({...item,duplicate:duplicateById.get(item.row.id)}));
}
