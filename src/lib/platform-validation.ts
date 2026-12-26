import { contentTextDefaults, contentGroups, isContentImageUrl, isOtpLogoUrl, isOtpTemplate } from './site-content';
import {creatorFooter,linkedInProfile,whatsAppNumber} from './site-footer';
import { z } from 'zod';
import {HIVE_POWER_IDS} from './hive-powers';
import type { AppData } from './types';
import {isGuideVideoUrl} from './guide-video-url';
import {normalizeWordCards} from './word-cards';
import { JARIMAH_ROLES } from './jarimah-roles';
import {SALFA_MODES,scanSalfaDuplicates,normalizeSalfaText} from './salfa-content';
import {getSalfaTopics,getSalfaPrompts} from './salfa-bank';
import {isGuessImageUrl,scanGuessDuplicates} from './guess-content';
import {getGuessCategories,getGuessCards} from './guess-bank';
import {AUDIO_SLOTS,isAudioSlotKey,validAudioAssetId} from './audio-catalog';
import {isAnnouncementHref,isAnnouncementTemplate} from './announcement';

export const MAX_BODY_BYTES = 2 * 1024 * 1024;
const id = z.string().min(1).max(100).regex(/^[\p{L}\p{N}_-]+$/u, 'معرّف غير صالح');
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'اختر لونًا صالحًا');
const label = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().max(max);
const scalar = z.union([z.string().max(1000), z.number().finite().min(-1000000).max(1000000), z.boolean(), z.null()]);
const card = z.object({word:label(72),category:label(48),difficulty:z.enum(['easy','medium','hard']),forbidden:z.array(label(60)).max(8).optional(),points:z.number().int().min(1).max(5000),note:optionalText(240).optional()}).strict();
const wordDeck=z.array(card).min(1).max(500).superRefine((rows,ctx)=>{
  try { normalizeWordCards(rows); } catch(e){ ctx.addIssue({code:'custom',message:e instanceof Error?e.message:'راجع بطاقات اللعبة.'}); }
});
const salfaTopicsSchema=z.array(z.object({
  id,name:label(48),icon:label(40),color,enabled:z.boolean(),words:z.array(label(72)).max(100),
}).strict()).min(1).max(40);
const salfaPromptsSchema=z.array(z.object({
  id,categoryId:id,question:label(240),outsiderQuestion:label(240),enabled:z.boolean(),
}).strict()).max(400);
const guessCategoriesSchema=z.array(z.object({id,name:label(48),icon:label(40),color,enabled:z.boolean(),coverImageUrl:optionalText(1000).refine(v=>!v||isGuessImageUrl(v),'أدخل رابط صورة غلاف آمنًا.').optional()}).strict()).min(1).max(40);
const guessCardsSchema=z.array(z.object({id,categoryId:id,label:label(80),imageUrl:label(1000).refine(isGuessImageUrl,'أدخل رابط HTTPS لصورة أو مسار صورة محليًا صالحًا.'),enabled:z.boolean(),difficulty:z.enum(['beginner','easy','medium','hard','expert']).optional(),attribution:optionalText(500).optional(),aliases:z.array(label(80)).max(12).optional()}).strict()).max(500);
const gameSettings = z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,60}$/), z.union([scalar, z.array(scalar).max(150),wordDeck,salfaTopicsSchema,salfaPromptsSchema,guessCategoriesSchema,guessCardsSchema]))
  .refine(value => Object.keys(value).length <= 60, 'إعدادات اللعبة كثيرة جدًا')
  .superRefine((settings,ctx)=>{
    for(const [key,value] of Object.entries(settings)){
      if(key!=='categoryIds'&&Array.isArray(value)&&value.length>40&&value.every(item=>item===null||typeof item!=='object')){
        ctx.addIssue({code:'custom',path:[key],message:'الحد الأقصى ٤٠ قيمة لهذا الإعداد.'});
      }
    }
  });

