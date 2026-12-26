import {answerKey} from './answer-match';
import {normalizeLetter} from './letters-engine';

function spelling(text:string){
  return answerKey(text).replace(/ة(?=\s|$)/g,'ه').replace(/\s+/g,' ').trim();
}
function startsWithLetter(text:string,letter:string){
  const word=normalizeLetter(text);
  return word.startsWith(letter)||(word.startsWith('ال')&&word.slice(2).startsWith(letter));
}
// One edit only, counting a pair of adjacent swapped letters as one typo.
function oneTypo(left:string,right:string){
  if(left===right)return true;
  if(Math.abs(left.length-right.length)>1)return false;
  let index=0;
  while(index<Math.min(left.length,right.length)&&left[index]===right[index])index++;
  if(left.length===right.length){
    return left.slice(index+1)===right.slice(index+1)||
      left[index]===right[index+1]&&left[index+1]===right[index]&&left.slice(index+2)===right.slice(index+2);
  }
  return left.length>right.length?left.slice(index+1)===right.slice(index):left.slice(index)===right.slice(index+1);
}
function sameAnswer(written:string,expected:string){
  if(written===expected)return true;
  // Numbers and value-changing signs are never approximated. Spacing between words is harmless.
  if(!/^[\p{L} ]+$/u.test(written)||!/^[\p{L} ]+$/u.test(expected))return false;
  if(written.replaceAll(' ','')===expected.replaceAll(' ',''))return true;
  const left=written.split(' '),right=expected.split(' ');
  if(left.length!==right.length)return false;
  let edits=0;
  for(let i=0;i<left.length;i++){
    if(left[i]===right[i])continue;
    // The article does not turn a short answer into a fuzzy-match candidate.
    const a=left[i].replace(/^ال/,''),b=right[i].replace(/^ال/,'');
    if(++edits>1||Math.min(a.length,b.length)<5||a[0]!==b[0]||!oneTypo(a,b))return false;
  }
  return true;
}

/** Scoped to typed حروف answers; other games retain their stricter marking policy. */
export function lettersAnswersMatch(submitted:string,expected:string,letter:string):boolean{
  const written=spelling(submitted),solution=spelling(expected),required=normalizeLetter(letter);
  if(!written||!solution||!required||!startsWithLetter(written,required))return false;
  if(sameAnswer(written,solution))return true;
  const hasArticle=solution.startsWith('ال'),bare=hasArticle?solution.slice(2):solution;
  return normalizeLetter(bare).startsWith(required)&&sameAnswer(written,hasArticle?bare:'ال'+bare);
}
