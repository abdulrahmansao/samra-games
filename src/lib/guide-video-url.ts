export function isGuideVideoUrl(value:string):boolean {
  if(!value)return true;
  if(value.trim()!==value||value.length>1000||/[\\\s]/.test(value))return false;
  if(value.startsWith('/'))return !value.startsWith('//');
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password;}catch{return false;}
}
