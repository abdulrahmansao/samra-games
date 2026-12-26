import { env, OWNER_IDENTITY } from '@/server/env';
import type { D1Database } from '@/server/d1';
import type {AppData,GameConfig,Question} from './types';
import {creatorFooter} from './site-footer';
import {contentTextDefaults} from './site-content';
import {upgradeBrandSettings} from './platform-brand';
import {hiveQuestions} from './hive-bank';
import {HIVE_POWER_IDS} from './hive-powers';
import {seedData,previousBank} from './seed';
import {importedQuizCategories,importedQuizQuestions} from './imported-quiz-bank';
import {importedLetterQuestions,importedLetterReview} from './imported-letter-bank';
import {deduplicateIncoming,normalizedQuestionText} from './question-duplicates';
import {expandedLiveQuestions} from './live-expansion';
import {wordCatalog} from './word-cards';
import {getSalfaTopics,getSalfaPrompts} from './salfa-bank';
import {getSalfaCatalog} from './salfa-content';
import {getGuessCategories,getGuessCards,upgradeGuessSettings} from './guess-bank';
import {getGuessCatalog} from './guess-content';
import {playableQuizQuestions} from './quiz-room';
import {packBank,unpackBank} from './bank-storage';
import {upgradeHomeCopy} from './home-copy-upgrade';
import {upgradeGameNames} from './game-names';
import {importCommunityBank} from '@/server/content/community-bank';

