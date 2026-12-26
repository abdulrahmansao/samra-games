import {describe,expect,it} from 'vitest';
import {assistantInputSchema,reviewGenerated,type AssistantInput} from './question-assistant';
const input:AssistantInput={brief:{game:'quiz',categoryId:'cat',difficulty:'easy',count:10,letter:'أ',choices:false},mode:'text',topic:'',content:'تقع مدينة الرياض في المملكة العربية السعودية، وهي عاصمة المملكة ومركزها الإداري.',sourceName:'كتاب'};
const item={question:'ما عاصمة المملكة العربية السعودية؟',answer:'الرياض',options:[],evidence:input.content};
describe('generated drafts validation',()=>{
  it('keeps only sourced distinct questions and fixes their trusted context',()=>{
    const r=reviewGenerated({questions:[item,item,{...item,question:'سؤال مخترع',evidence:'معلومة غير موجودة في المصدر إطلاقًا'}]},input,[]);
    expect(r.questions).toHaveLength(1);expect(r.excluded).toBe(2);expect(r.questions[0].question).toMatchObject({game:'quiz',categoryId:'cat',enabled:true});expect(r.questions[0].evidence).toBe(input.content);
  });
  it('rejects wrong letters, misleading options and model-owned IDs',()=>{
    const letters={...input,brief:{...input.brief,game:'letters' as const,letter:'ب'}};
    expect(reviewGenerated({questions:[item]},letters,[]).questions).toHaveLength(0);
    expect(reviewGenerated({questions:[{...item,options:['الرياض','الرياض','مكة','جدة']}]},{...input,brief:{...input.brief,choices:true}},[]).questions).toHaveLength(0);
    expect(()=>reviewGenerated({questions:[{...item,id:'admin'}]},input,[])).toThrow();
  });
  it('deduplicates against saved bank and labels topic output as unverified',()=>{
    const result=reviewGenerated({questions:[item]},{...input,mode:'topic'},[]);
    expect(result.questions[0].question.source).toContain('تحتاج تحققًا');
    expect(result.questions[0].evidence).toBe('');expect(reviewGenerated({questions:[item]},input,result.questions.map(r=>r.question)).questions).toEqual([]);
  });
  it('bounds requests and requires content rather than trusting filenames',()=>{
    expect(assistantInputSchema.safeParse({...input,content:'',sourceName:'book.pdf',mode:'pdf'}).success).toBe(false);
    expect(assistantInputSchema.safeParse({...input,brief:{...input.brief,count:21}}).success).toBe(false);
    expect(assistantInputSchema.safeParse({...input,content:'أ'.repeat(60001)}).success).toBe(false);
    expect(assistantInputSchema.safeParse({...input,mode:'topic',topic:'عواصم العالم',content:''}).success).toBe(true);
  });
});
