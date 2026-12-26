import {describe,expect,it,vi} from 'vitest';
import {webcrypto} from 'node:crypto';
import {csvCell,parseCsv,parseQuestionCsv,questionTemplate,reviewQuestionImport,validateImportRow,type ImportGame,type ImportRow} from './question-import';
import type {Category,Question} from './types';

vi.stubGlobal('crypto',webcrypto);
const categories:Category[]=[{id:'general',name:'معلومات عامة',icon:'BookOpen',color:'#7654cf',enabled:true}];
const row=(values:ImportRow['values']):ImportRow=>({id:'row-test',line:2,values:{category:'معلومات عامة',difficulty:'سهل',question:'ما عاصمة المملكة العربية السعودية؟',answer:'الرياض',enabled:'نعم',...values}});

describe('Arabic CSV question import',()=>{
  it('reads escaped quotes, Arabic commas and multiline text with physical source lines',()=>{
    const rows=parseCsv('\uFEFFالسؤال,الإجابة\r\n"من قال ""مرحبًا، يا أصدقاء""؟\r\nوما المناسبة؟","تحية"\r\nالتالي,جواب\r\n');
    expect(rows[1]).toEqual({line:2,cells:['من قال "مرحبًا، يا أصدقاء"؟\nوما المناسبة؟','تحية']});
    expect(rows[2].line).toBe(4);
  });
  it('supports Excel semicolons and explicit sep metadata',()=>{
    expect(parseCsv('sep=;\r\nالفئة;السؤال\r\n"عام، عربي";"سؤال; داخل النص"')[1]).toEqual({line:3,cells:['عام، عربي','سؤال; داخل النص']});
  });
  it('rejects malformed quotes and unsupported encodings',()=>{
    expect(()=>parseCsv('a,b\n"not closed,b')).toThrow('غير مغلقة');
    expect(()=>parseCsv('a,b\n"closed"tail,b')).toThrow('بعد علامة');
    expect(()=>parseCsv('a,b\nquo"te,b')).toThrow('اقتباس');
    expect(()=>parseCsv('a\0,b')).toThrow('UTF-8');
  });
  it.each(['quiz','letters','live'] as ImportGame[])('creates a valid %s template without publishing its example',game=>{
    const template=questionTemplate(game,categories[0].name);
    expect(template.startsWith('\uFEFF')).toBe(true);
    const rows=parseQuestionCsv(template);
    const checked=validateImportRow(rows[0],game,categories);
    expect(checked.errors).toEqual([]);
    expect(checked.question?.game).toBe(game);
    expect(checked.question?.enabled).toBe(false);
  });
  it('handles category names containing comma and quotes without IDs',()=>{
    const special={...categories[0],name:'علوم، "ومعرفة"'};
    const rows=parseQuestionCsv(questionTemplate('quiz',special.name));
    expect(validateImportRow(rows[0],'quiz',[special]).question?.categoryId).toBe(special.id);
  });
  it('rejects missing, duplicate and unknown columns rather than shifting answers',()=>{
    expect(()=>parseQuestionCsv('السؤال,الإجابة\nس,ج')).toThrow('الفئة');
    expect(()=>parseQuestionCsv('الفئة,الفئة,المستوى,السؤال,الإجابة\nعام,عام,سهل,س,ج')).toThrow('مكرر');
    expect(()=>parseQuestionCsv('الفئة,المستوى,السؤال,الإجابة,تعليمة\nعام,سهل,س,ج,نص')).toThrow('غير معروف');
    expect(()=>parseQuestionCsv('الفئة,المستوى,السؤال,الإجابة\nعام,سهل,س')).toThrow('عدد الأعمدة');
  });
  it('validates Arabic numeric points and defaults unreviewed rows to disabled',()=>{
    const checked=validateImportRow(row({points:'٢٠٠',enabled:''}),'quiz',categories);
    expect(checked.errors).toEqual([]);
    expect(checked.question?.points).toBe(200);
    expect(checked.question?.enabled).toBe(false);
  });
  it('enforces game-specific answers before accepting a row',()=>{
    expect(validateImportRow(row({letter:'م'}),'letters',categories).errors.join(' ')).toContain('تبدأ');
    expect(validateImportRow(row({option1:'أ',option2:'ب',option3:'ج',option4:'د'}),'live',categories).errors.join(' ')).toContain('الإجابة الصحيحة');
    expect(validateImportRow(row({game:'لمحة'}),'quiz',categories).errors.join(' ')).toContain('اللعبة المختارة');
  });
  it('flags existing and same-file duplicates without silently discarding conflicts',()=>{
    const existing=validateImportRow(row({}),'quiz',categories).question as Question;
    const incoming=[{...row({question:'مَا عاصمة المملكة العربية السعودية؟',answer:'إجابة مختلفة'}),id:'new-1'},
      {...row({question:'ما لون السماء نهارًا؟',answer:'أزرق'}),id:'new-2'},
      {...row({question:'ما لون السماء نهاراً؟',answer:'أزرق'}),id:'new-3'}];
    const review=reviewQuestionImport(incoming,'quiz',categories,[existing]);
    expect(review[0].duplicate?.answer).toBe('الرياض');
    expect(review[1].duplicate).toBeUndefined();
    expect(review[2].duplicate?.id).toBe('new-2');
  });
  it('neutralizes formula prefixes in exported templates',()=>{
    for(const value of ['=HYPERLINK("https://example.com")',' +SUM(1,2)','-1','@cmd','\t=1'])expect(csvCell(value).startsWith('"\'')).toBe(true);
    expect(csvCell('نص "عربي"')).toBe('"نص ""عربي"""');
  });
  it('enforces upload bounds before loading an oversized bank',()=>{
    expect(()=>parseCsv('a,b\n'+('x,y\n'.repeat(1001)))).toThrow('١٠٠٠');
    expect(()=>parseCsv('س'.repeat(600_000))).toThrow('١ ميجابايت');
  });
});