export function normalizeLetter(value: string): string {
  return value.normalize('NFKC').replace(/[\p{M}ـ\u061c\u200e\u200f]/gu, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').trim();
}

export function letterMatchesAnswer(letter: string, answer: string): boolean {
  const initial = normalizeLetter(letter);
  const word = normalizeLetter(answer).replace(/ـ/g,'');
  return Boolean(initial) && (word.startsWith(initial) || (word.startsWith('ال') && word.slice(2).startsWith(initial)));
}

const logo = z.string().max(700_000).refine(value => {
  if (!value) return true;
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)) return true;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; }
}, 'الشعار يجب أن يكون صورة أو رابط صورة آمن');

export const questionFieldsSchema = z.object({
  id,
  game: z.enum(['letters', 'quiz', 'live']),
  categoryId: id,
  difficulty: z.enum(['easy', 'medium', 'hard']),
  question: label(1000),
  answer: label(500),
  letter: z.string().max(5).optional(),
  hint: optionalText(1000).optional(),
  explanation: optionalText(2000).optional(),
  points: z.number().int().min(1).max(10000).optional(),
  format: z.literal('charade').optional(),
  options: z.array(label(500)).length(4, 'أدخل أربعة خيارات للسؤال').optional(),
  enabled: z.boolean(),
  source: optionalText(2048).optional(),
}).strict();

/** Use the displayed option as the stored answer, even if the imported answer's diacritics differ. */
export function checkLiveOptions(options: unknown, answer: string): { error?: string; choices?: string[]; correct?: string } {
  if (!Array.isArray(options) || options.length !== 4 || options.some(item => typeof item !== 'string' || !item.trim() || item.length > 500)) {
    return { error: 'يتطلب سؤال الاختيار من متعدد أربعة خيارات غير فارغة، بحد ٥٠٠ حرف لكل خيار.' };
  }
  const choices: string[] = options.map(option => option.trim());
  const canonical = (text: string) => normalizeLetter(text).replace(/ـ/g, '').replace(/\s+/g, ' ').toLocaleLowerCase('ar');
  const normalized = choices.map(canonical);
  if (new Set(normalized).size !== 4) return { error: 'خيارات السؤال الأربعة يجب أن تكون مختلفة.' };
  const index = normalized.indexOf(canonical(answer));
  if (index === -1) return { error: 'اختر الإجابة الصحيحة من الخيارات الأربعة.' };
  return { choices, correct: choices[index] };
}

