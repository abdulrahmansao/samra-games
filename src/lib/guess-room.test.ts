import {describe,expect,it} from 'vitest';
import {actGuess,guessCanJoin,initializeGuess,viewGuess,type GuessState} from './guess-room';
import {defaultGuessCategories,defaultGuessCards,defaultGuessSettings,upgradeGuessSettings} from './guess-bank';
import {getGuessCatalog,GUESS_DIFFICULTIES,scanGuessDuplicates,type GuessCard,type GuessCategory} from './guess-content';
import type {AppData,GameConfig} from './types';
import {appDataSchema} from './platform-validation';
import {seedData} from './seed';

const host={id:'_host',host:true};
const platform={} as AppData;
const config={id:'test-guess',engine:'guess',title:'تحدي الصور',description:'',enabled:true,badge:'',players:'2',duration:'',color:'#7655b4',order:0,settings:defaultGuessSettings} satisfies GameConfig;
const fresh=(state:GuessState)=>({phase:state.phase,round:state.round,stageSeq:state.stageSeq});
function joined(options:Record<string,unknown>={}){
 const state=initializeGuess(config,{categoryId:'world-flags',...options},platform);
 state.players.push({id:'guest-a',name:'أمل'});
 if(options.hostMode==='host-only')state.players.push({id:'guest-b',name:'سارة'});
 return state;
}
function ready(state:GuessState){
 let next=state;
 for(const player of state.players)next=actGuess(next,{id:player.id,host:player.id==='_host'},'ready',fresh(next));
 return next;
}

describe('guess host roles and private projections',()=>{
 it('allows a host-only account to start two other players without receiving either secret',()=>{
  const lobby=joined({hostMode:'host-only'});
  expect(lobby.players.map(p=>p.id)).toEqual(['guest-a','guest-b']);
  expect(guessCanJoin(lobby)).toBe(false);
  expect(viewGuess(lobby,host).self.participating).toBe(false);
  const state=actGuess(lobby,host,'start',{});
  const publicHost=viewGuess(state,host);
  expect(publicHost.self.card).toBeNull();
  expect(publicHost.self.canAdvance).toBe(false);
  expect(publicHost).not.toHaveProperty('bank');
  expect(publicHost).not.toHaveProperty('secrets');
  for(const card of Object.values(state.secrets))expect(JSON.stringify(publicHost)).not.toContain(card.imageUrl);
  const playerView=viewGuess(state,{id:'guest-a',host:false});
  expect(playerView.self.card?.id).toBe(state.secrets['guest-a'].id);
  expect(JSON.stringify(playerView)).not.toContain(state.secrets['guest-b'].imageUrl);
 });

 it('does not let a non-playing host ready, guess, or take a player turn',()=>{
  const state=actGuess(joined({hostMode:'host-only'}),host,'start',{});
  expect(()=>actGuess(state,host,'ready',fresh(state))).toThrow('تدير التحدّي فقط');
  const playing=ready(state);
  expect(playing.phase).toBe('playing');
  expect(()=>actGuess(playing,host,'claim',fresh(playing))).toThrow('تدير التحدّي فقط');
  expect(()=>actGuess(playing,host,'nextTurn',fresh(playing))).toThrow('تدير التحدّي فقط');
  expect(()=>actGuess(playing,host,'finish',{...fresh(playing),winnerId:'_host'})).toThrow('حدّد الفائز');
  expect(()=>actGuess(playing,host,'finish',{...fresh(playing),winnerId:'guest-a'})).toThrow('تلقائيًا');
  playing.turnPlayerId='guest-a';
  const result=actGuess(playing,{id:'guest-a',host:false},'guess',{...fresh(playing),answer:playing.secrets['guest-b'].label});
  expect(result.scores['guest-a']).toBe(1);
  expect(viewGuess(result,host).result?.cards).toHaveLength(2);
 });

 it('requires both actual participants, and only the authenticated host can manage them',()=>{
  const state=initializeGuess(config,{hostMode:'host-only'},platform);
  expect(guessCanJoin(state)).toBe(true);
  expect(()=>actGuess(state,host,'start',{})).toThrow('يحتاج التحدّي لاعبين');
  state.players.push({id:'guest-a',name:'أمل'});
  expect(()=>actGuess(state,host,'start',{})).toThrow('يحتاج التحدّي لاعبين');
  expect(()=>actGuess(state,{id:'guest-a',host:false},'kick',{target:'guest-a'})).toThrow('صلاحيات المضيف');
  expect(()=>actGuess(state,{id:'guest-a',host:true},'start',{})).toThrow('انضم');
  expect(()=>viewGuess(state,{id:'_host',host:false})).toThrow('انضم');
  expect(()=>viewGuess(state,{id:'outsider',host:false})).toThrow('انضم');
  expect(actGuess(state,host,'kick',{target:'guest-a'}).players).toHaveLength(0);
 });

 it('keeps existing rooms and participating-host games playable',()=>{
  const state=joined();
  delete state.rulesVersion;delete state.hostMode;delete state.difficulty;delete state.roundLimit;delete state.seriesId;
  const started=actGuess(state,host,'start',{});
  expect(viewGuess(started,host).self.card).not.toBeNull();
  expect(viewGuess(started,host).roundLimit).toBe(100);
  expect(ready(started).phase).toBe('playing');
 });
});

