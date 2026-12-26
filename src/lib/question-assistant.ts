import {z} from 'zod';
import {questionFieldsSchema,checkLiveOptions,letterMatchesAnswer} from './platform-validation';
import {deduplicateIncoming} from './question-duplicates';
import type {Question} from './types';

export const assistantInputSchema=z.object({
  brief:z.object({game:z.enum(['quiz','letters','live']),categoryId:z.string().min(1).max(100),difficulty:z.enum(['easy','medium','hard']),count:z.number().int().min(1).max(20),letter:z.string().regex(/^[اأبتثجحخدذرزسشصضطظعغفقكلمنهوي]$/),choices:z.boolean()}).strict(),
  mode:z.enum(['topic','text','pdf']),topic:z.string().trim().max(1200),content:z.string().max(60000),sourceName:z.string().trim().max(160),
}).strict().superRefine((v,ctx)=>{if(v.mode==='topic'?v.topic.length<3:v.content.trim().length<100)ctx.addIssue({code:'custom',message:v.mode==='topic'?'اكتب موضوعًا واضحًا للأسئلة.':'أضف نصًا قابلًا للقراءة لا يقل عن ١٠٠ حرف.'});});
export type AssistantInput=z.infer<typeof assistantInputSchema>;
export type GeneratedQuestion={question:Question;evidence:string};
const generatedSchema=z.object({questions:z.array(z.object({question:z.string().min(1).max(1000),answer:z.string().min(1).max(500),options:z.array(z.string().min(1).max(500)).max(4),evidence:z.string().max(450)}).strict()).max(20)}).strict();
const canonical=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim();
/** The model never controls IDs, game/category, enabled state or provenance. */
export function reviewGenerated(raw:unknown,input:AssistantInput,existing:Question[]){
  const parsed=generatedSchema.safeParse(raw);if(!parsed.success)throw new Error('رد المساعد غير مكتمل. جرّب عددًا أقل أو مصدرًا أوضح.');
  const multiple=input.brief.game==='live'||input.brief.game==='quiz'&&input.brief.choices;
  const rows:GeneratedQuestion[]=[];let invalid=0;
  for(const item of parsed.data.questions.slice(0,input.brief.count)){
    const evidence=canonical(item.evidence),source=canonical(input.content);
    if(input.mode!=='topic'&&(evidence.length<16||!source.includes(evidence))){invalid++;continue;}
    const checked=multiple?checkLiveOptions(item.options,item.answer):{};
    if(checked.error||(!multiple&&item.options.length)||(input.brief.game==='letters'&&!letterMatchesAnswer(input.brief.letter,item.answer))){invalid++;continue;}
    const row=questionFieldsSchema.safeParse({id:crypto.randomUUID(),game:input.brief.game,categoryId:input.brief.categoryId,difficulty:input.brief.difficulty,
      question:item.question,answer:checked.correct??item.answer,enabled:true,
      ...(multiple?{options:checked.choices}:{}),...(input.brief.game==='letters'?{letter:input.brief.letter}:{}),
      source:input.mode==='topic'?'مسودة مساعد الأسئلة · تحتاج تحققًا من المصدر':`${input.sourceName||'محتوى الأدمن'} · ${evidence}`});
    if(!row.success){invalid++;continue;}rows.push({question:row.data as Question,evidence:input.mode==='topic'?'':evidence});
  }
  const dedup=deduplicateIncoming(existing,rows.map(row=>row.question));
  const ids=new Set(dedup.accepted.map(row=>row.id));
  return {questions:rows.filter(row=>ids.has(row.question.id)),excluded:invalid+dedup.duplicates.length};
}
