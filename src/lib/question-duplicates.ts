import type { Question } from './types';
import { canonicalQuestionAlias } from './question-aliases';

/** Ignore spelling and formatting noise, but keep content-bearing tokens. */
export function normalizedQuestionText(text: string): string {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[\p{M}ـ\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g,'ي')
    .replace(/٫/g,'.').replace(/٪/g,'%').replace(/−/g,'-')
    .replace(/(^|\s)-(?![\p{N}])(?=\s|$)/gu,' ')
    .replace(/(?<![\p{L}\p{N}])\.(?![a-z])|(?<=\D)\.(?![a-z\d])|(?<=\d)\.(?!\d)/gu,' ')
    .replace(/[^\p{L}\p{N}\s+._#/%=×÷<>^*-]/gu,' ')
    .replace(/\s+/g,' ').trim();
}
type DuplicateSource = Pick<Question,'game'|'question'|'answer'|'format'>;
export function duplicateKey(item: DuplicateSource): string {
  const charade = item.game === 'quiz' && item.format === 'charade';
  const normalized=normalizedQuestionText(charade ? item.answer : item.question);
  return [item.game, charade ? 'charade' : 'text', charade ? normalized : canonicalQuestionAlias(normalized)].join('|');
}
export interface DuplicateGroup { key: string; items: Question[]; conflictingAnswers: boolean }
export function scanQuestionDuplicates(questions: Question[]): DuplicateGroup[] {
  const groups = new Map<string,Question[]>();
  for (const question of questions) {
    const key = duplicateKey(question);
    const group = groups.get(key);
    if (group) group.push(question); else groups.set(key,[question]);
  }
  return [...groups].filter(([,items])=>items.length>1).map(([key,items])=>({
    key, items, conflictingAnswers:new Set(items.map(q=>normalizedQuestionText(q.answer))).size > 1,
  }));
}
/** Reject a new duplicate without blocking edits to data that already contained a duplicate. */
export function findNewQuestionDuplicates(before: Question[], after: Question[]): DuplicateGroup[] {
  const oldKeys = new Map(before.map(q=>[q.id, duplicateKey(q)]));
  return scanQuestionDuplicates(after).filter(group=>group.items.some(q=>oldKeys.get(q.id)!==group.key));
}
export interface SkippedQuestion { incoming: Question; existing: Question; reason: 'text' | 'id' }
export function deduplicateIncoming(existing: Question[], incoming: Question[]): {accepted: Question[]; duplicates: SkippedQuestion[]} {
  const byText = new Map(existing.map(q=>[duplicateKey(q),q]));
  const byId = new Map(existing.map(q=>[q.id,q]));
  const accepted: Question[] = [], duplicates: SkippedQuestion[] = [];
  for (const q of incoming) {
    const key = duplicateKey(q);
    const match = byText.get(key) ?? byId.get(q.id);
    if (match) { duplicates.push({incoming:q,existing:match,reason:byText.has(key)?'text':'id'}); continue; }
    accepted.push(q); byText.set(key,q); byId.set(q.id,q);
  }
  return {accepted,duplicates};
}

export interface SimilarQuestions { left: Question; right: Question; kind: 'across-games'|'similar-wording' }
/** Review hints only. Two questions can deliberately ask different things with similar words. */
export function findSimilarQuestions(questions: Question[], limit = 80): SimilarQuestions[] {
  const result: SimilarQuestions[] = [];
  const seenText = new Map<string,Question>();
  const byWord = new Map<string,number[]>();
  const tokenSets: Set<string>[] = [];
  const normalized: string[] = [];
  const ignored = new Set(['في','هو','هي','ما','من','الي','علي','الذي','التي','اسم','ماذا','اي']);
  for (const [index,q] of questions.entries()) {
    const text=normalizedQuestionText(q.format==='charade'?q.answer:q.question);
    normalized[index]=text;
    const old=seenText.get(text);
    if(old&&old.game!==q.game&&q.format!=='charade') {
      result.push({left:old,right:q,kind:'across-games'}); if(result.length===limit)return result;
    } else if(!old){seenText.set(text,q);}
    const tokens=new Set(text.split(' ').filter(w=>w && !ignored.has(w)));
    tokenSets[index]=tokens;
    if(q.format==='charade'||tokens.size<5)continue;
    const possible=new Set<number>();
    for(const word of tokens)for(const other of byWord.get(word)??[])possible.add(other);
    for(const other of possible) {
      const prior=questions[other], previous=tokenSets[other];
      if(prior.game!==q.game||normalized[other]===text||Math.abs(previous.size-tokens.size)>1)continue;
      const numbers=(v:string)=>v.match(/\d+(?:\.\d+)?/g)?.join(',')??'';
      if(numbers(normalized[other])!==numbers(text))continue;
      let shared=0;for(const word of tokens)if(previous.has(word))shared++;
      if(shared/(previous.size+tokens.size-shared)>=0.8) {
        result.push({left:prior,right:q,kind:'similar-wording'}); if(result.length===limit)return result;
      }
    }
    for(const word of tokens) {
      const ids=byWord.get(word)??[];ids.push(index);byWord.set(word,ids);
    }
  }
  return result;
}
