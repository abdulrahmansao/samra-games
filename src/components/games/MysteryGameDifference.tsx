'use client';

import {useRef} from 'react';
import {ArrowLeftRight, Check, Info, Moon, Sun, UsersRound, X} from 'lucide-react';
import './mystery-game-difference.css';

/** Public rules only; safe to open on the shared screen during any phase. */
export default function MysteryGameDifference({game}:{game:'mafia'|'jarimah'}){
  const dialog=useRef<HTMLDialogElement>(null);
  return <div className="mystery-difference">
    <button type="button" className="mystery-difference-trigger" aria-label="الفرق بين لعبة المافيا ولعبة لغز منتصف الليل" aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}><Info size={17}/><span>الفرق بين لعبة المافيا ولعبة لغز منتصف الليل</span></button>
    <dialog ref={dialog} className="mystery-difference-dialog" aria-labelledby={'mystery-difference-title-'+game} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
      <div className="mystery-difference-content" dir="rtl">
        <header><span><ArrowLeftRight size={18}/>نفس جو الغموض، وقواعد مختلفة</span><button type="button" aria-label="إغلاق شرح الفرق" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
        <h2 id={'mystery-difference-title-'+game}>وش الفرق؟</h2>
        <div className="mystery-difference-grid">
          <section className={game==='mafia'?'is-current':''}><span className="mystery-difference-symbol"><Moon size={25}/></span><h3>مافيا {game==='mafia'&&<small><Check size={12}/>تلعبها الآن</small>}</h3><b>ليالٍ متعددة، والأدوار ثابتة</b><ul><li>المافيا تختار ضحية كل ليلة، والطبيب يحمي والمحقق يتحقق.</li><li>تتناقشون وتصوّتون بالنهار. المستبعَد يكمل كمشاهد.</li><li>تفوز المدينة بإخراج كل المافيا. وتفوز المافيا إذا ساوت بقية الأحياء عددًا.</li></ul></section>
          <section className={game==='jarimah'?'is-current':''}><span className="mystery-difference-symbol"><Sun size={25}/></span><h3>لغز منتصف الليل {game==='jarimah'&&<small><Check size={12}/>تلعبها الآن</small>}</h3><b>ليلة واحدة، والبطاقات قد تتبدّل</b><ul><li>كل شخصية تنفّذ حركتها سرًا. المجرم يعرف رفاقه؛ لا يختار ضحية.</li><li>تتناقشون مرة، ثم تصوّتون. لا يُستبعَد أحد أثناء الليل.</li><li>بطاقتك الأخيرة تحدد فريقك وفوزك، حتى لو تبدّلت دون علمك.</li></ul></section>
        </div>
        <p className="mystery-difference-note"><UsersRound size={17}/>في اللعبتين: خلك مقنع، واسمع كلام الباقين قبل التصويت.</p>
        <button type="button" className="mystery-difference-done" onClick={()=>dialog.current?.close()}>واضح، نكمل اللعب <Check size={17}/></button>
      </div>
    </dialog>
  </div>;
}
