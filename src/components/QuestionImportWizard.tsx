'use client';
import {useMemo,useRef,useState} from 'react';
import {Check,ChevronLeft,ChevronRight,Download,FileSpreadsheet,Loader2,Trash2,Upload} from 'lucide-react';
import type {Category,Question} from '@/lib/types';
import {arabicNumber,difficultyLabels} from '@/lib/types';
import {importColumns,importGames,parseQuestionCsv,questionTemplate,reviewQuestionImport,type ImportField,type ImportGame,type ImportRow} from '@/lib/question-import';
import './question-import.css';

export default function QuestionImportWizard({categories,questions,onCommit,hasPendingChanges,saveError}:{
  categories:Category[];questions:Question[];onCommit:(questions:Question[])=>Promise<boolean>;hasPendingChanges:boolean;saveError?:string;
}){
  const [game,setGame]=useState<ImportGame>('quiz');
  const [categoryId,setCategoryId]=useState(categories[0]?.id??'');
  const [rows,setRows]=useState<ImportRow[]>([]);
  const [filename,setFilename]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [page,setPage]=useState(0);
  const fileRef=useRef<HTMLInputElement>(null);
  const review=useMemo(()=>reviewQuestionImport(rows,game,categories,questions),[rows,game,categories,questions]);
  const invalid=review.filter(item=>item.errors.length);
  const duplicates=review.filter(item=>item.duplicate);
  const accepted=review.flatMap(item=>item.question&&!item.duplicate?[item.question]:[]);
  const pageCount=Math.max(1,Math.ceil(review.length/10)),currentPage=Math.min(page,pageCount-1);
  const overLimit=questions.length+accepted.length>5000;

  function download(){
    const category=categories.find(c=>c.id===categoryId);
    if(!category)return;
    const url=URL.createObjectURL(new Blob([questionTemplate(game,category.name)],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='samra-'+game+'-questions.csv';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function upload(file?:File){
    if(!file)return;
    setError('');
    if(file.size>1024*1024){setError('حجم الملف يجب ألا يتجاوز ١ ميجابايت.');return;}
    if(!/\.csv$/i.test(file.name)){setError('اختر ملف CSV. من Excel اختر «حفظ باسم ← CSV UTF-8».');return;}
    try{const parsed=parseQuestionCsv(await file.text());setRows(parsed);setFilename(file.name);setPage(0);}
    catch(e){setRows([]);setFilename('');setError(e instanceof Error?e.message:'تعذّرت قراءة الملف.');}
  }
  function change(id:string,field:ImportField,value:string){setRows(old=>old.map(row=>row.id===id?{...row,values:{...row.values,[field]:value}}:row));setError('');}
  async function commit(){
    if(busy||invalid.length||!accepted.length||overLimit)return;
    setBusy(true);setError('');
    try{if(!await onCommit(accepted))setError('لم تُحفظ الأسئلة. راجع رسالة الحفظ وتعديلات لوحة الإدارة ثم حاول مجددًا.');}
    catch(e){setError(e instanceof Error?e.message:'تعذّر الحفظ. بقيت المعاينة كما هي للمحاولة مجددًا.');}
    finally{setBusy(false);}
  }
  const basicFields:ImportField[]=['question','answer','source'];
  return <div className="question-import-wizard" aria-busy={busy}>
    <ol className="qi-steps" aria-label="خطوات الاستيراد"><li><b>١</b>نزّل القالب</li><li><b>٢</b>عبّه وارفعه</li><li><b>٣</b>راجع واحفظ</li></ol>
    <section className="qi-step"><div className="qi-heading"><FileSpreadsheet size={22}/><div><h3>قالب بسيط، بلغتك</h3><p>يفتح في Excel أو Google Sheets. العناوين وأسماء الفئات بالعربية.</p></div></div>
      <div className="ad-fields-two"><label>قالب اللعبة<select value={game} disabled={busy} onChange={e=>{setGame(e.target.value as ImportGame);setError('');}}>{Object.entries(importGames).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>فئة المثال<select value={categoryId} disabled={busy} onChange={e=>setCategoryId(e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
      <button type="button" className="ad-btn" disabled={!categoryId||busy} onClick={download}><Download size={17}/>تنزيل قالب {importGames[game]}</button>
      <p className="ad-help">الصف الثاني مثال معطّل: عدّله أو احذفه، ثم أضف أسئلتك. اكتب «نعم» في عمود مفعّل للأسئلة التي راجعتها. احفظ الملف بصيغة CSV UTF-8.</p>
      <details><summary>الفئات المتاحة وقواعد التعبئة</summary><p className="ad-help">المستوى: سهل، متوسط، صعب. الإجابة الصحيحة في لمحة يجب أن تطابق أحد الخيارات الأربعة. في حروف وألوف تبدأ الإجابة بالحرف المحدد. اترك الاختيارات فارغة لسؤال تحدّي سمرة المفتوح.</p><div className="qi-category-list">{categories.map(c=><span key={c.id}>{c.name}</span>)}</div></details>
    </section>
    <section className="qi-step qi-upload"><input ref={fileRef} type="file" accept=".csv,text/csv" hidden disabled={busy} onChange={e=>{void upload(e.target.files?.[0]);e.target.value='';}}/><Upload size={26}/><strong>ارفع ملف الأسئلة بعد تعبئته</strong><p>حتى ١٠٠٠ سؤال · بحد أقصى ١ ميجابايت</p><button type="button" className="ad-btn ad-btn-primary" disabled={busy} onClick={()=>fileRef.current?.click()}>{filename?'اختيار ملف بديل':'اختيار ملف CSV'}</button>{filename&&<small dir="ltr">{filename}</small>}</section>
    {error&&<p className="ad-inline-error" role="alert">{error}</p>}
    {saveError&&<p className="ad-inline-error" role="alert">{saveError}</p>}
    {!!rows.length&&<section className="qi-step"><div className="qi-heading"><Check size={22}/><div><h3>راجع قبل النشر</h3><p>عدّل أي صف هنا. لن يُحفظ شيء قبل الضغط على اعتماد وحفظ.</p></div></div>
      <div className="qi-summary" aria-live="polite"><span>{arabicNumber(accepted.length)} جاهز</span><span>{arabicNumber(invalid.length)} يحتاج تصحيحًا</span><span>{arabicNumber(duplicates.length)} مكرر سيُستبعد</span></div>
      {invalid.length>0&&<p className="ad-inline-error" role="alert">صحّح الصفوف المعلمة أو احذفها قبل الحفظ. لن تُستورد صفوف صحيحة وتُترك أخطاء دون علمك.</p>}
      {overLimit&&<p className="ad-inline-error" role="alert">إضافة هذه الأسئلة تتجاوز حد البنك البالغ ٥٠٠٠ سؤال.</p>}
      <div className="qi-review-list">{review.slice(currentPage*10,currentPage*10+10).map(item=><details key={item.row.id} className={item.errors.length?'qi-row has-error':item.duplicate?'qi-row is-duplicate':'qi-row'}>
        <summary><span><small>صف {arabicNumber(item.row.line)} · {item.errors.length?'يحتاج تصحيحًا':item.duplicate?'مكرر':'جاهز'}</small><strong>{item.row.values.question||'سؤال بلا نص'}</strong></span><ChevronLeft size={16}/></summary>
        <div className="ad-fields">
          {item.errors.length>0&&<ul className="qi-errors">{item.errors.map(message=><li key={message}>{message}</li>)}</ul>}
          {item.duplicate&&<p className="ad-help">مطابق لسؤال موجود: «{item.duplicate.question}». الإجابة المحفوظة: «{item.duplicate.answer}». عدّل الصياغة إن كان سؤالًا مختلفًا؛ وإلا سيُستبعد عند الحفظ.</p>}
          <div className="ad-fields-two"><label>اللعبة<select value={item.row.values.game??importGames[game]} disabled={busy} onChange={e=>change(item.row.id,'game',e.target.value)}>{!Object.values(importGames).includes(item.row.values.game as typeof importGames[ImportGame])&&item.row.values.game&&<option value={item.row.values.game}>{item.row.values.game}</option>}{Object.values(importGames).map(label=><option key={label}>{label}</option>)}</select></label>
            <label>الفئة<select value={categories.find(c=>c.id===item.row.values.category||c.name===item.row.values.category)?.id??''} disabled={busy} onChange={e=>change(item.row.id,'category',e.target.value)}><option value="">اختر الفئة</option>{categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
            <label>المستوى<select value={Object.entries(difficultyLabels).find(([key,label])=>key===item.row.values.difficulty||label===item.row.values.difficulty)?.[0]??''} disabled={busy} onChange={e=>change(item.row.id,'difficulty',e.target.value)}><option value="">اختر المستوى</option>{Object.entries(difficultyLabels).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
            <label>مفعّل<select value={item.row.values.enabled??''} disabled={busy} onChange={e=>change(item.row.id,'enabled',e.target.value)}>{!['نعم','لا',''].includes(item.row.values.enabled??'')&&<option value={item.row.values.enabled}>{item.row.values.enabled}</option>}<option value="">لا — يحتاج مراجعة</option><option>نعم</option><option>لا</option></select></label></div>
          {basicFields.map(field=><label key={field}>{importColumns[field]}<textarea rows={field==='question'?3:2} maxLength={field==='question'?1000:field==='answer'?500:2048} value={item.row.values[field]??''} disabled={busy} onChange={e=>change(item.row.id,field,e.target.value)}/></label>)}
          {game==='letters'?<label>حرف الإجابة<input maxLength={5} value={item.row.values.letter??''} disabled={busy} onChange={e=>change(item.row.id,'letter',e.target.value)}/></label>:<div className="ad-fields-two">{(['option1','option2','option3','option4'] as const).map(field=><label key={field}>{importColumns[field]}<input maxLength={500} value={item.row.values[field]??''} disabled={busy} onChange={e=>change(item.row.id,field,e.target.value)}/></label>)}</div>}
          {game==='quiz'&&<><label>النقاط (اختياري)<input type="number" min={1} max={10000} value={item.row.values.points??''} disabled={busy} onChange={e=>change(item.row.id,'points',e.target.value)}/></label><label>شرح الإجابة (اختياري)<textarea rows={2} maxLength={2000} value={item.row.values.explanation??''} disabled={busy} onChange={e=>change(item.row.id,'explanation',e.target.value)}/></label></>}
          <button type="button" className="ad-btn ad-danger" disabled={busy} onClick={()=>setRows(old=>old.filter(row=>row.id!==item.row.id))}><Trash2 size={16}/>استبعاد هذا الصف</button>
        </div>
      </details>)}</div>
      {pageCount>1&&<div className="ad-pagination"><span>{arabicNumber(currentPage+1)} / {arabicNumber(pageCount)}</span><div><button type="button" className="ad-icon" aria-label="الصفوف السابقة" disabled={currentPage===0||busy} onClick={()=>setPage(currentPage-1)}><ChevronRight size={18}/></button><button type="button" className="ad-icon" aria-label="الصفوف التالية" disabled={currentPage+1===pageCount||busy} onClick={()=>setPage(currentPage+1)}><ChevronLeft size={18}/></button></div></div>}
      {hasPendingChanges&&<p className="ad-help">لديك تعديلات أخرى غير محفوظة في لوحة الإدارة. اعتماد الملف سيحفظها مع الأسئلة الجديدة.</p>}
      <button type="button" className="ad-btn ad-btn-primary qi-commit" disabled={busy||!!invalid.length||!accepted.length||overLimit} onClick={()=>void commit()}>{busy?<Loader2 size={18} className="ad-spin"/>:<Check size={18}/>} {busy?'جارٍ الحفظ…':'اعتماد وحفظ '+arabicNumber(accepted.length)+' سؤال'}</button>
    </section>}
  </div>;
}
