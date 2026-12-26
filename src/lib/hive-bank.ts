import {canonicalQuestionAlias} from './question-aliases';
import {normalizedQuestionText} from './question-duplicates';
import type {AppData,Question} from './types';

export {minimumHiveQuestions} from './room-types';

// Deduplicate before selecting categories. Each visible category count then
// corresponds to the precise set of questions that selecting it adds to a room.
export function hiveQuestions(data:Pick<AppData,'categories'|'questions'>,categoryIds?:readonly string[]):Question[]{
  const enabled=new Set(data.categories.filter(c=>c.enabled).map(c=>c.id));
  const selected=categoryIds?new Set(categoryIds):null;
  const seen=new Set<string>();
  return data.questions.filter(q=>{
    if(!q.enabled||!enabled.has(q.categoryId)||(q.game!=='quiz'&&q.game!=='live')||
      q.format==='charade'||!q.answer.trim()||!['easy','medium','hard'].includes(q.difficulty))return false;
    const key=canonicalQuestionAlias(normalizedQuestionText(q.question));
    if(!key||seen.has(key))return false;
    seen.add(key);
    return !selected||selected.has(q.categoryId);
  });
}
