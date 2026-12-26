import {describe,expect,it} from 'vitest';
import {actGuess,initializeGuess,viewGuess,guessClockAt,settleGuessClock,type GuessState} from './guess-room';
import {guessAnswerMatches} from './guess-answer-match';
import {defaultGuessSettings,upgradeGuessSettings} from './guess-bank';
import {guessAssetCards} from './guess-assets';
import {getGuessCatalog,type GuessCard,type GuessCategory} from './guess-content';
import {publicScreen} from './public-screen';
import {seedData} from './seed';
import {appDataSchema} from './platform-validation';

const host={id:'_host',host:true},other={id:'guest',host:false},now=100000;
const config={...seedData.games.find(g=>g.engine==='guess')!,settings:defaultGuessSettings};
const payload=(s:GuessState,extra={})=>({phase:s.phase,round:s.round,stageSeq:s.stageSeq,...extra});
function start(extra={}){const s=initializeGuess(config,{categoryId:'football',...extra},seedData);s.players.push({id:other.id,name:'سالم'});return actGuess(s,host,'start',{},now);}
function play(s=start()){for(const p of s.players)s=actGuess(s,{id:p.id,host:p.id==='_host'},'ready',payload(s),now);s.turnPlayerId='_host';return s;}
const act=(s:GuessState,action:string,extra={},actor=host,time=now)=>actGuess(s,actor,action,payload(s,extra),time);