const guideFields={
  introEnabled:z.boolean().optional(),
  guideEnabled:z.boolean().optional(),
  guideTitle:optionalText(80).optional(),
  guideIntro:optionalText(240).optional(),
  guideSteps:optionalText(950).refine(value=>!value.trim() || value.split(/\r?\n/).filter(line=>line.trim()).length<=8,'أدخل حتى ثماني خطوات للشرح، كل خطوة في سطر.').optional(),
  guideVideoUrl:optionalText(1000).refine(isGuideVideoUrl,'أدخل رابطًا مباشرًا لمقطع فيديو بصيغة MP4 أو مسارًا محليًا صالحًا.').optional(),
};
const guideSettings=z.object(guideFields);
const gameSettingRules: Record<string, z.ZodTypeAny> = {
  letters: z.object({
    boardSize: z.union([z.literal(5), z.literal(6), z.literal(7)]).optional(),
    cellSize: z.enum(['normal', 'large', 'xl']).optional(),
    answerSeconds:z.number().int().min(10).max(120).optional(), localWaitLimit:z.boolean().optional(), progressiveReveal:z.boolean().optional(), hostHandsetOnly:z.boolean().optional(),
    levels: z.array(z.enum(['easy','medium','hard'])).min(1).max(3).refine(levels => new Set(levels).size === levels.length).optional(),
    introEnabled: z.boolean().optional(), timer: z.number().int().min(15).max(120).optional(),
    team1Color: color.optional(), team2Color: color.optional(), cellColor: color.optional(),
  }),
  quiz: z.object({
    targetScore: z.number().int().min(0).max(100000).optional(), timer: z.number().int().min(5).max(300).optional(),
    rounds: z.number().int().min(1).max(10).optional(),
    questionsPerRound: z.number().int().min(1).max(48).optional(),
    teamValues: z.array(z.number().int().min(1).max(10000)).min(1).max(4).refine(a=>new Set(a).size===a.length).optional(),
    mode: z.enum(['phone','verbal','buzzer','bell']).optional(),
    lockAnswer:z.boolean().optional(), showAnswers:z.boolean().optional(), captainOnly:z.boolean().optional(),
    wrongPenalty:z.boolean().optional(), stealRate:z.union([z.literal(50),z.literal(100)]).optional(),
    hintMode:z.enum(['fixed','percent']).optional(), hintCost:z.number().int().min(0).max(10000).optional(),
    passLimit:z.number().int().min(0).max(1).optional(), tieRule:z.enum(['speed','extra']).optional(),
    enableHint:z.boolean().optional(), enableEliminate:z.boolean().optional(), enablePass:z.boolean().optional(),
    enableSteal:z.boolean().optional(), enableReview:z.boolean().optional(), enablePause:z.boolean().optional(), allowTeamSwitch:z.boolean().optional(),
    friendSeconds: z.number().int().min(10).max(90).optional(), defaultCategoryCount: z.number().int().min(4).max(8).optional(),
    enablePit: z.boolean().optional(), enableFriend: z.boolean().optional(), enableDouble: z.boolean().optional(), enableTime: z.boolean().optional(),
    powerLimit:z.number().int().min(0).max(11).optional(),
    enableRetry:z.boolean().optional(),enableBlock:z.boolean().optional(),enableSilence:z.boolean().optional(),
  }),
  crime: z.object({
    discussionTime: z.number().int().min(15).max(600).optional(), nightTime: z.number().int().min(15).max(600).optional(),
    voteTime: z.number().int().min(15).max(600).optional(), doctorEnabled: z.boolean().optional(), detectiveEnabled: z.boolean().optional(),
  }),
  jarimah: z.object({
    discussionTime: z.number().int().min(15).max(600).optional(),
    nightTime: z.number().int().min(15).max(120).optional(),
    voteTime: z.number().int().min(15).max(180).optional(),
    ...Object.fromEntries(JARIMAH_ROLES.map(role=>[role.key,label(40).optional()])),
  }).passthrough().superRefine((settings,ctx)=>{
    if('roleNameDrunk' in settings)ctx.addIssue({code:'custom',path:['roleNameDrunk'],message:'أزيلت هذه الشخصية من المباريات الجديدة.'});
    const names = new Set<string>();
    for (const role of JARIMAH_ROLES) {
      const name=normalizeLetter(String(settings[role.key]??role.name)).replace(/ـ/g,'').replace(/\s+/g,' ');
      if (names.has(name)) ctx.addIssue({code:'custom',path:[role.key],message:'يجب أن يكون لكل شخصية اسم مميز.'});
      names.add(name);
    }
  }),
  words:z.object({
    ...guideFields,
    timer:z.number().int().min(15).max(300).optional(),rounds:z.number().int().min(1).max(10).optional(),
    fixedPoints:z.number().int().min(0).max(5000).optional(),
    skips:z.number().int().min(0).max(20).optional(),skipPenalty:z.number().int().min(0).max(500).optional(),
    violationPenalty:z.number().int().min(0).max(1000).optional(),speedBonus:z.number().int().min(0).max(500).optional(),
    wordLimit:z.number().int().min(0).max(30).optional(),steal:z.boolean().optional(),rotate:z.boolean().optional(),
    mode:z.enum(['talk','act','draw','sound','mixed']).optional(),cards:wordDeck.optional(),
  }).strict(),
  hive:z.object({
    seconds:z.number().int().min(10).max(120).optional(),
    mode:z.enum(['host','phones']).optional(),
    powers:z.array(z.enum(HIVE_POWER_IDS)).max(HIVE_POWER_IDS.length).refine(p=>new Set(p).size===p.length).optional(),
    categoryIds:z.array(id).max(150).refine(ids=>new Set(ids).size===ids.length).optional(),
    soundEnabled:z.boolean().optional(),
  }),
  salfa:z.object({
    ...guideFields,
    rounds:z.number().int().min(1).max(10).optional(),
    maxPlayers:z.number().int().min(3).max(20).optional(),
    discussionTime:z.number().int().min(15).max(600).optional(),
    answerTime:z.number().int().min(15).max(180).optional(),
    drawTime:z.number().int().min(10).max(120).optional(),
    voteTime:z.number().int().min(15).max(120).optional(),
    guessTime:z.number().int().min(10).max(120).optional(),
    allowedModes:z.array(z.enum(SALFA_MODES)).min(1).max(3).refine(v=>new Set(v).size===v.length,'اختر أنماطًا مختلفة.').optional(),
    soundEnabled:z.boolean().optional(),
    salfaTopics:salfaTopicsSchema.optional(),salfaPrompts:salfaPromptsSchema.optional(),
  }).strict().superRefine((settings,ctx)=>{
    const topics=getSalfaTopics(settings),prompts=getSalfaPrompts(settings),topicIds=new Set<string>(),promptIds=new Set<string>();
    for(const topic of topics){
      if(topicIds.has(topic.id))ctx.addIssue({code:'custom',path:['salfaTopics'],message:'معرّف أحد أقسام برا السالفة مكرر.'});
      topicIds.add(topic.id);
    }
    for(const prompt of prompts){
      if(promptIds.has(prompt.id))ctx.addIssue({code:'custom',path:['salfaPrompts'],message:'معرّف أحد أسئلة برا السالفة مكرر.'});
      if(!topicIds.has(prompt.categoryId))ctx.addIssue({code:'custom',path:['salfaPrompts'],message:'اربط أسئلة الأجوبة بقسم موجود.'});
      if(normalizeSalfaText(prompt.question)===normalizeSalfaText(prompt.outsiderQuestion))ctx.addIssue({code:'custom',path:['salfaPrompts'],message:'سؤال اللاعب المختلف يجب أن يختلف عن سؤال المجموعة.'});
      promptIds.add(prompt.id);
    }
    for(const duplicate of scanSalfaDuplicates(topics,prompts))ctx.addIssue({code:'custom',path:[duplicate.kind==='prompt'?'salfaPrompts':'salfaTopics'],message:`محتوى مكرر في برا السالفة: «${duplicate.text}».`});
    const modes=settings.allowedModes??SALFA_MODES;
    if(modes.some(mode=>mode!=='answers'))for(const topic of topics){
      if(topic.enabled&&topic.words.length>0&&topic.words.length<4)ctx.addIssue({code:'custom',path:['salfaTopics'],message:`أضف أربع كلمات مختلفة على الأقل إلى «${topic.name}» حتى لا يكون التخمين مكشوفًا.`});
    }
    if(modes.some(mode=>mode!=='answers')&&!topics.some(topic=>topic.enabled&&topic.words.length>=4))ctx.addIssue({code:'custom',path:['salfaTopics'],message:'أضف كلمات إلى قسم مفعّل للكلاسيكي والرسم.'});
    if(modes.includes('answers')&&!prompts.some(prompt=>prompt.enabled&&topics.some(topic=>topic.id===prompt.categoryId&&topic.enabled)))ctx.addIssue({code:'custom',path:['salfaPrompts'],message:'أضف زوج أسئلة مفعّل إلى قسم مفعّل لنمط الأجوبة.'});
  }),
  guess:z.object({
    ...guideFields,soundEnabled:z.boolean().optional(),guessCategories:guessCategoriesSchema.optional(),guessCards:guessCardsSchema.optional(),
    hostMode:z.enum(['play','host-only']).optional(),
    difficulty:z.enum(['all','beginner','easy','medium','hard','expert']).optional(),
    roundLimit:z.union([z.literal(1),z.literal(3),z.literal(5),z.literal(10)]).optional(),
    turnSeconds:z.union([z.literal(15),z.literal(30),z.literal(45),z.literal(60)]).optional(),
    strikeLimit:z.union([z.literal(1),z.literal(3),z.literal(5)]).optional(),
  }).strict().superRefine((settings,ctx)=>{
    const categories=getGuessCategories(settings),cards=getGuessCards(settings),categoryIds=new Set<string>(),cardIds=new Set<string>();
    for(const category of categories){if(categoryIds.has(category.id))ctx.addIssue({code:'custom',path:['guessCategories'],message:'معرّف أحد أقسام تحدي الصور مكرر.'});categoryIds.add(category.id);}
    for(const card of cards){
      if(cardIds.has(card.id))ctx.addIssue({code:'custom',path:['guessCards'],message:'معرّف إحدى بطاقات الصور مكرر.'});
      if(!categoryIds.has(card.categoryId))ctx.addIssue({code:'custom',path:['guessCards'],message:'اربط كل صورة بقسم موجود.'});
      cardIds.add(card.id);
    }
    for(const duplicate of scanGuessDuplicates(categories,cards))ctx.addIssue({code:'custom',path:[duplicate.kind==='category'?'guessCategories':'guessCards'],message:`محتوى مكرر في تحدي الصور: «${duplicate.text}».`});
    for(const category of categories){
      const count=cards.filter(card=>card.categoryId===category.id&&card.enabled).length;
      if(category.enabled&&count<2)ctx.addIssue({code:'custom',path:['guessCategories'],message:`أضف صورتين مفعّلتين مختلفتين على الأقل إلى «${category.name}»، أو عطّل القسم مؤقتًا.`});
    }
  }),
  live: z.object({
    timer: z.number().int().min(5).max(120).optional(), questionCount: z.number().int().min(1).max(50).optional(),
    points: z.number().int().min(10).max(5000).optional(), maxPlayers: z.number().int().min(1).max(60).optional(),
    shuffleQuestions: z.boolean().optional(), speedBonus: z.boolean().optional(), allowCustom: z.boolean().optional(),
  }),
};

