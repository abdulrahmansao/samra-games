import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import AdminPanel from './AdminPanel';
import QuestionImportWizard from './QuestionImportWizard';
import {questionTemplate} from '@/lib/question-import';
import type {AppData,Question} from '@/lib/types';

afterEach(cleanup);
const data:AppData={
  settings:{siteName:'ألعاب سمرة',tagline:'',heroTitle:'ألعاب',heroSubtitle:'',footerText:'',logoText:'س',logoUrl:'',primaryColor:'#7654cf',defaultDark:false,soundEnabled:true},
  categories:[{id:'general',name:'معلومات عامة',icon:'BookOpen',color:'#7654cf',enabled:true}],
  games:[{id:'quiz',engine:'quiz',title:'تحدّي سمرة',description:'',enabled:true,badge:'',players:'',duration:'',color:'#7654cf',order:0,settings:{}}],
  questions:[{id:'q1',game:'quiz',categoryId:'general',difficulty:'easy',question:'ما عاصمة السعودية؟',answer:'الرياض',enabled:false},
    {id:'q2',game:'quiz',categoryId:'general',difficulty:'easy',question:'كم عدد أيام الأسبوع؟',answer:'سبعة',enabled:false}],
};

describe('Question administrator saves',()=>{
  it('waits for server persistence before moving to the next review',async()=>{
    let resolve!:()=>void;
    const pending=new Promise<void>(done=>{resolve=done;});
    const onSave=vi.fn((_next:AppData)=>pending);
    render(<AdminPanel data={data} onSave={onSave} onExit={()=>{}}/>);
    fireEvent.click(screen.getByRole('button',{name:'بنك الأسئلة'}));
    fireEvent.click(screen.getByRole('button',{name:'تعديل السؤال: ما عاصمة السعودية؟'}));
    const dialog=screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('نص السؤال'),{target:{value:'ما عاصمة المملكة العربية السعودية؟'}});
    fireEvent.click(within(dialog).getByRole('button',{name:'حفظ ومراجعة التالي'}));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].questions[0].question).toBe('ما عاصمة المملكة العربية السعودية؟');
    expect(within(dialog).getByLabelText('نص السؤال')).toHaveValue('ما عاصمة المملكة العربية السعودية؟');
    await act(async()=>{resolve();await pending;});
    await waitFor(()=>expect(screen.getByLabelText('نص السؤال')).toHaveValue('كم عدد أيام الأسبوع؟'));
  });
  it('keeps the edited question open after a failed database save',async()=>{
    const onSave=vi.fn(async(_next:AppData)=>{throw new Error('تعذّر حفظ التغييرات في الخادم');});
    render(<AdminPanel data={data} onSave={onSave} onExit={()=>{}}/>);
    fireEvent.click(screen.getByRole('button',{name:'بنك الأسئلة'}));
    fireEvent.click(screen.getByRole('button',{name:'تعديل السؤال: ما عاصمة السعودية؟'}));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'حفظ ومراجعة التالي'}));
    await waitFor(()=>expect(onSave).toHaveBeenCalledTimes(1));
    await waitFor(()=>expect(screen.getByLabelText('نص السؤال')).toHaveValue('ما عاصمة السعودية؟'));
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('تعذّر حفظ التغييرات');
  });
  it('does not save an uploaded CSV until the administrator reviews and commits',async()=>{
    const commit=vi.fn(async(_questions:Question[])=>true);
    const {container}=render(<QuestionImportWizard categories={data.categories} questions={[]} onCommit={commit} hasPendingChanges={false}/>);
    const file=new File([questionTemplate('quiz','معلومات عامة')],'questions.csv',{type:'text/csv'});
    Object.defineProperty(file,'text',{value:async()=>questionTemplate('quiz','معلومات عامة')});
    fireEvent.change(container.querySelector('input[type=file]')!,{target:{files:[file]}});
    const button=await screen.findByRole('button',{name:/اعتماد وحفظ/});
    expect(commit).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(()=>expect(commit).toHaveBeenCalledTimes(1));
    expect(commit.mock.calls[0][0][0].enabled).toBe(false);
  });
});
