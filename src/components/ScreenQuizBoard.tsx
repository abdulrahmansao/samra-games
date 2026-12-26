import type {CSSProperties} from 'react';
import {Check,LockKeyhole} from 'lucide-react';
import type {PublicScreen} from '@/lib/screen-types';
import QuizBoardArt from './games/QuizBoardArt';

export default function ScreenQuizBoard({view}:{view:PublicScreen}){
  return <section className="screen-quiz-board" aria-label="لوحة تحدّي سمرة"><div className="screen-quiz-heading"><span>تحدّي سمرة · لوحة الجولة</span><h2>{view.turnName?view.turnName+'، اختاروا السؤال':'اختاروا التحدّي'}</h2></div><div className="screen-quiz-grid" style={{'--screen-quiz-columns':view.quizCategories.length===4||view.quizCategories.length>6?4:3} as CSSProperties}>{view.quizCategories.map(category=>{
    const cells=view.board.filter(cell=>cell.categoryId===category.id),paired=new Map<number,typeof cells>();
    for(const cell of cells){const row=paired.get(cell.value??0)??[];row.push(cell);paired.set(cell.value??0,row);}
    const ordered=[...paired.entries()].sort(([a],[b])=>a-b);
    const available=cells.filter(cell=>cell.status==='open').length;
    const rail=(side:number)=><div className="screen-quiz-rail">{ordered.flatMap(([,row])=>row.filter((_,index)=>index%2===side).map(cell=><div key={cell.index} data-state={cell.status} aria-label={category.name+'، '+cell.value+' نقطة، '+({open:'متاحة',used:'مستخدمة',reserved:'محجوزة',empty:'غير متاحة'}[cell.status??'empty'])}>{cell.status==='used'?<Check size={15}/>:cell.status==='reserved'?<LockKeyhole size={15}/>:null}<b>{(cell.value??0).toLocaleString('ar-SA')}</b></div>))}</div>;
    return <article key={category.id} className="screen-quiz-ticket" data-exhausted={!available||undefined} style={{'--sq-cat':category.color??'#8065bd'} as CSSProperties}>{rail(0)}<div className="screen-quiz-art"><QuizBoardArt category={category}/><h3>{category.name}</h3><small>{available?available.toLocaleString('ar-SA')+' متاحة':'اكتملت الفئة'}</small></div>{rail(1)}</article>;
  })}</div></section>;
}
