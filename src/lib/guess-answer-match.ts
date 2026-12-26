import type {GuessCard} from './guess-content';

const key=(value:string)=>value.normalize('NFKD').toLocaleLowerCase('ar')
  .replace(/[\p{M}ـ\u061c\u200e\u200f]/gu,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي')
  .replace(/ة(?=\s|$)/g,'ه').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/^ال/,'').replace(/\s/g,'');
const names=(card:GuessCard)=>[card.label,...(card.aliases??[])].map(key).filter(Boolean);
function oneTypo(a:string,b:string){
  if(Math.min(a.length,b.length)<5||a[0]!==b[0]||Math.abs(a.length-b.length)>1)return false;
  let i=0;while(i<Math.min(a.length,b.length)&&a[i]===b[i])i++;
  if(a.length===b.length)return a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
  return a.length>b.length?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1);
}
/** A known different name is always wrong. Only one unambiguous minor typo is tolerated. */
export function guessAnswerMatches(submitted:string,target:GuessCard,bank:GuessCard[]):boolean{
  const answer=key(submitted);if(!answer)return false;
  if(names(target).includes(answer))return true;
  if(bank.some(card=>card.id!==target.id&&names(card).includes(answer)))return false;
  const matches=bank.filter(card=>names(card).some(name=>oneTypo(answer,name)));
  return matches.length===1&&matches[0].id===target.id;
}
