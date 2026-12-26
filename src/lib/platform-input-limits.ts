/** Bound parser work before detailed schema validation. The request body is also byte-limited. */
export function platformInputWithinLimits(value:unknown):boolean {
  const pending:Array<{value:unknown;depth:number}>=[{value,depth:0}];
  let nodes=0;
  while(pending.length){
    const current=pending.pop()!;
    if(++nodes>120_000||current.depth>12)return false;
    if(current.value===null||typeof current.value!=='object')continue;
    if(Array.isArray(current.value)){
      if(current.value.length>5000)return false;
      for(const entry of current.value)pending.push({value:entry,depth:current.depth+1});
    }else{
      const keys=Object.keys(current.value);
      if(keys.length>200)return false;
      for(const key of keys)pending.push({value:(current.value as Record<string,unknown>)[key],depth:current.depth+1});
    }
    if(pending.length+nodes>120_000)return false;
  }
  return true;
}
