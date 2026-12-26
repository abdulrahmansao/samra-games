'use client';
import {useMemo,useState} from 'react';
import {ChevronRight,ChevronLeft,Pencil,Trash2} from 'lucide-react';
import {arabicNumber,difficultyLabels,type Question} from '@/lib/types';
import {findSimilarQuestions,type DuplicateGroup} from '@/lib/question-duplicates';
const gameNames={quiz:'تحدّي سمرة',letters:'حروف وألوف',live:'لمحة'};
export default function DuplicateReport({groups,questions,categoryName,edit,remove}: {
  groups:DuplicateGroup[];questions:Question[];categoryName:(id:string)=>string;edit:(q:Question)=>void;remove:(q:Question)=>void;
}){
  const [page,setPage]=useState(0);
  const similar=useMemo(()=>findSimilarQuestions(questions),[questions]);
  const pages=Math.max(1,Math.ceil(groups.length/8)), current=Math.min(page,pages-1);
  return <section className="ad-duplicates" aria-label="نتائج فحص التكرار">
    <div className="ad-dup-heading"><div><h3>{groups.length?'مجموعات تحتاج مراجعة':'لا توجد أسئلة متطابقة داخل اللعبة نفسها'}</h3><p>يُفحص السؤال عند الإضافة والتعديل والاستيراد والحفظ. يتجاهل الفحص التشكيل والتطويل واختلاف كتابة الأرقام، ويقارن كلمة التمثيل بإجابتها.</p></div>
      <span className="ad-dup-count">{arabicNumber(groups.length)} مجموعة</span></div>
    {groups.slice(current*8,current*8+8).map(group=><article key={group.key}><b>{gameNames[group.items[0].game]} · {group.conflictingAnswers?'الإجابات مختلفة':'الصياغة متطابقة'}</b>
      {group.items.map(q=><div className="ad-duplicate-row" key={q.id}><div><strong>{q.question}</strong><p>{q.answer}</p><small>{categoryName(q.categoryId)} · {difficultyLabels[q.difficulty]}{q.source&&' · '+q.source}</small></div>
        <div><button className="ad-icon" aria-label={'تعديل نسخة '+q.answer} onClick={()=>edit(q)}><Pencil size={16}/></button>
          <button className="ad-icon ad-danger" aria-label={'حذف نسخة '+q.answer} onClick={()=>remove(q)}><Trash2 size={16}/></button></div></div>)}</article>)}
    {similar.length>0 && <details className="ad-similar"><summary>صياغات تستحق المراجعة · {arabicNumber(similar.length)}{similar.length===80?' (أول ٨٠ نتيجة)':''}</summary><p>تُعرض هذه الأزواج للمراجعة اليدوية. قد يكون السؤال مقصودًا في لعبتين أو يختلف معناه بكلمة.</p>
      {similar.map(({left,right,kind})=><article key={left.id+'_'+right.id}><b>{kind==='across-games'?'النص نفسه في لعبتين':'صياغة متقاربة'}</b>
        {[left,right].map(q=><div className="ad-duplicate-row" key={q.id}><div><strong>{q.question}</strong><p>{q.answer}</p><small>{gameNames[q.game]} · {categoryName(q.categoryId)}</small></div><button className="ad-icon" onClick={()=>edit(q)} aria-label={'مراجعة '+q.question}><Pencil size={16}/></button></div>)}</article>)}
    </details>}
    {pages>1 && <div className="ad-pagination"><span>{arabicNumber(current+1)} / {arabicNumber(pages)}</span><div>
      <button className="ad-icon" disabled={!current} onClick={()=>setPage(current-1)} aria-label="التطابقات السابقة"><ChevronRight size={16}/></button>
      <button className="ad-icon" disabled={current+1===pages} onClick={()=>setPage(current+1)} aria-label="التطابقات التالية"><ChevronLeft size={16}/></button></div></div>}
  </section>;
}
