'use client';
import {useState} from 'react';
import {Pencil, Plus, Trash2} from 'lucide-react';
import {defaultWordCards, normalizeWordCards, type WordCard} from '@/lib/word-cards';
import {arabicNumber, difficultyLabels, type Difficulty} from '@/lib/types';

const blank: WordCard = {word:'',category:'',difficulty:'easy',points:50};
export default function WordCardsEditor({cards,update}:{cards?:WordCard[];update:(cards:WordCard[])=>void}){
  const deck=cards??defaultWordCards;
  const [query,setQuery]=useState(''),[page,setPage]=useState(0),[editing,setEditing]=useState<number|null>(null);
  const [draft,setDraft]=useState<WordCard>(blank),[error,setError]=useState('');
  const results=deck.map((card,index)=>({card,index})).filter(({card})=>(card.word+' '+card.category).includes(query.trim()));
  const last=Math.max(0,Math.ceil(results.length/6)-1), current=Math.min(last,page);
  function edit(index:number){const source=deck[index]??blank;setEditing(index);setDraft({...source});setError('');}
  function save(){
    const next=deck.slice();next[editing??next.length]=draft;
    try{update(normalizeWordCards(next));setEditing(null);setError('');}catch(e){setError(e instanceof Error?e.message:'راجع البطاقة.');}
  }
  return <section className="word-admin">
    <div className="ad-form-divider">بنك بطاقات «ولا كلمة»</div>
    <p className="ad-help">تُستخدم البطاقات المحفوظة في الجلسات الجديدة. لكل بطاقة عبارة يمثّلها اللاعب بصمت، ومجال ومستوى ونقاط.</p>
    <div className="word-bank-tools"><label>ابحث عن كلمة أو تصنيف<input value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label><button type="button" className="ad-btn" onClick={()=>edit(deck.length)} disabled={editing!==null||deck.length>=500}><Plus size={15}/>إضافة بطاقة</button></div>
    {editing===null?<><ul className="word-bank-list">{results.slice(current*6,current*6+6).map(({card,index})=><li key={index}><div><b>{card.word}</b><small>{card.category} · {difficultyLabels[card.difficulty]} · {arabicNumber(card.points)} نقطة</small></div><button type="button" className="ad-icon" aria-label={'تعديل بطاقة '+card.word} onClick={()=>edit(index)}><Pencil size={15}/></button><button type="button" className="ad-icon" disabled={deck.length<=1} aria-label={'حذف بطاقة '+card.word} onClick={()=>update(deck.filter((_,i)=>i!==index))}><Trash2 size={15}/></button></li>)}</ul>
    {!results.length&&<p className="ad-help">لم نعثر على بطاقة تطابق بحثك.</p>}
    <div className="word-bank-page"><button type="button" className="ad-btn" disabled={!current} onClick={()=>setPage(current-1)}>السابق</button><span>{arabicNumber(results.length)} بطاقة · {arabicNumber(current+1)} من {arabicNumber(last+1)}</span><button type="button" className="ad-btn" disabled={current===last} onClick={()=>setPage(current+1)}>التالي</button></div></>:<div className="word-bank-edit">
    <div className="ad-fields-two"><label>العبارة المراد تمثيلها<input autoFocus maxLength={72} value={draft.word} onChange={e=>setDraft({...draft,word:e.target.value})}/></label><label>التصنيف<input maxLength={48} value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}/></label></div>
    <div className="ad-fields-two"><label>الصعوبة<select value={draft.difficulty} onChange={e=>setDraft({...draft,difficulty:e.target.value as Difficulty})}>{Object.entries(difficultyLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>النقاط<input type="number" min={1} max={5000} value={draft.points} onChange={e=>setDraft({...draft,points:Number(e.target.value)})}/></label></div>
    <label>ملاحظة تحريرية للأدمن<input value={draft.note??''} maxLength={240} onChange={e=>setDraft({...draft,note:e.target.value})}/></label>
    {error&&<p role="alert" className="inline-error">{error}</p>}
    <div className="word-bank-tools"><button type="button" className="ad-btn ad-btn-primary" onClick={save}>اعتماد البطاقة</button><button type="button" className="ad-btn" onClick={()=>{setEditing(null);setError('');}}>إلغاء</button></div></div>}
  </section>;
}