const contentLimits = new Map(contentGroups.flatMap(group=>group.fields.map(([key,,max])=>[key,max] as const)));
const requiredContentLabels = new Set(['heroPlayLabel','heroJoinLabel','catalogAllLabel','catalogFavoritesLabel','groupAllTitle','groupKnowledgeTitle','groupMysteryTitle','groupActingTitle','gamePlayLabel','gameGuideLabel','joinButtonLabel','footerContactLabel','footerContactShortLabel','footerGuideLabel','subscriptionFaq1Question','subscriptionFaq2Question','subscriptionFaq3Question']);
for(const key of ['otpTitle','otpEmailLabel','otpSendLabel','otpVerifyLabel','otpResendLabel','featuresNavLabel'])requiredContentLabels.add(key);
const otpTemplateKeys=new Set(['otpEmailSubject','otpEmailPreheader','otpEmailBody','otpEmailFooter']);
const contentTextSchema = Object.fromEntries(Object.keys(contentTextDefaults).map(key=>{
  const max=contentLimits.get(key as keyof typeof contentTextDefaults)??700;
  const field=requiredContentLabels.has(key)?label(max):optionalText(max);
  return [key,(otpTemplateKeys.has(key)?field.refine(isOtpTemplate,'استخدم فقط {code} و{minutes} و{name} و{siteName} داخل نص رسالة الدخول.'):field).optional()];
}));
const contentImage = z.string().max(150_000).refine(isContentImageUrl,'أدخل صورة PNG أو JPG أو WebP أو رابط HTTPS آمنًا.');
export const audioLibrarySchema=z.record(z.string().max(90).refine(isAudioSlotKey,'موضع الصوت غير معروف.'),z.object({
  assetId:z.string().refine(validAudioAssetId,'ارفع ملف MP3 صالحًا من قسم الصوتيات.').optional(),
  enabled:z.boolean(),volume:z.number().int().min(0).max(100),
  script:z.string().max(1000).optional(),fileName:z.string().max(180).optional(),
}).strict()).refine(value=>Object.keys(value).length<=AUDIO_SLOTS.length,'عدد مواضع الصوت يتجاوز الحد المسموح.');
export const announcementSchema = z.object({
  enabled:z.boolean(), message:z.string().max(400).refine(isAnnouncementTemplate,'استخدم {siteName} و{coupon} فقط في الإعلان.'),
  couponCode:z.string().trim().max(40),buttonLabel:z.string().trim().max(60),
  href:z.string().max(1000).refine(isAnnouncementHref,'استخدم مسارًا داخل الموقع أو رابط HTTPS آمنًا.'),
  theme:z.enum(['purple','mint','gold']),placement:z.enum(['home','public']),dismissible:z.boolean(),
  startsAt:z.union([z.literal(''),z.string().datetime({offset:true})]),endsAt:z.union([z.literal(''),z.string().datetime({offset:true})]),
}).strict().superRefine((value,ctx)=>{
  if(value.enabled&&!value.message.trim())ctx.addIssue({code:'custom',path:['message'],message:'اكتب نص الإعلان قبل تفعيله.'});
  if(value.message.includes('{coupon}')&&!value.couponCode)ctx.addIssue({code:'custom',path:['couponCode'],message:'اكتب الكود أو احذف متغيره من النص.'});
  if(!!value.href!==!!value.buttonLabel)ctx.addIssue({code:'custom',path:['buttonLabel'],message:'أدخل نص الزر ورابطه معًا، أو امسحهما معًا.'});
  if(value.startsAt&&value.endsAt&&Date.parse(value.startsAt)>=Date.parse(value.endsAt))ctx.addIssue({code:'custom',path:['endsAt'],message:'نهاية الإعلان يجب أن تكون بعد بدايته.'});
});
export const siteSettingsSchema = z.object({
    ...contentTextSchema,
    heroImageUrl:contentImage.optional(),donationLogoUrl:contentImage.optional(),showDonation:z.boolean().optional(),showFeatures:z.boolean().optional(),
    otpLogoUrl:z.string().max(2000).refine(isOtpLogoUrl,'أدخل رابط HTTPS أو مسارًا محليًا آمنًا لشعار رسالة الدخول.').optional(),
    otpAccentColor:color.optional(),
    siteName: label(60),
    tagline: optionalText(180),
    heroTitle: label(160),
    heroSubtitle: optionalText(500),
    footerText: optionalText(200),
    footerWhatsApp: z.string().max(36).transform(whatsAppNumber).refine(v=>!v||/^[1-9]\d{6,14}$/.test(v),'أدخل رقم واتساب دوليًا بمفتاح الدولة.').optional(),
    footerLinkedIn: optionalText(360).refine(v=>!v||linkedInProfile(v),'أدخل رابط ملف شخصي على لينكدإن.').optional(),
    footerAvatar: z.union([z.literal(creatorFooter.footerAvatar),logo]).optional(),
    logoText: optionalText(12),
    logoUrl: logo,
    primaryColor: color,
    defaultDark: z.boolean(),
    soundEnabled: z.boolean(),
    buttonSounds:z.boolean().optional(),stormSounds:z.boolean().optional(),soundVolume:z.number().int().min(0).max(100).optional(),
    audioLibrary:audioLibrarySchema.optional(),
    announcement:announcementSchema.optional(),
    catalogTitle:optionalText(100).optional(),catalogSubtitle:optionalText(300).optional(),
    joinBannerTitle:optionalText(100).optional(),joinBannerText:optionalText(300).optional(),
    showStats:z.boolean().optional(),showJoinBanner:z.boolean().optional(),showHowTo:z.boolean().optional(),
  }).strict();

