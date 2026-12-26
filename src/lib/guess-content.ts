export interface GuessCategory {id:string;name:string;icon:string;color:string;enabled:boolean;coverImageUrl?:string;}
export const GUESS_DIFFICULTIES=['beginner','easy','medium','hard','expert'] as const;
export type GuessDifficulty=typeof GUESS_DIFFICULTIES[number];
export type GuessDifficultyFilter=GuessDifficulty|'all';
export type GuessHostMode='play'|'host-only';
export const GUESS_ROUND_LIMITS=[1,3,5,10] as const;
export const GUESS_TURN_SECONDS=[15,30,45,60] as const;
export const GUESS_STRIKE_LIMITS=[1,3,5] as const;
export const guessDifficultyLabels:Record<GuessDifficultyFilter,string>={all:'كل المستويات',beginner:'مبتدئ',easy:'سهل',medium:'متوسط',hard:'صعب',expert:'خبير'};
export interface GuessCard {id:string;categoryId:string;label:string;imageUrl:string;enabled:boolean;attribution?:string;difficulty?:GuessDifficulty;aliases?:string[];}
export interface GuessCatalogItem extends GuessCategory {cardCount:number;previewImageUrl?:string;previewImages?:string[];difficultyCounts?:Record<GuessDifficulty,number>;}
export const guessDefaults={introEnabled:true,soundEnabled:true,hostMode:'play' as GuessHostMode,difficulty:'all' as GuessDifficultyFilter,roundLimit:3,turnSeconds:30,strikeLimit:3};
export function guessCardDifficulty(card:GuessCard):GuessDifficulty{return card.difficulty??'medium';}
export function guessDifficultyCount(category:GuessCatalogItem,level:GuessDifficultyFilter){return level==='all'?category.cardCount:category.difficultyCounts?.[level]??0;}

export function isGuessImageUrl(value:string):boolean {
 if(!value||value.length>1000||/[\\\s\u0000-\u001f]/u.test(value))return false;
 if(/^\/(?!\/)[A-Za-z0-9_./-]+\.(?:png|jpe?g|webp|avif|gif|svg)$/i.test(value))return !value.split('/').includes('..');
 try {const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password;} catch{return false;}
}
export function normalizeGuessText(text:string):string {
 return text.normalize('NFKC').replace(/[\p{M}ـ\u061c\u200e\u200f]/gu,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toLocaleLowerCase('ar');
}
export interface GuessDuplicate {kind:'category'|'label'|'image';text:string;categoryId?:string;}
export function scanGuessDuplicates(categories:GuessCategory[],cards:GuessCard[]):GuessDuplicate[]{
 const issues:GuessDuplicate[]=[],names=new Set<string>(),labels=new Set<string>(),images=new Set<string>();
 for(const category of categories){const key=normalizeGuessText(category.name);if(key&&names.has(key))issues.push({kind:'category',text:category.name,categoryId:category.id});names.add(key);}
 for(const card of cards){
  const label=card.categoryId+':'+normalizeGuessText(card.label),image=card.categoryId+':'+card.imageUrl.trim();
  if(card.label.trim()&&labels.has(label))issues.push({kind:'label',text:card.label,categoryId:card.categoryId});
  if(card.imageUrl.trim()&&images.has(image))issues.push({kind:'image',text:card.label||card.imageUrl,categoryId:card.categoryId});
  labels.add(label);images.add(image);
 }
 return issues;
}
export function getGuessCatalog(settings:Record<string,unknown>={}):GuessCatalogItem[]{
 if(Array.isArray(settings.guessCatalog))return settings.guessCatalog as GuessCatalogItem[];
 const categories=Array.isArray(settings.guessCategories)?settings.guessCategories as GuessCategory[]:[];
 const cards=Array.isArray(settings.guessCards)?settings.guessCards as GuessCard[]:[];
 return categories.map(category=>{
  const active=cards.filter(card=>card.categoryId===category.id&&card.enabled);
  const difficultyCounts=Object.fromEntries(GUESS_DIFFICULTIES.map(level=>[level,active.filter(card=>guessCardDifficulty(card)===level).length])) as Record<GuessDifficulty,number>;
  return {...category,cardCount:active.length,difficultyCounts,previewImages:[...new Set(active.map(card=>card.imageUrl))].slice(0,3),...(category.coverImageUrl||active[0]?{previewImageUrl:category.coverImageUrl||active[0].imageUrl}:{})};
 });
}
