export type CellOwner = 0 | 1 | null;
export interface LetterCell { letter: string; owner: CellOwner; }
export function normalizeLetter(letter: string): string { return letter.trim().replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ت').replace(/[\u064B-\u065F]/g,''); }
export function neighbors(index:number, size=5):number[]{
  const r=Math.floor(index/size),c=index%size;
  const diagonal=r%2 ? [[-1,0],[-1,1],[1,0],[1,1]] : [[-1,-1],[-1,0],[1,-1],[1,0]];
  return [[0,-1],[0,1],...diagonal].map(([dr,dc])=>[r+dr,c+dc]).filter(([rr,cc])=>rr>=0&&rr<size&&cc>=0&&cc<size).map(([rr,cc])=>rr*size+cc);
}
export function winningPath(cells:LetterCell[],team:0|1,size=5):number[]{
  const starts=cells.map((_,i)=>i).filter(i=>cells[i].owner===team&&(team===0?i%size===0:Math.floor(i/size)===0));
  const queue=starts.map(i=>[i]);const seen=new Set(starts);
  while(queue.length){const path=queue.shift()!;const last=path[path.length-1];if(team===0?last%size===size-1:Math.floor(last/size)===size-1)return path;
    for(const next of neighbors(last,size)){if(cells[next].owner===team&&!seen.has(next)){seen.add(next);queue.push([...path,next]);}}
  }return [];
}

export function letterBoardOutcome(cells:LetterCell[],size:number):{winner:0|1|null;path:number[]}{
  for(const team of [0,1] as const){
    const path=winningPath(cells,team,size);
    if(path.length)return {winner:team,path};
  }
  return {winner:null,path:[]};
}

export interface CaptureRecord {
  letter:string;
  team:CellOwner;
  correction?:boolean;
  question?:string;
  answer?:string;
}

// Each snapshot shares the board's letters, so new saves need only an ownership string per move.
export function packLetterBoard(cells:LetterCell[]):string {
  return cells.map(c=>c.owner===null?'-':String(c.owner)).join('');
}

export function unpackLetterBoard(raw:unknown,board:LetterCell[]):unknown {
  if(typeof raw!=='string')return raw;
  if(raw.length!==board.length||/[^01-]/.test(raw))return null;
  return board.map((cell,i)=>({...cell,owner:raw[i]==='-'?null:raw[i]==='0'?0:1}));
}

// Previous board snapshots recover both ordinary captures and host corrections.
export function captureHistory(history:LetterCell[][], cells:LetterCell[], saved:unknown):CaptureRecord[] {
  return history.flatMap((prev,turn)=>{
    const next=history[turn+1]||cells;
    const index=next.findIndex((cell,i)=>prev[i].owner!==cell.owner);
    if(index<0)return [];
    const {letter,owner}=next[index],move:CaptureRecord={letter,team:owner};
    const detail=Array.isArray(saved)?saved[turn]:undefined;
    const matching=detail?.team===owner&&detail.letter===letter;
    if(owner===null||prev[index].owner!==null||(matching&&detail.correction===true))move.correction=true;
    else if(matching&&typeof detail.question==='string'&&typeof detail.answer==='string'){
      move.question=detail.question;move.answer=detail.answer;
    }
    return [move];
  });
}
