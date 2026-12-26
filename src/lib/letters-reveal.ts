// Both the shared-screen host and the room server use the same reveal and answer times.
export const LETTERS_TURN_MS = 10_000;
export const REVEAL_WORD_MS = 850;
export function letterWords(prompt:string):string[]{return prompt.trim().split(/\s+/u).filter(Boolean);}
export function revealedWordCount(total:number,revealStartAt:number,now:number):number{
  return Math.max(0,Math.min(total,1+Math.floor((now-revealStartAt)/REVEAL_WORD_MS)));
}
export function visibleLetterWords(prompt:string,revealStartAt:number,now:number):number{
  return revealedWordCount(letterWords(prompt).length,revealStartAt,now);
}
export function lettersAnswerSeconds(value:unknown):number{
  const seconds=typeof value==='number'||typeof value==='string'?Number(value):NaN;
  return Number.isInteger(seconds)&&seconds>=10&&seconds<=120?seconds:10;
}
export function lettersReadingMs(remainingWords:number):number{
  return remainingWords>0?Math.min(5000,Math.max(1500,remainingWords*350)):0;
}
