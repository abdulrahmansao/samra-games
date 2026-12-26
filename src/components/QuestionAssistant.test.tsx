import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import QuestionAssistant from './QuestionAssistant';
import type {AppData} from '@/lib/types';
import {seedData} from '@/lib/seed';
vi.mock('@/lib/question-pdf',()=>({openQuestionPdf:vi.fn(),extractQuestionPages:vi.fn()}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const data:AppData={...seedData,categories:[{id:'general',name:'عامة',enabled:true,icon:'Sparkles',color:'#7654cf'}],questions:[]};
describe('question assistant review and persistence',()=>{
 it('generates editable cards, requires review and retains them after a failed save',async()=>{
   const fetch=vi.fn(async(_url:string,init?:RequestInit)=>Response.json(init?.method==='POST'?{questions:[{question:{id:'new',game:'quiz',categoryId:'general',difficulty:'medium',question:'ما عاصمة السعودية؟',answer:'الرياض',options:['الرياض','جدة','مكة','الدمام'],enabled:true},evidence:''}],excluded:0}:{available:true}));vi.stubGlobal('fetch',fetch);
   const save=vi.fn(async()=>false);render(<QuestionAssistant data={data} pending={false} saveError="" onCommit={save}/>);
   fireEvent.change(screen.getByLabelText('وش موضوع الأسئلة؟'),{target:{value:'عواصم عربية'}});fireEvent.click(screen.getByRole('button',{name:'ولّد الأسئلة'}));
   const question=await screen.findByLabelText('السؤال');expect(save).not.toHaveBeenCalled();
   const button=screen.getByRole('button',{name:/حفظ .* سؤال في البنك/});expect(button).toBeDisabled();
   fireEvent.change(question,{target:{value:'ما عاصمة المملكة العربية السعودية؟'}});
   fireEvent.click(screen.getByLabelText('راجعت الأسئلة المحددة وإجاباتها وأعتمد نشرها.'));fireEvent.click(button);
   await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(screen.getByLabelText('السؤال')).toHaveValue('ما عاصمة المملكة العربية السعودية؟');
   expect(fetch.mock.calls.find(([,init])=>init?.method==='POST')?.[1]?.body).toContain('عواصم عربية');
 });
});
