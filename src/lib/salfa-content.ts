export const SALFA_MODES = ['classic','answers','drawing'] as const;
export type SalfaMode = typeof SALFA_MODES[number];
export const salfaModeLabels:Record<SalfaMode,string> = {classic:'كلاسيكي',answers:'الأجوبة',drawing:'الرسم'};
export interface SalfaTopic { id:string; name:string; icon:string; color:string; enabled:boolean; words:string[]; }
export interface SalfaPrompt { id:string; categoryId:string; question:string; outsiderQuestion:string; enabled:boolean; }

export const salfaDefaults = {
 rounds:3, discussionTime:120, answerTime:60, drawTime:30, voteTime:30, guessTime:30, maxPlayers:20,
 allowedModes:[...SALFA_MODES],introEnabled:true,soundEnabled:true,
};
export interface SalfaCatalogItem {id:string;name:string;icon:string;color:string;enabled:boolean;wordCount:number;promptCount:number;}
export function getSalfaCatalog(settings:Record<string,unknown>={}):SalfaCatalogItem[]{
 if(Array.isArray(settings.salfaCatalog))return settings.salfaCatalog as SalfaCatalogItem[];
 const topics=Array.isArray(settings.salfaTopics)?settings.salfaTopics as SalfaTopic[]:[];
 const prompts=Array.isArray(settings.salfaPrompts)?settings.salfaPrompts as SalfaPrompt[]:[];
 return topics.map(({words,...topic})=>({...topic,wordCount:words.length,promptCount:prompts.filter(p=>p.categoryId===topic.id&&p.enabled).length}));
}
export function normalizeSalfaText(value:string):string {
 return value.normalize('NFKC').replace(/[\p{M}ـ\u061c\u200e\u200f]/gu,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[؟?!.،,:؛;]/g,'').replace(/\s+/g,' ').trim().toLocaleLowerCase('ar');
}
export interface SalfaDuplicate {kind:'category'|'word'|'prompt';text:string;categoryId?:string;}
export function scanSalfaDuplicates(topics:SalfaTopic[],prompts:SalfaPrompt[]):SalfaDuplicate[] {
 const issues:SalfaDuplicate[]=[],names=new Set<string>(),allWords=new Set<string>(),questions=new Set<string>();
 for(const topic of topics){
  const name=normalizeSalfaText(topic.name);
  if(name&&names.has(name))issues.push({kind:'category',text:topic.name,categoryId:topic.id});
  names.add(name);
  for(const word of topic.words){const key=normalizeSalfaText(word);if(key&&allWords.has(key))issues.push({kind:'word',text:word,categoryId:topic.id});allWords.add(key);}
 }
 for(const prompt of prompts){
  const key=normalizeSalfaText(prompt.question)+'|'+normalizeSalfaText(prompt.outsiderQuestion);
  if(questions.has(key))issues.push({kind:'prompt',text:prompt.question,categoryId:prompt.categoryId});
  questions.add(key);
 }
 return issues;
}
