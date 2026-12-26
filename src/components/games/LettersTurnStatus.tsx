import {BookOpen,Clock3} from 'lucide-react';
import {arabicNumber} from '@/lib/types';
import './letters-turn-status.css';

interface Props {
  readingUntil:number;
  deadline:number;
  now:number;
  teamName:string;
  answerSeconds:number;
  voice?:'screen'|'listen'|'reader';
}

/** Show only the running clock. The rival receives the entire answer window after reading. */
export default function LettersTurnStatus({readingUntil,deadline,now,teamName,answerSeconds,voice='screen'}:Props){
  if(!deadline)return null;
  const reading=readingUntil>now;
  const seconds=Math.max(0,Math.ceil(((reading?readingUntil:deadline)-now)/1000));
  const heading=reading?'اكتمل السؤال':seconds?'وقت الإجابة':'انتهى وقت الإجابة';
  const instruction=reading
    ?voice==='reader'?'اقرأ بقية السؤال للفريق.':voice==='listen'?'استمعوا إلى بقية السؤال من المضيف.':'اقرؤوا باقي السؤال.'
    :'';
  return <section className="letters-turn-status" data-stage={reading?'reading':'answer'} aria-label={heading}>
    {reading?<BookOpen size={22}/>:<Clock3 size={22}/>}
    <div><strong aria-live="polite">{heading}</strong>
      <p>{reading?instruction+' بعدها يبدأ وقت الإجابة لـ «'+teamName+'» كاملًا ('+arabicNumber(answerSeconds)+' ثانية).':teamName}</p>
    </div>
    <time dateTime={'PT'+seconds+'S'} aria-label={(reading?'المتبقي للقراءة ':'المتبقي للإجابة ')+arabicNumber(seconds)+' ثانية'}>{arabicNumber(seconds)} ث</time>
  </section>;
}
