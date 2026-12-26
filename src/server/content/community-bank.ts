import type {AppData,Question,Category} from '@/lib/types';
import {normalizedQuestionText} from '@/lib/question-duplicates';
import {canonicalQuestionAlias} from '@/lib/question-aliases';
import rows from './community-bank-20261113.json';
import categories from './community-bank-categories.json';

// Optional local question pack. Kept server-side; never imported by player UI.
export const communityQuestions=rows as Question[];
const globalKey=(q:Question)=>q.format==='charade'?'charade:'+normalizedQuestionText(q.answer):canonicalQuestionAlias(normalizedQuestionText(q.question));

export function importCommunityBank(previous:AppData){
  const questions=[...previous.questions],nextCategories=[...previous.categories];
  const ids=new Set(questions.map(q=>q.id)),keys=new Set(questions.map(globalKey));
  const mapped=new Map<string,string>();
  for(const category of categories as Category[]){
    const existing=nextCategories.find(c=>c.id===category.id||normalizedQuestionText(c.name)===normalizedQuestionText(category.name));
    if(existing)mapped.set(category.id,existing.id);
    else{nextCategories.push({...category});mapped.set(category.id,category.id);}
  }
  const categoryIds=new Set(nextCategories.map(c=>c.id));
  let added=0,duplicates=0,review=0;
  for(const candidate of communityQuestions){
    const key=globalKey(candidate);
    if(ids.has(candidate.id)||keys.has(key)){duplicates++;continue;}
    const categoryId=mapped.get(candidate.categoryId)??candidate.categoryId;
    // Never resurrect a removed administrator category or attach an orphaned question.
    if(!categoryIds.has(categoryId)){review++;continue;}
    const question={...candidate,categoryId,...(candidate.options?{options:[...candidate.options]}:{})};
    questions.push(question);ids.add(question.id);keys.add(key);added++;
  }
  return {data:{...previous,categories:nextCategories,questions},summary:{
    sourceRows:610,candidates:communityQuestions.length,added,duplicates:280+duplicates,disabled:0,review,
  }};
}
