'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {BookOpen,Check,FileText,Loader2,Save,Sparkles,Upload,X} from 'lucide-react';
import type {PDFDocumentProxy} from 'pdfjs-dist';
import type {AppData,Question} from '@/lib/types';
import {arabicNumber as n,difficultyLabels} from '@/lib/types';
import {assistantInputSchema,type AssistantInput,type GeneratedQuestion} from '@/lib/question-assistant';
import {checkLiveOptions,letterMatchesAnswer,questionFieldsSchema} from '@/lib/platform-validation';
import {deduplicateIncoming} from '@/lib/question-duplicates';
import {openQuestionPdf,extractQuestionPages} from '@/lib/question-pdf';
import './question-assistant.css';
type Props={data:AppData;pending:boolean;saveError:string;onCommit:(questions:Question[])=>Promise<boolean>};
export default function QuestionAssistant({data,pending,saveError,onCommit}:Props){
  const [brief,setBrief]=useState<AssistantInput['brief']>({game:'quiz',categoryId:data.categories.find(c=>c.enabled)?.id??'',difficulty:'medium',count:10,letter:'أ',choices:true});
  const [mode,setMode]=useState<AssistantInput['mode']>('topic'),[topic,setTopic]=useState(''),[content,setContent]=useState(''),[sourceName,setSourceName]=useState('');
  const [busy,setBusy]=useState(false),[reading,setReading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[available,setAvailable]=useState<boolean|null>(null);
  const [pages,setPages]=useState(0),[from,setFrom]=useState(1),[to,setTo]=useState(10),[extracted,setExtracted]=useState('');
  const [rows,setRows]=useState<GeneratedQuestion[]>([]),[selected,setSelected]=useState<Set<string>>(new Set()),[reviewed,setReviewed]=useState(false);
  const pdf=useRef<PDFDocumentProxy|null>(null),request=useRef<AbortController|null>(null),alive=useRef(true),fileSequence=useRef(0);
  useEffect(()=>{alive.current=true;const c=new AbortController();fetch('/api/question-assistant',{credentials:'same-origin',signal:c.signal}).then(async r=>{if(r.ok)setAvailable((await r.json()).available===true);}).catch(()=>{});return()=>{alive.current=false;c.abort();request.current?.abort();fileSequence.current++;void pdf.current?.loadingTask.destroy();};},[]);
  async function loadFile(file?:File){
    if(!file)return;const sequence=++fileSequence.current;setReading(true);setError('');setContent('');setExtracted('');setPages(0);const old=pdf.current;pdf.current=null;await old?.loadingTask.destroy();
    try{const doc=await openQuestionPdf(file);if(!alive.current||sequence!==fileSequence.current){await doc.loadingTask.destroy();return;}pdf.current=doc;setPages(doc.numPages);setFrom(1);setTo(Math.min(10,doc.numPages));setSourceName(file.name);}
    catch(e){if(alive.current)setError(e instanceof Error?e.message:'تعذّر فتح الملف.');}finally{if(alive.current)setReading(false);}
  }
  async function extract(){if(!pdf.current)return;setReading(true);setError('');setContent('');setExtracted('');try{const text=await extractQuestionPages(pdf.current,from,to);if(alive.current){setContent(text);setExtracted(`${from}-${to}`);}}catch(e){if(alive.current)setError(e instanceof Error?e.message:'تعذّرت قراءة الصفحات.');}finally{if(alive.current)setReading(false);}}
  async function generate(e:FormEvent){
    e.preventDefault();if(busy||reading||saving)return;setError('');setNotice('');
    const input={brief,mode,topic,content:mode==='topic'?'':content,sourceName:mode==='topic'?'':sourceName};
    const parsed=assistantInputSchema.safeParse(input);if(!parsed.success){setError('أكمل الموضوع أو أضف نصًا من ١٠٠ إلى ٦٠ ألف حرف، وحدّد عددًا بين ١ و٢٠ سؤالًا.');return;}
    if(mode==='pdf'&&extracted!==`${from}-${to}`){setError('اقرأ الصفحات المحددة أولًا، ثم راجع النص المستخرج.');return;}
    const controller=new AbortController();request.current=controller;setBusy(true);
    try{const response=await fetch('/api/question-assistant',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(parsed.data),signal:controller.signal});
      const result=await response.json();if(!response.ok)throw new Error(result.error||'تعذّر توليد الأسئلة.');
      if(!Array.isArray(result.questions))throw new Error('رد المساعد غير مكتمل.');
      const generated=result.questions as GeneratedQuestion[],dedup=deduplicateIncoming(data.questions,generated.map(r=>r.question)),ids=new Set(dedup.accepted.map(q=>q.id));
      setRows(generated.filter(r=>ids.has(r.question.id)));setSelected(ids);setReviewed(false);
      setNotice(generated.length?`جهزنا ${n(ids.size)} سؤالًا للمراجعة.`+(result.excluded||dedup.duplicates.length?` استُبعد ${n((result.excluded||0)+dedup.duplicates.length)} سؤال غير صالح أو مكرر.`:''):'لم نجد أسئلة كافية تستوفي الشروط. وسّع المصدر أو غيّر الحرف.');
    }catch(e){if(alive.current)setError(controller.signal.aborted?'أُلغي الانتظار. لم تُحفظ أسئلة جديدة.':e instanceof Error?e.message:'تعذّر الاتصال بالمساعد.');}
    finally{if(alive.current)setBusy(false);request.current=null;}
  }
  function edit(id:string,patch:Partial<Question>){setReviewed(false);setRows(current=>current.map(r=>r.question.id===id?{...r,question:{...r.question,...patch}}:r));}
  async function save(){
    if(!reviewed||!selected.size||saving)return;setError('');const incoming=rows.filter(r=>selected.has(r.question.id)).map(r=>r.question);
    for(const q of incoming){
      if(!questionFieldsSchema.safeParse(q).success||(q.game==='letters'&&!letterMatchesAnswer(q.letter??'',q.answer))){setError('راجع نص السؤال والإجابة والحرف قبل الحفظ.');return;}
      if(q.options||q.game==='live'){const checked=checkLiveOptions(q.options,q.answer);if(checked.error){setError(checked.error);return;}q.options=checked.choices;q.answer=checked.correct!;}
    }
    const unique=deduplicateIncoming(data.questions,incoming).accepted;if(!unique.length){setError('كل الأسئلة المحددة موجودة في البنك بالفعل.');return;}
    setSaving(true);try{if(await onCommit(unique)){setRows([]);setSelected(new Set());setReviewed(false);setNotice(`حُفظ ${n(unique.length)} سؤالًا في بنك المنصة.`);}}finally{setSaving(false);}
  }
  const locked=busy||reading||saving;
  return <section className="question-assistant"><header className="qa-heading"><span><Sparkles size={25}/></span><div><h2>من فكرة… إلى سؤال</h2><p>اكتب موضوعًا، الصق محتوى، أو اختر صفحات من كتاب. راجع النتيجة ثم احفظها.</p></div></header>
    {available===false&&<p className="ad-inline-error">خدمة AI غير مفعّلة لهذا المشروع. فعّلها من Lovable ثم حدّث الصفحة.</p>}
    <form onSubmit={generate}><fieldset disabled={locked} className="qa-form"><div className="qa-source-tabs" aria-label="مصدر الأسئلة">{(['topic','text','pdf'] as const).map((item,i)=><button key={item} type="button" aria-pressed={mode===item} onClick={()=>{setMode(item);setContent('');setError('');setExtracted('');}}>{i===0?<Sparkles size={17}/>:i===1?<FileText size={17}/>:<BookOpen size={17}/>} {['موضوع','محتوى نصي','كتاب PDF'][i]}</button>)}</div>
      <div className="qa-columns"><section className="ad-fields qa-source">
        <label>{mode==='topic'?'وش موضوع الأسئلة؟':'توجيه اختياري'}<textarea rows={mode==='topic'?5:2} value={topic} maxLength={1200} placeholder={mode==='topic'?'مثلًا: معالم السعودية، أسئلة خفيفة للعائلة بإجابات قصيرة وواضحة.':'مثلًا: ركّز على الشخصيات والأحداث، وتجنب التواريخ.'} onChange={e=>setTopic(e.target.value)}/></label>
        {mode==='pdf'&&<><label className="qa-upload"><Upload size={21}/><strong>{sourceName||'اختر كتابًا أو ملف PDF'}</strong><small>حتى ٢٠ ميجابايت · نص قابل للتحديد</small><input type="file" accept=".pdf,application/pdf" onChange={e=>{void loadFile(e.target.files?.[0]);e.target.value='';}}/></label>{pages>0&&<><small>{n(pages)} صفحة في الملف. اختر حتى ٣٠ صفحة لكل دفعة.</small><div className="ad-fields-two"><label>من صفحة<input type="number" min={1} max={pages} step={1} value={from} onChange={e=>{setFrom(Number(e.target.value));setContent('');setExtracted('');}}/></label><label>إلى صفحة<input type="number" min={from} max={Math.min(pages,from+29)} step={1} value={to} onChange={e=>{setTo(Number(e.target.value));setContent('');setExtracted('');}}/></label></div><button type="button" className="ad-btn" onClick={()=>void extract()}><BookOpen size={16}/> قراءة الصفحات</button></>}</>}
        {mode!=='topic'&&<><label>{mode==='pdf'?'معاينة النص المستخرج — يمكنك تصحيحه':'الصق المحتوى هنا'}<textarea rows={7} value={content} maxLength={60000} placeholder="المحتوى الذي ستُبنى عليه الأسئلة…" onChange={e=>setContent(e.target.value)}/></label><small>{n(content.length)} / ٦٠٬٠٠٠ حرف. يُرسل هذا النص للمساعد عند التوليد؛ الملف الأصلي لا يُرفع.</small>{mode==='text'&&<label>اسم المصدر<input value={sourceName} maxLength={160} placeholder="مثلًا: ملخص تاريخ المملكة" onChange={e=>setSourceName(e.target.value)}/></label>}</>}
      </section><section className="ad-fields qa-options"><label>اللعبة<select value={brief.game} onChange={e=>setBrief({...brief,game:e.target.value as Question['game']})}><option value="quiz">تحدّي سمرة</option><option value="letters">حروف وألوف</option><option value="live">لمحة</option></select></label><label>الفئة<select value={brief.categoryId} onChange={e=>setBrief({...brief,categoryId:e.target.value})}>{data.categories.filter(c=>c.enabled).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <div className="ad-fields-two"><label>المستوى<select value={brief.difficulty} onChange={e=>setBrief({...brief,difficulty:e.target.value as Question['difficulty']})}>{Object.entries(difficultyLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>عدد الأسئلة<input type="number" min={1} max={20} step={1} value={brief.count} onChange={e=>setBrief({...brief,count:Number(e.target.value)})}/></label></div>
        {brief.game==='letters'&&<label>حرف الإجابة<select value={brief.letter} onChange={e=>setBrief({...brief,letter:e.target.value})}>{'أبتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('').map(l=><option key={l}>{l}</option>)}</select></label>}
        {brief.game==='quiz'&&<label>نوع السؤال<select value={brief.choices?'choices':'open'} onChange={e=>setBrief({...brief,choices:e.target.value==='choices'})}><option value="choices">أربعة اختيارات</option><option value="open">إجابة مفتوحة</option></select></label>}
        <p className="qa-note">نفحص التكرار وصيغة السؤال والحرف. تبقى مراجعة صحة المعلومة لك قبل النشر.</p><button type="submit" className="ad-btn ad-btn-primary" disabled={available===false||!brief.categoryId}><Sparkles size={18}/> ولّد الأسئلة</button><small>التوليد يستخدم رصيد AI في Lovable. حتى ٢٠ سؤالًا في الدفعة.</small>
      </section></div></fieldset></form>
    {(reading||busy)&&<div className="qa-progress" role="status"><Loader2 className="ad-spin" size={20}/><span>{reading?'نقرأ الصفحات…':'نصيغ الأسئلة ونفحصها… قد يستغرق ذلك دقيقة.'}</span>{busy&&<button className="ad-text-btn" onClick={()=>request.current?.abort()}><X size={16}/> إلغاء الانتظار</button>}</div>}
    {(error||saveError)&&<p className="ad-inline-error" role="alert">{error||saveError}</p>}{notice&&<p className="qa-notice" role="status"><Check size={18}/>{notice}</p>}
    {rows.length>0&&<section className="qa-results"><header><div><h3>راجعها بطريقتك</h3><p>صحّح النص، استبعد ما لا يناسبك، ثم احفظ المحدد.</p></div><b>{n(selected.size)} / {n(rows.length)}</b></header><fieldset disabled={locked} className="qa-result-list">{rows.map(({question:q,evidence},i)=><article key={q.id} data-selected={selected.has(q.id)}><label className="qa-select"><input type="checkbox" checked={selected.has(q.id)} onChange={e=>setSelected(current=>{const next=new Set(current);if(e.target.checked)next.add(q.id);else next.delete(q.id);setReviewed(false);return next;})}/> سؤال {n(i+1)} <small>{difficultyLabels[q.difficulty]}{q.letter?' · '+q.letter:''}</small></label><label>السؤال<textarea rows={2} maxLength={1000} value={q.question} onChange={e=>edit(q.id,{question:e.target.value})}/></label><label>الإجابة<input maxLength={500} value={q.answer} onChange={e=>edit(q.id,{answer:e.target.value})}/></label>{q.options&&<div className="qa-choice-edit">{q.options.map((option,j)=><label key={j}>خيار {n(j+1)}<input maxLength={500} value={option} onChange={e=>edit(q.id,{options:q.options!.map((v,k)=>k===j?e.target.value:v)})}/></label>)}</div>}{evidence?<details><summary>المقتطف الداعم من المصدر</summary><blockquote>{evidence}</blockquote></details>:<small>موضوع عام: تحقّق من صحة المعلومة قبل الاعتماد.</small>}</article>)}</fieldset>
      <div className="qa-save"><label><input type="checkbox" checked={reviewed} disabled={locked} onChange={e=>setReviewed(e.target.checked)}/> راجعت الأسئلة المحددة وإجاباتها وأعتمد نشرها.</label>{pending&&<small>سيُحفظ معها ما لديك من تعديلات في لوحة الإدارة.</small>}<button type="button" className="ad-btn ad-btn-primary" disabled={!selected.size||!reviewed||locked} onClick={()=>void save()}>{saving?<Loader2 className="ad-spin" size={17}/>:<Save size={17}/>} حفظ {n(selected.size)} سؤال في البنك</button></div>
    </section>}
  </section>;
}