describe('guess difficulty and bounded series',()=>{
 it.each(GUESS_DIFFICULTIES)('deals only the selected %s difficulty',difficulty=>{
  const lobby=joined({difficulty});
  expect(lobby.bank).toHaveLength(2);
  expect(lobby.bank.every(card=>card.difficulty===difficulty)).toBe(true);
  const state=actGuess(lobby,host,'start',{});
  expect(new Set(Object.values(state.secrets).map(card=>card.id)).size).toBe(2);
 });

 it('rejects forged options and banks with too few matching cards',()=>{
  for(const options of [{difficulty:'impossible'},{hostMode:'spectator-admin'},{roundLimit:1000},{roundLimit:'3'}]){
   expect(()=>initializeGuess(config,options,platform)).toThrow();
  }
  expect(()=>initializeGuess({...config,settings:{...config.settings,guessCards:defaultGuessCards.slice(0,1)}},{categoryId:'football'},platform)).toThrow('صورتين');
 });

 it('ends at the chosen limit, keeps the series id across rounds, and changes it only for a new series',()=>{
  let state=joined({roundLimit:3,hostMode:'host-only'});
  const seriesId=state.seriesId;
  state=actGuess(state,host,'start',{});
  for(let round=1;round<=3;round++){
   state=ready(state);
   state.turnPlayerId='guest-a';
   state=actGuess(state,{id:'guest-a',host:false},'guess',{...fresh(state),answer:state.secrets['guest-b'].label});
   expect(state.seriesId).toBe(seriesId);
   expect(viewGuess(state,host).seriesComplete).toBe(round===3);
   if(round<3)state=actGuess(state,host,'playAgain',fresh(state));
  }
  expect(state.scores['guest-a']).toBe(3);
  expect(()=>actGuess(state,host,'playAgain',fresh(state))).toThrow('اكتملت جولات');
  const reset=actGuess(state,host,'restart',fresh(state));
  expect(reset.seriesId).not.toBe(seriesId);
  expect(reset.phase).toBe('lobby');
  expect(reset.round).toBe(0);
 });
});

describe('guess catalogue upgrades',()=>{
 it('adds populated categories and difficulty counts without duplicate cards inside a category',()=>{
  expect(defaultGuessCategories).toHaveLength(8);
  expect(defaultGuessCards).toHaveLength(122);
  expect(scanGuessDuplicates(defaultGuessCategories,defaultGuessCards)).toEqual([]);
  const catalogue=getGuessCatalog(defaultGuessSettings);
  expect(catalogue.every(category=>category.cardCount>=2)).toBe(true);
  const flags=catalogue.find(category=>category.id==='world-flags')!;
  expect(GUESS_DIFFICULTIES.every(level=>flags.difficultyCounts?.[level]===2)).toBe(true);
  const data={...seedData,games:[config]};
  expect(appDataSchema.safeParse(data).success).toBe(true);
 });

 it('preserves admin edits and disabled/deleted content while adding genuinely new images',()=>{
  const categories=defaultGuessCategories.filter(category=>['football','animals','food','objects','places'].includes(category.id)).map(category=>({...category}));
  const cards=defaultGuessCards.filter(card=>categories.some(category=>category.id===card.categoryId)).map(card=>({...card}));
  const messi=cards.find(card=>card.id==='guess-messi')!;
  messi.label='اسم معدّل';messi.enabled=false;messi.difficulty='expert';
  categories.find(category=>category.id==='animals')!.enabled=false;
  const settings={guessCategories:categories,guessCards:cards.filter(card=>card.id!=='guess-salah'),roundLimit:5};
  const upgraded=upgradeGuessSettings(settings);
  const nextCards=upgraded.guessCards as GuessCard[];
  expect(nextCards.find(card=>card.id==='guess-messi')).toEqual(messi);
  expect(nextCards.some(card=>card.id==='guess-salah'||card.id==='arab-stars-salah')).toBe(false);
  expect((upgraded.guessCategories as GuessCategory[]).some(category=>category.id==='birds')).toBe(false);
  expect(upgraded.roundLimit).toBe(5);
  expect(upgradeGuessSettings(upgraded)).toEqual(upgraded);
 });

 it('does not introduce an identically named category over a custom admin category',()=>{
  const upgraded=upgradeGuessSettings({guessCategories:[{id:'custom-flags',name:'أعلام ودول',icon:'Flag',color:'#658fb6',enabled:false}],guessCards:[]});
  expect((upgraded.guessCategories as GuessCategory[]).map(category=>category.id)).toEqual(['custom-flags','vehicles','instruments']);
  expect((upgraded.guessCards as GuessCard[]).every(c=>['vehicles','instruments'].includes(c.categoryId))).toBe(true);
 });
});
