import type { AppData } from './types';
type ListName = 'games'|'categories'|'questions';
type ListChange={upserts:any[];removals:string[]};
export interface PlatformPatch {settings?:AppData['settings'];games?:ListChange;categories?:ListChange;questions?:ListChange;}
const lists:ListName[]=['games','categories','questions'];
export function platformDiff(before:AppData,after:AppData):PlatformPatch {
  const patch:PlatformPatch={};
  if(JSON.stringify(before.settings)!==JSON.stringify(after.settings))patch.settings=after.settings;
  for(const name of lists){
    const old=new Map<string,any>(before[name].map(x=>[x.id,x]));const ids=new Set(after[name].map(x=>x.id));
    const upserts=after[name].filter(x=>JSON.stringify(old.get(x.id))!==JSON.stringify(x));
    const removals=before[name].filter(x=>!ids.has(x.id)).map(x=>x.id);
    if(upserts.length||removals.length)patch[name]={upserts,removals};
  }
  return patch;
}
export function applyPlatformPatch(before:AppData,patch:PlatformPatch):AppData{
  const result:AppData={...before,settings:patch.settings??before.settings};
  for(const key of lists){
    const update=patch[key];
    if(!update)continue;
    if(!Array.isArray(update.upserts)||!Array.isArray(update.removals))throw new Error('صيغة التعديل غير صالحة.');
    const rows = new Map<string,any>(before[key].map(x=>[x.id,x]));
    for(const id of update.removals)rows.delete(id);
    for(const x of update.upserts){if(!x || typeof x.id!=='string')throw new Error('عنصر غير صالح.');rows.set(x.id,x);}
    (result[key] as any)=Array.from(rows.values());
  }
  return result;
}
