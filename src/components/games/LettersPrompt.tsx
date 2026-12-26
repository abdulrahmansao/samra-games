import { AlignRight, LockKeyhole } from 'lucide-react';
import { arabicNumber } from '../../lib/types';

type Props = {prompt:string; frozen?:boolean; complete?:boolean; visibleWordCount?:number; totalWords?:number};

/** Only the visible prefix belongs in this component, including its accessible name. */
export default function LettersPrompt({prompt,frozen=false,complete=true,visibleWordCount,totalWords}:Props) {
  const paused=frozen&&!complete;
  return <div className="letters-prompt" data-paused={paused||undefined}>
    <h2 className="letters-question-text" dir="rtl">{prompt || '…'}{!complete&&prompt&&<span aria-hidden="true"> …</span>}</h2>
    {!complete&&<div className="letters-prompt-meta">{paused?<LockKeyhole size={15}/>:<AlignRight size={15}/>}
      <span>{paused?'توقّف ظهور الكلمات بعد ضغطة الجرس':'يظهر السؤال كلمةً بكلمة'}</span>
      {visibleWordCount!=null&&totalWords!=null&&<small>{arabicNumber(visibleWordCount)} / {arabicNumber(totalWords)}</small>}
    </div>}
  </div>;
}