describe('timed phone image duel',()=>{
 it('gives each side a full server-timed turn; answering ends it immediately',()=>{
  const s=play();expect(guessClockAt(s)).toBe(now+30000);
  const next=act(s,'answer',{answer:'yes'},other,now+5000);
  expect(next.turnPlayerId).toBe('guest');expect(next.deadline).toBe(now+35000);
  expect(next.strikes).toEqual({_host:0,guest:0});expect(next.lastEvent?.kind).toBe('yes');
  expect(()=>act(s,'answer',{answer:'yes'},host)).toThrow('اللاعب الآخر');
 });
 it('settles once at the deadline and rejects a late winning guess without charging a strike',()=>{
  const s=play();expect(settleGuessClock(s,now+29999)).toBe(s);
  const expired=settleGuessClock(s,now+30000);expect(expired.turnPlayerId).toBe('guest');expect(expired.turnNumber).toBe(2);expect(expired.strikes?._host).toBe(0);
  expect(settleGuessClock(expired,now+30000)).toBe(expired);
  const late=act(s,'guess',{answer:s.secrets.guest.label},host,now+30000);expect(late.phase).toBe('playing');expect(late.scores._host).toBe(0);
  expect(settleGuessClock(s,now+500000).turnNumber).toBe(2);
 });
 it('rejects forged, wrong-turn and old-stage guesses and never lets the host award points',()=>{
  const s=play();expect(()=>act(s,'guess',{answer:s.secrets._host.label},other)).toThrow('دورك');
  expect(()=>act(s,'claim')).toThrow('اكتب تخمينك');
  expect(()=>act(s,'finish',{winnerId:'_host'})).toThrow('تلقائيًا');
  expect(()=>act(s,'guess',{answer:'',winnerId:'_host'})).toThrow();
  expect(()=>act(s,'guess',{answer:'a'.repeat(81)})).toThrow();
  const next=act(s,'nextTurn');expect(()=>actGuess(next,host,'guess',payload(s,{answer:s.secrets.guest.label}),now)).toThrow('تغيّر الدور');
  expect(()=>act(s,'guess',{answer:'ميسي'},{id:'outsider',host:false})).toThrow('انضم');
 });
 it('counts failed typed names and ends at the configured strike limit',()=>{
  let s=play(start({strikeLimit:3}));
  for(let n=1;n<=3;n++){
   s=act(s,'guess',{answer:'اسم خاطئ تمامًا'});expect(s.strikes?._host).toBe(n);
   if(n<3){expect(s.turnPlayerId).toBe('guest');s=act(s,'nextTurn',{},other);}else{expect(s.phase).toBe('finished');expect(s.result?.reason).toBe('strikes');expect(s.scores.guest).toBe(1);expect(s.deadline).toBe(0);}
  }
  expect(()=>act(s,'guess',{answer:'اسم خاطئ تمامًا'})).toThrow();expect(s.history).toHaveLength(1);
 });
 it('accepts the answer for the actual target, grants one point and reveals both cards only on finish',()=>{
  const s=play(),target=s.bank.find(c=>c.id===s.secrets.guest.id)!;
  const won=act(s,'guess',{answer:target.aliases?.[0]??target.label});
  expect(won.phase).toBe('finished');expect(won.scores._host).toBe(1);expect(won.result?.reason).toBe('correct');
  expect(publicScreen('123456','guess',s).revealedImages).toHaveLength(0);
  expect(publicScreen('123456','guess',won).revealedImages).toHaveLength(2);
 });
 it('uses one skip across the entire series, changes only the target and resumes on the other side',()=>{
  let s=play();const mine=s.secrets._host.id,theirs=s.secrets.guest.id;
  const skipped=act(s,'skip');expect(skipped.secrets._host.id).toBe(mine);expect(skipped.secrets.guest.id).not.toBe(theirs);expect(skipped.phase).toBe('reveal');expect(skipped.deadline).toBe(0);expect(skipped.skippedIds).toEqual(['_host']);
  expect(viewGuess(skipped,host).self.choices).toEqual([]);expect(JSON.stringify(viewGuess(skipped,host))).not.toContain(skipped.secrets.guest.imageUrl);
  s=act(skipped,'ready');s=act(s,'ready',{},other);expect(s.turnPlayerId).toBe('guest');
  s=act(s,'nextTurn',{},other);expect(()=>act(s,'skip')).toThrow('السكيب الوحيد');
  s=act(s,'guess',{answer:s.secrets.guest.label});s=act(s,'playAgain');expect(s.strikes?._host).toBe(0);expect(s.skippedIds).toEqual(['_host']);
  s=play(s);expect(viewGuess(s,host).self.canSkip).toBe(false);
  s=act(s,'finish',{winnerId:null});s=act(s,'restart');expect(s.skippedIds).toEqual([]);expect(s.deadline).toBe(0);expect(s.history).toEqual([]);
 });
 it('does not consume a skip when a two-card difficulty cannot supply an alternative',()=>{
  const s=play(start({categoryId:'world-flags',difficulty:'beginner'}));expect(viewGuess(s,host).self.canSkip).toBe(false);
  expect(()=>act(s,'skip')).toThrow('لا توجد صورة');expect(s.skippedIds).toEqual([]);
 });
 it('lets a player choose only from their private, disjoint pool before readiness',()=>{
  const s=start(),a=viewGuess(s,host),b=viewGuess(s,other);
  expect(a.self.choices.length).toBeGreaterThan(1);expect(a.self.choices.some(c=>b.self.choices.some(x=>x.id===c.id))).toBe(false);
  expect(JSON.stringify(a)).not.toContain(s.secrets.guest.imageUrl);
  expect(()=>act(s,'chooseCard',{cardId:s.secrets.guest.id})).toThrow('اختياراتك الخاصة');
  const chosen=a.self.choices.find(c=>c.id!==s.secrets._host.id)!;let next=act(s,'chooseCard',{cardId:chosen.id});expect(next.secrets._host.id).toBe(chosen.id);
  next=act(next,'ready');expect(()=>act(next,'chooseCard',{cardId:a.self.card!.id})).toThrow('جاهزيتك');
  expect(viewGuess(next,host).self.choices).toEqual([]);
  const screen=JSON.stringify(publicScreen('123456','guess',next));for(const c of Object.values(next.secrets))expect(screen).not.toContain(c.imageUrl);
  expect(screen).not.toContain('choiceIds');expect(screen).not.toContain('aliases');
 });
 it('keeps old manual rooms on their original rules',()=>{
  let s=start();delete s.rulesVersion;s.deadline=now-1;s=play(s);
  expect(guessClockAt(s)).toBe(0);s=act(s,'claim');s=act(s,'finish',{winnerId:'_host'});expect(s.scores._host).toBe(1);
 });
 it.each([{turnSeconds:0},{turnSeconds:'30'},{turnSeconds:999},{strikeLimit:2},{strikeLimit:'3'}])('rejects invalid limits %s',options=>{expect(()=>start(options)).toThrow();});
});

