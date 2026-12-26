import {JARIMAH_ROLES,LEGACY_ROLE_NAMES,currentJarimahDeck,currentJarimahNames,currentRoleName} from './jarimah-roles';
import type {AppData} from './types';

export const GAME_NAMES={quiz:'تحدّي سمرة',jarimah:'لغز منتصف الليل'} as const;
const oldTitles:Record<string,readonly string[]>={quiz:['سين جيم'],jarimah:['ليلة الجريمة','مين المتورّط؟','مين المتورط؟']};
export function currentGameTitle(kind:string,title:string):string {
  return oldTitles[kind]?.includes(title)?GAME_NAMES[kind as keyof typeof GAME_NAMES]:title;
}
function gameCopy(text:string){
  for(const kind of ['quiz','jarimah'] as const)for(const old of oldTitles[kind])text=text.replaceAll(old,GAME_NAMES[kind]);
  return text;
}
function roleCopy(text:string){
  for(const role of JARIMAH_ROLES)for(const old of LEGACY_ROLE_NAMES[role.id])text=text.replaceAll(old,role.name);
  return text.replaceAll('القتلة','المجرمين').replaceAll('قاتل','مجرم')
    .replaceAll('اختاري لاعبين','اختر لاعبين').replaceAll('لتبدّلي','لتبدّل').replaceAll('بدّلي بطاقتي','بدّل بطاقتي')
    .replaceAll('تأكّدي','تأكّد').replaceAll('أخفيها','أخفها').replaceAll('تنامين','تنام').replaceAll('استمعي','استمع').replaceAll('صوّتي','صوّت');
}
function savedRoleNote(text:string):string {
  if(text.startsWith('القتلة هم: '))return 'المجرمون هم: '+text.slice('القتلة هم: '.length);
  if(text==='أنت القاتل الوحيد')return 'أنت المجرم الوحيد';
  if(text==='لا يوجد قاتل بين اللاعبين.')return 'لا يوجد مجرم بين اللاعبين.';
  // Match only machine-generated role positions; player names in the same note stay verbatim.
  for(const role of JARIMAH_ROLES)for(const old of LEGACY_ROLE_NAMES[role.id]){
    if((text.startsWith('نسخت بطاقة ')||text.startsWith('آخر الليل، بطاقتك الآن '))&&text.endsWith('«'+old+'».'))text=text.slice(0,-old.length-3)+'«'+role.name+'».';
    if(text.startsWith('فحصت بطاقة ')&&text.endsWith(': '+old+'.'))text=text.slice(0,-old.length-1)+role.name+'.';
    if(text.startsWith('رأيت في الوسط '))for(let i=1;i<=3;i++)text=text.replaceAll(i+': '+old+'،',i+': '+role.name+'،').replaceAll(i+': '+old+'.',i+': '+role.name+'.');
  }
  return text;
}

/** Scoped presentation upgrade. Never walks question banks, player names or arbitrary strings. */
export function upgradeGameNames(data:AppData):AppData {
  const games=data.games.map(game=>{
    const settings={...game.settings};
    for(const key of ['guideTitle','guideIntro','guideSteps'])if(typeof settings[key]==='string'){
      const text=gameCopy(settings[key] as string);settings[key]=game.engine==='jarimah'?roleCopy(text):text;
    }
    if(game.engine==='jarimah'){
      delete settings.roleNameDrunk;
      for(const role of JARIMAH_ROLES)settings[role.key]=currentRoleName(role.id,settings[role.key]);
    }
    return {...game,title:currentGameTitle(game.engine,game.title),description:gameCopy(game.description),settings};
  });
  const settings={...data.settings};
  if(settings.subscriptionFaq3Answer)settings.subscriptionFaq3Answer=gameCopy(settings.subscriptionFaq3Answer);
  if(settings.audioLibrary){
    settings.audioLibrary={...settings.audioLibrary};
    delete settings.audioLibrary['jarimah.narration.drunk'];
    for(const [old,key] of [['salfa.introNight','salfa.introSalfa'],['guess.introLive','guess.introGuess']]){
      if(settings.audioLibrary[old]&&!settings.audioLibrary[key])settings.audioLibrary[key]=settings.audioLibrary[old];
      delete settings.audioLibrary[old];
    }
    for(const [key,clip] of Object.entries(settings.audioLibrary))if(clip?.script){
      const text=gameCopy(clip.script);
      settings.audioLibrary[key]={...clip,script:key.startsWith('jarimah.')?roleCopy(text):text};
    }
  }
  return {...data,games,settings};
}

/** Supports room state, offline saves and controlled shared-night envelopes. */
export function upgradeSavedGameNames<T>(kind:string,value:T):T {
  if(!value||typeof value!=='object'||Array.isArray(value)||!['quiz','jarimah'].includes(kind))return value;
  const next={...value} as Record<string,any>;
  for(const key of ['title','sessionName'])if(typeof next[key]==='string')next[key]=currentGameTitle(kind,next[key]);
  if(next.options&&typeof next.options.title==='string')next.options={...next.options,title:currentGameTitle(kind,next.options.title)};
  if(kind==='jarimah'){
    if(next.names&&!Array.isArray(next.names)&&typeof next.names==='object')next.names=currentJarimahNames(next.names);
    if(next.notes&&typeof next.notes==='object')next.notes=Object.fromEntries(Object.entries(next.notes).map(([id,notes])=>[id,Array.isArray(notes)?notes.map(text=>typeof text==='string'?savedRoleNote(text):text):notes]));
    if(next.observations&&typeof next.observations==='object')next.observations=Object.fromEntries(Object.entries(next.observations).map(([id,items])=>[id,Array.isArray(items)?items.map(item=>item?.kind==='peers'&&typeof item.message==='string'?{...item,message:savedRoleNote(item.message)}:item):items]));
    if(next.phase==='lobby'&&Array.isArray(next.deck))next.deck=currentJarimahDeck(next.deck);
    if(next.game&&typeof next.game==='object')next.game=upgradeSavedGameNames(kind,next.game);
    if(next.controlledShared&&next.night)next.night=upgradeSavedGameNames(kind,next.night);
  }
  return next as T;
}
