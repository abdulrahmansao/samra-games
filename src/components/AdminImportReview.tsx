'use client';
import { BookOpenCheck, Pencil } from 'lucide-react';
import type { Question } from '@/lib/types';
import { arabicNumber } from '@/lib/types';

export type LetterReviewRow = readonly [page:number, number:number, letter:string, question:string, answer:string, reason:string];
export type ImportSummary = Record<string,{candidates:number;added:number;duplicates:number;disabled:number;review:number;sourceRows:number}>;
const idFor=(row:LetterReviewRow)=>'file-letters-p'+row[0]+'-q'+row[1];

export default function AdminImportReview({summary,letterReview,questions,edit,seeDisabled}:{
  summary?:ImportSummary;letterReview:readonly LetterReviewRow[]; questions:Question[];
  edit:(row:LetterReviewRow,existing?:Question)=>void; seeDisabled:()=>void;
}) {
  if(!summary && !letterReview.length)return null;
  const byId=new Map(questions.map(q=>[q.id,q]));
  const pending=letterReview.filter(row=>!byId.get(idFor(row))?.enabled).length;
  const disabledWorkbook=questions.filter(q=>q.id.startsWith('sj-xlsx-')&&!q.enabled).length;
  return <details className="ad-import-review">
    <summary><BookOpenCheck size={17}/> حصيلة الملفات ومراجعة الأسئلة
      {pending+disabledWorkbook>0&&<span>{arabicNumber(pending+disabledWorkbook)} للمراجعة</span>}
    </summary>
    {summary && <div className="ad-table-container"><table className="ad-table"><thead><tr>
      <th>المصدر</th><th>صفوف الملف</th><th>المضافة</th><th>المكررة المستبعدة</th><th>أُضيفت معطلة</th><th>معلّقة خارج البنك</th>
    </tr></thead><tbody>{Object.entries(summary).map(([source,stats])=><tr key={source}>
      <td><strong>{source==='letters'||source==='pdf'?'ملف حروف وألوف':source==='quiz'||source==='xlsx'?'ملف تحدّي سمرة':source}</strong></td>
      {[stats.sourceRows,stats.added,stats.duplicates,stats.disabled,stats.review].map((n,i)=><td key={i}>{arabicNumber(n)}</td>)}
    </tr>)}</tbody></table></div>}
    {disabledWorkbook>0&&<button className="ad-btn" onClick={seeDisabled}>مراجعة أسئلة Excel المعطلة ({arabicNumber(disabledWorkbook)})</button>}
    {letterReview.length>0 && <><h3>أسئلة حروف تحتاج مراجعة</h3><p className="ad-help">يمكنك تعديل السؤال أو إجابته، ثم تفعيله عندما تتأكد منه. تحتفظ كل نسخة بمرجع الصفحة والسؤال.</p>
      <div className="ad-quarantine">{letterReview.map(row=>{
        const [page,number,letter,prompt,printed,reason]=row, existing=byId.get(idFor(row));
        return <article key={idFor(row)}>
          <div><small>حرف {letter} · صفحة {arabicNumber(page)} · سؤال {arabicNumber(number)}</small>
            <strong>{prompt}</strong><p>الإجابة المطبوعة «{printed}»</p><p className="ad-review-reason">{reason}</p>
            <b>{existing?(existing.enabled?'مُعتمد في البنك':'محفوظ في البنك · معطّل'):'معلّق خارج البنك'}</b>
          </div><button className="ad-btn" onClick={()=>edit(row,existing)}><Pencil size={14}/>{existing?'تعديل النسخة':'مراجعة وتصحيح'}</button>
        </article>;
      })}</div></>}
  </details>;
}