describe('image names and protected content upgrades',()=>{
 const card=(id:string,label:string,aliases:string[]=[]):GuessCard=>({id,label,aliases,categoryId:'test',imageUrl:'/guess/'+id+'.webp',enabled:true});
 it('matches normalized Arabic, explicit nicknames and one unambiguous long-name typo only',()=>{
  const a=card('a','محمد صلاح',['صلاح','Salah']),b=card('b','محمد فلاح',['فلاح']),c=card('c','كريستيانو رونالدو',['رونالدو']);const bank=[a,b,c];
  for(const text of ['صَلاح','محمد  صلاح','salah'])expect(guessAnswerMatches(text,a,bank)).toBe(true);
  expect(guessAnswerMatches('رونالدوو',c,bank)).toBe(true);expect(guessAnswerMatches('محمد فلاح',a,bank)).toBe(false);
  expect(guessAnswerMatches('محمد فلاحح',a,bank)).toBe(false);expect(guessAnswerMatches('ص',a,bank)).toBe(false);expect(guessAnswerMatches('محمد',a,bank)).toBe(false);
  expect(guessAnswerMatches('محمد طلاح',a,bank)).toBe(false);
 });
 it('merges unchanged duplicate themes without deleting customized packs or restoring deleted original cards',()=>{
  const football=defaultGuessSettings.guessCategories.find(c=>c.id==='football')!;
  const themed={id:'arab-stars',name:'نجوم عربية',icon:'Trophy',color:'#4b947b',enabled:true};
  const originals=guessAssetCards.filter(c=>c.categoryId==='football'&&c.id!=='guess-messi');
  const clones=guessAssetCards.filter(c=>['guess-salah','guess-dawsari','guess-mahrez'].includes(c.id)).map(c=>({...c,id:'arab-stars-'+c.id.slice(6),categoryId:'arab-stars'}));
  const settings={guessCategories:[football,themed],guessCards:[...originals,...clones]};
  const clean=upgradeGuessSettings(settings),categories=clean.guessCategories as GuessCategory[],cards=clean.guessCards as GuessCard[];
  expect(categories.some(c=>c.id==='arab-stars')).toBe(false);expect(cards.some(c=>c.id==='guess-messi'||c.categoryId==='arab-stars')).toBe(false);
  expect(upgradeGuessSettings(clean)).toEqual(clean);
  const custom=upgradeGuessSettings({...settings,guessCategories:[football,{...themed,name:'اختياراتي الخاصة'}]});expect((custom.guessCategories as GuessCategory[]).some(c=>c.name==='اختياراتي الخاصة')).toBe(true);
 });
 it('publishes unique category previews and validates editable aliases, covers and limits',()=>{
  expect(new Set(defaultGuessSettings.guessCards.map(c=>c.imageUrl)).size).toBe(122);
  const category={...defaultGuessSettings.guessCategories[0],coverImageUrl:'/guess/cover.webp'};
  const settings={...defaultGuessSettings,guessCategories:[category],guessCards:defaultGuessSettings.guessCards.filter(c=>c.categoryId===category.id)};
  expect(getGuessCatalog(settings)[0].previewImageUrl).toBe('/guess/cover.webp');
  expect(appDataSchema.safeParse({...seedData,games:[{...config,settings}]}).success).toBe(true);
  for(const bad of [{...settings,turnSeconds:0},{...settings,guessCategories:[{...category,coverImageUrl:'javascript:alert(1)'}]},{...settings,guessCards:settings.guessCards.map(c=>({...c,aliases:Array(13).fill('اسم')}))}])expect(appDataSchema.safeParse({...seedData,games:[{...config,settings:bad}]}).success).toBe(false);
 });
});