interface PlatformRecord {owner_id:string;document:string;content_version:number;import_summary:string;last_mutation:string;revision:number;updated_at:string;}
export interface ImportSummary {candidates:number;added:number;duplicates:number;disabled:number;review:number;sourceRows:number;}
export const CONTENT_VERSION=17;
export class PlatformError extends Error {
  constructor(public status:number,message:string){super(message);}
}
export function database():D1Database {
  if(!env.DB)throw new PlatformError(503,'تعذّر الاتصال بقاعدة بيانات ألعاب سمرة.');
  return env.DB;
}
const cachedRecords = new WeakMap<D1Database, PlatformRecord>();
async function record():Promise<PlatformRecord|null>{
  const db=database(), previous=cachedRecords.get(db);
  // Revalidate on every read. D1 sends the packed bank only when its stored version changed.
  const row=await db.prepare(`SELECT owner_id,content_version,import_summary,last_mutation,revision,updated_at,
    CASE WHEN revision=? AND content_version=? AND updated_at=? AND last_mutation=? THEN NULL ELSE document END AS document
    FROM platform WHERE id=?`).bind(previous?.revision??-1,previous?.content_version??-1,previous?.updated_at??'',previous?.last_mutation??'','main')
    .first<Omit<PlatformRecord,'document'>&{document:string|null}>();
  if(!row){cachedRecords.delete(db);return null;}
  const current={...row,document:row.document??previous!.document};
  cachedRecords.set(db,current);
  return current;
}
function unusedId(preferred:string,used:Set<string>){
  let id=preferred;for(let n=2;used.has(id);n++)id=preferred+'-'+n;
  return id;
}
function appendGame(games:GameConfig[],engine:'live'|'jarimah'|'words'|'hive'|'salfa'|'guess'){
  if(games.some(g=>g.engine===engine))return;
  const base=seedData.games.find(g=>g.engine===engine)!;
  games.push({...base,id:unusedId(base.id,new Set(games.map(g=>g.id))),order:Math.min(10000,Math.max(0,...games.map(g=>g.order))+1)});
}
export function upgradeContent(previous:AppData,fromVersion:number){
  const upgraded=upgradeHistoricalContent(previous,fromVersion);
  if(fromVersion>=16)return upgraded;
  const imported=importCommunityBank(upgraded.data);
  return {data:imported.data,summary:{...upgraded.summary,community20261113:imported.summary}};
}
function upgradeHistoricalContent(previous:AppData,fromVersion:number){
  if(fromVersion<17)previous={...previous,settings:upgradeHomeCopy(previous.settings)};
  if(fromVersion<13)previous=upgradeGameNames(previous);
  const previousGames=previous.games.map(game=>{
    if(game.engine==='guess'&&fromVersion<14)return {...game,settings:upgradeGuessSettings(game.settings,fromVersion)};
    if(game.engine!=='hive'||fromVersion>=8)return game;
    const oldDefaults=['swap','block','friend','trap'];
    const powers=game.settings.powers;
    const expandDefaults=Array.isArray(powers)&&powers.length===oldDefaults.length&&oldDefaults.every(id=>powers.includes(id));
    return {...game,title:game.title==='الخلية بلس'?'خلية+':game.title,
      settings:expandDefaults?{...game.settings,powers:[...HIVE_POWER_IDS]}:game.settings};
  });
  const settings={...creatorFooter,...upgradeBrandSettings(previous.settings,fromVersion)};
  if(fromVersion<11){
    const legacyCopy={
      subscriptionFaq2Answer:'أكيد. ادخل بنفس رقم الجوال وكلمة المرور، وتلقى اشتراكك وجولاتك المحفوظة.',
      subscriptionFaq3Answer:'لا، ما فيه تجديد تلقائي ولا خصم تلقائي. تقدر تختار باقة جديدة متى ما حبيت. التجربة المجانية متاحة مرة واحدة لكل رقم جوال.',
    };
    for(const key of Object.keys(legacyCopy) as (keyof typeof legacyCopy)[]){
      if(settings[key]===legacyCopy[key])settings[key]=contentTextDefaults[key];
    }
  }
  const previousSignature=previous.settings.footerText.replace(/[♥❤💜\uFE0F]/gu,'').replace(/\s+/g,' ').trim();
  if(previous.settings.footerAvatar===undefined && previousSignature==='صنع بحب من سمرة')settings.footerText=creatorFooter.footerText;
  if(fromVersion>=5){
    const games=[...previousGames];
    if(fromVersion<7)appendGame(games,'hive');
    if(fromVersion<9)appendGame(games,'salfa');
    if(fromVersion<10)appendGame(games,'guess');
    return {data:{...previous,settings,games},summary:null};
  }
  const categories=[...previous.categories];
  let questions=[...previous.questions];
  const categoryIds=new Set(categories.map(c=>c.id));
  const fallback=categories.find(c=>c.enabled)?.id||categories[0]?.id;
  const games=previousGames.map(g=>{
    const base=seedData.games.find(x=>x.engine===g.engine);
    const title=fromVersion<2&&g.engine==='crime'&&g.title==='ليلة الجريمة'?'مافيا':g.title;
    const outdatedQuizDescriptions=['اختاروا مجالاتكم، واختبروا معلوماتكم. من أربع إلى ثماني فئات، وحفرة واتصال بصديق.','فرق على الجوال ولوحة أسئلة يقودها المضيف. اختاروا الفئة، ثبّتوا الإجابة، واحسموا النقاط.'];
    const resetDescription=(fromVersion<2&&g.id==='crime'&&g.description.startsWith('أدوار سرية، اتهامات'))||
      (g.engine==='quiz'&&(g.description.includes('ست فئات')||outdatedQuizDescriptions.includes(g.description)))||
      (g.engine==='words'&&g.description==='البطاقة على جوّال الممثّل وحده. اشرح أو مثّل أو ارسم قبل ما يخلص الوقت، وانتبه للكلمات الممنوعة!');
    const settings={...base?.settings,...g.settings};
    if(g.engine==='quiz'){
      // Old zero meant the former default; from v5 on it is the owner's explicit unlimited choice.
      if(settings.targetScore===undefined || (fromVersion<5 && settings.targetScore===0))settings.targetScore=2000;
      settings.teamValues=[200,400,600];
      settings.enableHint=false;
      if(Number(settings.passLimit)>1)settings.passLimit=1;
    }
    if(g.engine==='words')settings.mode='act';
    return {...g,title,description:resetDescription&&base?base.description:g.description,
      players:g.id==='quiz'&&g.players==='فريقان'?'٢–٨ فرق':g.players,settings};
  });
  if(fromVersion<2){
    const additions=previousBank.filter(q=>q.game==='live'||q.game==='letters'&&!/^letters-\d+-\d+$/.test(q.id))
      .map(q=>({...q,categoryId:categoryIds.has(q.categoryId)?q.categoryId:fallback}));
    questions.push(...deduplicateIncoming(questions,additions).accepted);
    appendGame(games,'live');
  }
  if(fromVersion<3) appendGame(games,'jarimah');
  if(fromVersion<4)appendGame(games,'words');
  appendGame(games,'hive');
  appendGame(games,'salfa');
  appendGame(games,'guess');
  if(fromVersion>=2 && fromVersion<5){
    const incoming=expandedLiveQuestions.map(q=>categoryIds.has(q.categoryId)?q:{...q,categoryId:fallback});
    questions.push(...deduplicateIncoming(questions,incoming).accepted);
  }
  if(fromVersion>=3) return {data:{...previous,settings,games,questions},summary:null};
  const mapped=new Map<string,string>();
  for(const candidate of importedQuizCategories) {
    const exact=categories.find(c=>normalizedQuestionText(c.name)===normalizedQuestionText(candidate.name));
    if(exact){mapped.set(candidate.id,exact.id);continue;}
    const id=unusedId(candidate.id,categoryIds);categoryIds.add(id);
    categories.push({...candidate,id});mapped.set(candidate.id,id);
  }
  const summary:Record<string,ImportSummary>={};
  function add(name:string,rows:Question[],review=0){
    const incoming=rows.map(q=>({...q,categoryId:mapped.get(q.categoryId)??(categoryIds.has(q.categoryId)?q.categoryId:fallback)}));
    const {accepted,duplicates}=deduplicateIncoming(questions,incoming);
    questions.push(...accepted);
    summary[name]={sourceRows:rows.length+review,candidates:rows.length,added:accepted.length,duplicates:duplicates.length,disabled:accepted.filter(q=>!q.enabled).length,review};
  }
  add('quiz',importedQuizQuestions);
  add('letters',importedLetterQuestions,importedLetterReview.length);
  return {data:{...previous,settings,games,categories,questions},summary};
}
async function initializedRecord(){
  let row=await record();
  if(!row){
    await database().prepare(`INSERT INTO platform (id,owner_id,document,revision,updated_at,content_version,last_mutation,import_summary)
      VALUES (?,?,?,1,?,0,'','{}') ON CONFLICT (id) DO NOTHING`).bind('main',OWNER_IDENTITY,await packBank(seedData),new Date().toISOString()).run();
    row=await record();
  }
  if(row&&row.content_version<CONTENT_VERSION){
    const {data,summary}=upgradeContent(await unpackBank(row.document),row.content_version);
    await database().prepare('UPDATE platform SET document=?,content_version=?,import_summary=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND content_version<?')
      .bind(await packBank(data),CONTENT_VERSION,summary?JSON.stringify({...JSON.parse(row.import_summary),...summary}):row.import_summary,new Date().toISOString(),'main',row.revision,CONTENT_VERSION).run();
    row=await record();
  }
  return row;
}
export async function readPlatform(siteUserId?:string|null){
  const row=await initializedRecord();
  return {data:row?await unpackBank(row.document):seedData,revision:row?.revision??0,canAdmin:!!row&&!!siteUserId&&row.owner_id===siteUserId,importSummary:row?JSON.parse(row.import_summary):{}};
}
const playerProjections = new WeakMap<AppData, AppData>();
export function projectForPlayer(data:AppData,_hasAccount:boolean):AppData {
  const cached=playerProjections.get(data);
  if(cached)return cached;
  const categories=data.categories.filter(c=>c.enabled),ids=new Set(categories.map(c=>c.id));
  const liveCounts:NonNullable<AppData['liveCounts']>={},quizCounts:NonNullable<AppData['quizCounts']>={};
  for(const q of data.questions){
    if((q.game!=='quiz'&&q.game!=='live')||!q.enabled||!ids.has(q.categoryId))continue;
    const target=q.game==='quiz'?quizCounts:liveCounts;
    const group=target[q.categoryId]??={};group[q.difficulty]=(group[q.difficulty]??0)+1;
  }
  // Bell ignores acting cards: the performer already knows their answer.
  const eligible=new Set(data.questions.filter(q=>q.game==='quiz'&&q.enabled&&q.format!=='charade'&&ids.has(q.categoryId)).map(q=>q.categoryId));
  const quizBellCounts:NonNullable<AppData['quizBellCounts']>={};
  for(const q of playableQuizQuestions(data.questions,[...eligible])){
    if(q.format==='charade')continue;
    const group=quizBellCounts[q.categoryId]??={};group[q.difficulty]=(group[q.difficulty]??0)+1;
  }
  const hiveCounts:NonNullable<AppData['hiveCounts']>={};
  for(const q of hiveQuestions(data)){
    const group=hiveCounts[q.categoryId]??={};group[q.difficulty]=(group[q.difficulty]??0)+1;
  }
  const audioLibrary=data.settings.audioLibrary?Object.fromEntries(Object.entries(data.settings.audioLibrary).flatMap(([key,clip])=>clip?[[key,{assetId:clip.assetId,enabled:clip.enabled,volume:clip.volume}]]:[])):undefined;
  // Recording drafts and local filenames belong to the administrator, not player payloads.
  const projection={...data,settings:{...data.settings,...(audioLibrary?{audioLibrary}:{})},categories,games:data.games.filter(g=>g.enabled).map(g=>{
    if(g.engine==='guess'){
      const {guessCategories,guessCards,...settings}=g.settings;
      return {...g,settings:{...settings,guessCatalog:getGuessCatalog({guessCategories:getGuessCategories(g.settings),guessCards:getGuessCards(g.settings)})}};
    }
    if(g.engine==='salfa'){
      const {salfaTopics,salfaPrompts,...settings}=g.settings;
      return {...g,settings:{...settings,salfaCatalog:getSalfaCatalog({salfaTopics:getSalfaTopics(g.settings),salfaPrompts:getSalfaPrompts(g.settings)})}};
    }
    if(g.engine!=='words')return g;
    const {cards,...settings}=g.settings;
    return {...g,settings:{...settings,wordCatalog:wordCatalog(cards)}};
  }),questions:[],liveCounts,quizCounts,quizBellCounts,hiveCounts};
  playerProjections.set(data,projection);
  return projection;
}
export async function updatePlatform(userId:string,data:AppData,revision:number,mutationId=''){
  const row=await initializedRecord();
  if(!row||row.owner_id!==userId)throw new PlatformError(403,'التعديل متاح لمالك المنصة فقط.');
  if(mutationId&&row.last_mutation===mutationId)return {data:await unpackBank(row.document),revision:row.revision,canAdmin:true};
  if(row.revision!==revision)throw new PlatformError(409,'تغيّرت المنصة في جلسة أخرى. احتفظ بمسودتك، ثم حمّل آخر نسخة قبل الحفظ.');
  const document=await packBank(data);
  if(new TextEncoder().encode(document).length>1_940_000)throw new PlatformError(413,'حجم المحتوى المخصص كبير. قلّل حجم الشعار أو الأسئلة المرفقة ثم أعد الحفظ.');
  const result=await database().prepare('UPDATE platform SET document=?,revision=revision+1,updated_at=?,last_mutation=? WHERE id=? AND owner_id=? AND revision=?')
    .bind(document,new Date().toISOString(),mutationId,'main',userId,revision).run();
  if(result.meta.changes!==1)throw new PlatformError(409,'سبقتك عملية حفظ أخرى. حدّث الصفحة ثم راجع مسودتك.');
  return {data,revision:revision+1,canAdmin:true};
}