export const appDataSchema = z.object({
  settings:siteSettingsSchema,
  categories: z.array(z.object({id, name: label(80), icon: optionalText(80), color, enabled:z.boolean()}).strict()).min(1).max(150),
  games: z.array(z.object({
    id, engine: z.enum(['letters', 'quiz', 'crime', 'live','jarimah','words','hive','salfa','guess']), title: label(100), description: optionalText(600),
    enabled: z.boolean(), badge: optionalText(60), players: optionalText(60), duration: optionalText(60),
    color, order: z.number().int().min(0).max(10000), settings: gameSettings,
    coverImage:contentImage.optional(),coverAlt:optionalText(180).optional(),
  }).strict()).min(1).max(34),
  questions: z.array(questionFieldsSchema).max(5000),
}).strict().superRefine((data, ctx) => {
  for (const name of ['categories', 'games', 'questions'] as const) {
    const ids = new Set<string>();
    data[name].forEach((item, index) => {
      if (ids.has(item.id)) ctx.addIssue({code:'custom', path:[name,index,'id'], message:'المعرّف مكرر'});
      ids.add(item.id);
    });
  }
  const categories = new Set(data.categories.map(item=>item.id));
  data.games.forEach((game, index) => {
    if(!['words','salfa','guess'].includes(game.engine) && Object.values(game.settings).some(v=>Array.isArray(v)&&v.some(x=>x!==null&&typeof x==='object'))){
      ctx.addIssue({code:'custom',path:['games',index,'settings'],message:'بنك بطاقات الكلمات مخصص للعبة ولا كلمة.'});
    }
    const guide=guideSettings.safeParse(game.settings);
    if(!guide.success)for(const issue of guide.error.issues)ctx.addIssue({code:'custom',path:['games',index,'settings',...issue.path],message:issue.message});
    const result = gameSettingRules[game.engine].safeParse(game.settings);
    if (game.engine==='quiz' && game.settings.hintMode==='percent' && Number(game.settings.hintCost??0)>100) {
      ctx.addIssue({code:'custom',path:['games',index,'settings','hintCost'],message:'نسبة خصم التلميح لا تتجاوز ١٠٠٪.'});
    }
    if (!result.success) result.error.issues.forEach(issue => ctx.addIssue({
      code: 'custom', path: ['games',index,'settings',...issue.path],
      message: ['salfa','guess'].includes(game.engine)?issue.message:`راجع قيمة أحد إعدادات «${game.title}» ضمن النطاق المسموح.`,
    }));
  });
  data.questions.forEach((item,index) => {
    if (!categories.has(item.categoryId)) ctx.addIssue({code:'custom', path:['questions',index,'categoryId'], message:'فئة السؤال غير موجودة'});
    if (item.game === 'letters') {
      const letter = normalizeLetter(item.letter || '');
      if (!/^[ابتثجحخدذرزسشصضطظعغفقكلمنهوي]$/.test(letter)) ctx.addIssue({code:'custom', path:['questions',index,'letter'], message:'اختر حرفًا عربيًا للسؤال'});
      else if (!letterMatchesAnswer(letter,item.answer)) ctx.addIssue({code:'custom', path:['questions',index,'answer'], message:'إجابة سؤال الحروف يجب أن تبدأ بالحرف المختار'});
    }
    if (item.format && (item.game!=='quiz' || item.options)) ctx.addIssue({code:'custom',path:['questions',index,'format'],message:'التمثيل مخصص لتحدّي سمرة ويُحفظ دون خيارات.'});
    if (item.game === 'live' || (item.game === 'quiz' && item.options)) {
      const result = checkLiveOptions(item.options, item.answer);
      if (result.error) ctx.addIssue({code:'custom', path:['questions',index,'options'], message:result.error});
      else { item.options = result.choices; item.answer = result.correct!; }
    } else if (item.options) ctx.addIssue({code:'custom', path:['questions',index,'options'], message:'خيارات الإجابة مخصصة لتحدّي سمرة ولمحة.'});
  });
});

export function validateAppData(value: unknown): AppData {
  return appDataSchema.parse(value) as AppData;
}

export const updateSchema = z.object({
  revision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1),
  data: appDataSchema,
}).strict();

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (origin !== parsed.origin || !['https:','http:'].includes(parsed.protocol)) return false;
    const relationship=request.headers.get('sec-fetch-site');
    if(relationship==='cross-site')return false;
    if(origin===new URL(request.url).origin)return true;
    const fwd=(request.headers.get('x-forwarded-host')||request.headers.get('host')||'').split(',')[0]!.trim();
    if(fwd&&parsed.host===fwd)return true;
    if(relationship==='same-origin')return true;
    // Browsers set Sec-Fetch-Site themselves. It survives a proxy rewriting the request hostname.
    if(relationship==='same-origin' && parsed.protocol==='https:')return true;
    return false;
  } catch { return false; }
}
