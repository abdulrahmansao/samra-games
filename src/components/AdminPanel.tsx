'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BarChart3, BookOpen, Boxes, Check, ChevronLeft, ChevronRight, Copy, Download, Eye, Gamepad2, Layers3, Loader2, Palette, Plus, Search, Settings2, ShieldCheck, Sparkles, Trash2, Upload, WandSparkles, X, Pencil, Save, AlertCircle, CircleHelp, Filter, UsersRound, RefreshCw, Mic } from 'lucide-react';
import type { AppData, Category, Difficulty, GameConfig, Question, SiteSettings } from '@/lib/types';
import {creatorFooter} from '@/lib/site-footer';
import { arabicNumber, difficultyLabels } from '@/lib/types';
import { appDataSchema, siteSettingsSchema, checkLiveOptions, questionFieldsSchema, letterMatchesAnswer } from '@/lib/platform-validation';
import {applyBrief,type DraftBrief} from '@/lib/question-draft';
import {isGuideVideoUrl} from '@/lib/guide-video-url';
import {hiveQuestions} from '@/lib/hive-bank';
import {HIVE_POWER_IDS,hivePowerChoices} from '@/lib/hive-powers';
import { JARIMAH_ROLES } from '@/lib/jarimah-roles';
import { duplicateKey, deduplicateIncoming, scanQuestionDuplicates, findNewQuestionDuplicates, type SkippedQuestion } from '@/lib/question-duplicates';
import WordCardsEditor from './WordCardsEditor';
import SalfaAdmin from './SalfaAdmin';
import GuessAdmin from './GuessAdmin';
import UsersAdmin from './UsersAdmin';
import SubscriptionsAdmin from './SubscriptionsAdmin';
import DuplicateReport from './AdminQuestionReview';
import AdminImportReview, { type LetterReviewRow, type ImportSummary } from './AdminImportReview';
import QuestionAssistant from './QuestionAssistant';
import QuestionImportWizard from './QuestionImportWizard';
import './admin.css';
import SiteContentEditor from './SiteContentEditor';
import AudioAdmin from './AudioAdmin';
import AdminImageField from './AdminImageField';
import {siteContentDefaults} from '@/lib/site-content';

type Tab = 'overview' | 'questions' | 'categories' | 'games' | 'identity' | 'ai' | 'directory' | 'subscriptions' | 'content' | 'audio';
type Props = { data: AppData; onSave: (next: AppData) => Promise<void>; onExit: () => void; onLaunchGame?: (game:GameConfig)=>void; aiAvailable?: boolean; ownerScope?: string; revision?: number; importSummary?:ImportSummary; letterReview?:readonly LetterReviewRow[]; onDirtyChange?: (dirty: boolean) => void };
const tabs: { id: Tab; label: string; icon: typeof BarChart3 }[] = [
  { id: 'overview', label: 'نظرة عامة', icon: BarChart3 }, { id: 'questions', label: 'بنك الأسئلة', icon: BookOpen },
  { id: 'categories', label: 'الفئات', icon: Layers3 }, { id: 'games', label: 'الألعاب', icon: Gamepad2 },
  { id: 'directory', label: 'المستخدمون والجلسات', icon: UsersRound },
  { id: 'subscriptions', label: 'الباقات والخصومات', icon: Boxes },
  { id: 'content', label: 'النصوص والصور', icon: Pencil },
  { id: 'audio', label: 'الصوتيات', icon: Mic },
  { id: 'identity', label: 'الهوية والتخصيص', icon: Palette }, { id: 'ai', label: 'مساعد الأسئلة', icon: Sparkles },
];
const uid = () => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const normalize = (x: string) => x.trim().replace(/[\u064B-\u065F\u0670ـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const letters = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');
const gameNames = { letters: 'حروف وألوف', quiz: 'تحدّي سمرة', crime: 'مافيا', live: 'لمحة', jarimah:'لغز منتصف الليل', words:'ولا كلمة', hive:'خلية+', salfa:'برا السالفة', guess:'تحدي الصور' };
const textGuard = (s: unknown, max = 1000): s is string => typeof s === 'string' && !!s.trim() && s.length <= max;

function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, input, select, textarea')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'Tab') { const list = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,[tabindex="0"]') || [])]; if (!list.length) return; if (e.shiftKey && document.activeElement === list[0]) { e.preventDefault(); list[list.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === list[list.length - 1]) { e.preventDefault(); list[0].focus(); } } };
    document.addEventListener('keydown', key); return () => { document.removeEventListener('keydown', key); previous?.focus(); };
  }, []);
  return <div className="ad-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className={`ad-modal ${wide ? 'ad-modal-wide' : ''}`} ref={ref} role="dialog" aria-modal="true" aria-label={title}><div className="ad-modal-head"><h2>{title}</h2><button className="ad-icon" onClick={onClose} aria-label="إغلاق"><X size={20} /></button></div>{children}</div></div>;
}
function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) { return <label className="ad-switch-label"><input type="checkbox" role="switch" aria-label={label || "تغيير التفضيل"} checked={checked} onChange={e => onChange(e.target.checked)} /><span className="ad-switch" /><span>{label}</span></label>; }

type AdminCollection = 'games' | 'questions' | 'categories';
type FieldEdit = {section:'settings'|AdminCollection; id:string; before?:unknown; after?:unknown};
type LocalDraft = {edits:FieldEdit[]; revision?:number};
const equalValue = (a:unknown,b:unknown) => a===b || JSON.stringify(a)===JSON.stringify(b);
const isRecord = (v:unknown): v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v);
const safeField = (key:string) => !['__proto__','constructor','prototype'].includes(key);

function changesFrom(base:AppData, draft:AppData):FieldEdit[] {
  const edits:FieldEdit[]=[];
  for (const key of Object.keys(siteSettingsSchema.shape) as (keyof SiteSettings)[]) {
    if (!equalValue(base.settings[key],draft.settings[key])) edits.push({section:'settings',id:key,before:base.settings[key],after:draft.settings[key]});
  }
  for (const section of ['games','questions','categories'] as const) {
    if(base[section]===draft[section])continue;
    const oldById = new Map(base[section].map(item => [item.id,item] as const));
    const newById = new Map(draft[section].map(item => [item.id,item] as const));
    for (const id of new Set([...oldById.keys(),...newById.keys()])) {
      const before=oldById.get(id), after=newById.get(id);
      if (!equalValue(before,after)) edits.push({section,id,before,after});
    }
  }
  return edits;
}
function mergeValue(before:unknown, local:unknown, remote:unknown, path:string, preferLocal:boolean, conflicts:string[]):unknown {
  if (equalValue(local,before)) return remote;
  if (equalValue(remote,before)||equalValue(remote,local)) return local;
  if (isRecord(before)&&isRecord(local)&&isRecord(remote)) {
    const merged:Record<string,unknown>={};
    for (const key of new Set([...Object.keys(before),...Object.keys(local),...Object.keys(remote)])) {
      if (!safeField(key)) continue;
      const value=mergeValue(before[key],local[key],remote[key],path,preferLocal,conflicts);
      if (value!==undefined) merged[key]=value;
    }
    return merged;
  }
  if (!conflicts.includes(path)) conflicts.push(path);
  return preferLocal?local:remote;
}
function applyChanges(latest:AppData, edits:FieldEdit[], preferLocal:boolean) {
  const next=clone(latest); const conflicts:string[]=[];
  for (const edit of edits) {
    if (!edit || typeof edit.id!=='string' || !safeField(edit.id)) continue;
    if (edit.section==='settings') {
      if (!Object.hasOwn(siteSettingsSchema.shape,edit.id)) continue;
      const settings=next.settings as unknown as Record<string,unknown>;
      settings[edit.id]=mergeValue(edit.before,edit.after,settings[edit.id],'هوية المنصة',preferLocal,conflicts);
      continue;
    }
    if (!['games','categories','questions'].includes(edit.section)) continue;
    const rows=next[edit.section] as Array<{id:string}>;
    const index=rows.findIndex(row=>row.id===edit.id);
    const row=rows[index] as unknown as Record<string,unknown>|undefined;
    const label=row?.title ?? row?.name ?? row?.question ?? edit.id;
    const merged=mergeValue(edit.before,edit.after,row,String(label),preferLocal,conflicts);
    if (merged===undefined) {if(index!==-1) rows.splice(index,1);continue;}
    if (!isRecord(merged)||merged.id!==edit.id) continue;
    const record=merged as {id:string};
    if (index===-1) rows.push(record); else rows[index]=record;
  }
  return {data:next,conflicts};
}

type SettingsEditorProps = { game: GameConfig; update: (key: string, value: unknown) => void };

function HomeContentEditor({settings,change}:{settings:SiteSettings;change:<K extends keyof SiteSettings>(key:K,value:SiteSettings[K])=>void}){
  const fields=[
    ['catalogTitle','عنوان كتالوج الألعاب','اللعبة عليكم، الوناسة علينا',100],
    ['catalogSubtitle','وصف الكتالوج','من أول حرف لآخر اتهام… كل لعبة لها حكاية.',300],
    ['joinBannerTitle','عنوان دعوة الانضمام','معك رمز من المضيف؟',100],
    ['joinBannerText','نص دعوة الانضمام','ادخل من جوّالك باسمك، واختر فريقك أو اكتشف دورك الخاص.',300],
  ] as const;
  return <section className="ad-panel ad-portal-controls"><h3>محتوى الصفحة الرئيسية</h3><div className="ad-fields">
    {fields.map(([key,label,fallback,max])=><label key={key}>{label}<input maxLength={max} value={settings[key]??''} placeholder={fallback} onChange={e=>change(key,e.target.value)}/></label>)}
    <div className="ad-form-divider">الأقسام الظاهرة</div>
    <Toggle label="شريط إحصاءات الألعاب والأسئلة" checked={settings.showStats!==false} onChange={v=>change('showStats',v)}/>
    <Toggle label="بطاقة الانضمام إلى غرفة" checked={settings.showJoinBanner!==false} onChange={v=>change('showJoinBanner',v)}/>
    <Toggle label="قسم خطوات اللعب في الرئيسية" checked={settings.showHowTo!==false} onChange={v=>change('showHowTo',v)}/>
    <small className="ad-help">عند ترك حقل نصي فارغًا يظهر نص ألعاب سمرة الأصلي.</small>
  </div></section>;
}
function GameGuideEditor({game,update}:SettingsEditorProps){
  const settings=game.settings;
  return <details className="ad-rule-details"><summary>مقدمة اللعبة وفيديو الشرح</summary>
    <div className="ad-fields">
      {game.engine!=='letters'&&<Toggle label="عرض المقدمة المتحركة عند بدء لعبة جديدة" checked={settings.introEnabled!==false} onChange={v=>update('introEnabled',v)}/>}
      <Toggle label="إظهار زر شرح سريع لهذه اللعبة" checked={settings.guideEnabled!==false} onChange={v=>update('guideEnabled',v)}/>
      <label>عنوان الشرح<input maxLength={80} placeholder="استخدام عنوان الشرح الأصلي" value={settings.guideTitle??''} onChange={e=>update('guideTitle',e.target.value)} /></label>
      <label>مقدمة الشرح<textarea maxLength={240} rows={2} placeholder="استخدام المقدمة الأصلية" value={settings.guideIntro??''} onChange={e=>update('guideIntro',e.target.value)}/></label>
      <label>خطوات اللعب<textarea maxLength={950} rows={3} placeholder="حتى ثماني خطوات، كل خطوة في سطر" value={settings.guideSteps??''} onChange={e=>{const v=e.target.value;e.target.setCustomValidity(!v.trim()||v.split(/\r?\n/).filter(line=>line.trim()).length<=8?'':'اكتب حتى ثماني خطوات أو اترك الحقل فارغًا.');update('guideSteps',v);}}/></label>
      <label>فيديو مخصص<input type="text" dir="ltr" maxLength={1000} placeholder="/guides/…mp4" value={settings.guideVideoUrl??''} onChange={e=>{e.target.setCustomValidity(isGuideVideoUrl(e.target.value)?'':'أدخل رابط فيديو مباشرًا أو مسارًا محليًا صالحًا.');update('guideVideoUrl',e.target.value);}} /></label>
      <p className="ad-help">اترك الحقول فارغة لاستخدام شرح ألعاب سمرة المرفق. يقبل الفيديو الخاص رابط MP4 مباشرًا.</p>
    </div>
  </details>;
}
function GameRulesEditor({ game, update, hiveCategories }: SettingsEditorProps & {hiveCategories:Category[]}) {
  const rules = game.settings;
  function numberField(key: string, label: string, fallback: number, min: number, max: number, hint?: string) {
    return <label key={key}>{label}<input type="number" required min={min} max={max} step={1} value={rules[key] ?? fallback} onChange={event => update(key, event.target.value === '' ? '' : Number(event.target.value))} />{hint && <small>{hint}</small>}</label>;
  }
  function toggle(key: string, label: string, fallback = true) {
    return <Toggle key={key} label={label} checked={rules[key] ?? fallback} onChange={value => update(key, value)} />;
  }
  if (game.engine === 'salfa') return <SalfaAdmin game={game} update={update}/>;
  if (game.engine === 'guess') return <GuessAdmin game={game} update={update}/>;
  if (game.engine === 'letters') {
    const levels: Difficulty[] = rules.levels ?? ['easy','medium','hard'];
    const changeLevel = (level: Difficulty) => {
      if (levels.includes(level) && levels.length === 1) return;
      update('levels', levels.includes(level) ? levels.filter(item => item !== level) : [...levels, level]);
    };
    return <>
      <div className="ad-form-divider">اسم الجولة والفرق</div>
      <label>عنوان جولة الحروف<input maxLength={60} value={rules.title ?? 'حروف مع سمرة'} onChange={e => update('title',e.target.value)} /></label>
      <div className="ad-fields-two">
        {[['team1Name','اسم الفريق الأول','الفريق البنفسجي'],['team2Name','اسم الفريق الثاني','الفريق الأخضر']].map(([key,label,fallback]) =>
          <label key={key}>{label}<input maxLength={30} value={rules[key] ?? fallback} onChange={e => update(key,e.target.value)} /></label>)}
      </div>
      <div className="ad-fields-three">
        {[['team1Color','لون الفريق الأول','#7654cf'],['team2Color','لون الفريق الثاني','#45b991'],['cellColor','لون الخلية','#f3eee4']].map(([key,label,fallback]) =>
          <label key={key}>{label}<input type="color" value={rules[key] ?? fallback} onChange={e => update(key,e.target.value)} /></label>)}
      </div>
      <div className="ad-form-divider">لوحة الحروف والعرض</div>
      <div className="ad-fields-three">
        <label>أبعاد اللوحة<select value={rules.boardSize ?? 5} onChange={e => update('boardSize',Number(e.target.value))}>{[5,6,7].map(n => <option key={n} value={n}>{arabicNumber(n)} × {arabicNumber(n)}</option>)}</select></label>
        <label>حجم عرض الخلية<select value={rules.cellSize ?? 'normal'} onChange={e => update('cellSize',e.target.value)}><option value="normal">عادي</option><option value="large">كبير</option><option value="xl">كبير جدًا</option></select></label>
        {numberField('answerSeconds','وقت الإجابة بعد الجرس',10,10,120,'بالثواني. يبدأ عند أول ضغطة. إذا انتقل الدور، يقرأ الفريق الثاني السؤال كاملًا ثم يحصل على الوقت نفسه.')}
      </div>
      <details className="ad-rule-details"><summary>إعداد متقدم للشاشة الواحدة</summary>
        {toggle('localWaitLimit','تحديد وقت لانتظار أول ضغطة')}
        {rules.localWaitLimit!==false?numberField('timer','حدّ انتظار الضغطة الأولى',60,15,120,'بالثواني. يبدأ عند فتح الجرس ويتوقف عند أول ضغطة.'):<p className="ad-help">بدون حد. يبقى الجرس مفتوحًا حتى أول ضغطة.</p>}
      </details>
      <fieldset className="ad-level-select"><legend>مستويات الصعوبة الافتراضية</legend>
        {(Object.keys(difficultyLabels) as Difficulty[]).map(level => <label key={level}><input type="checkbox" checked={levels.includes(level)} disabled={levels.length === 1 && levels.includes(level)} onChange={() => changeLevel(level)} />{difficultyLabels[level]}</label>)}
      </fieldset>
      <div className="ad-form-divider">طريقة قراءة السؤال</div>
      <div className="ad-setting-toggles">
        {toggle('progressiveReveal','عرض السؤال كلمةً بكلمة حتى أول ضغطة جرس')}
        {toggle('hostHandsetOnly','إظهار نص السؤال على جوال المضيف فقط',false)}
      </div>
      <p className="ad-help">تُطبَّق هذه الإعدادات على الجلسات الجديدة. يستطيع المضيف تغييرها قبل البدء. يستطيع المضيف أيضًا تعديل وقت الإجابة بين الأسئلة.</p>
      {toggle('introEnabled','عرض مقدمة متحركة باسم الجولة')}
    </>;
  }
  if (game.engine === 'quiz') return <>
    <div className="ad-goal-panel"><div><span className="ad-eyebrow">تحدّي سمرة</span><h3>هدف الفوز</h3><p>حدّد رصيد الفوز، أو اختَر اللعب حتى نهاية اللوحة ثم يفوز الفريق الأعلى نقاطًا.</p></div>
      <div className="ad-goal-value">
        {rules.targetScore===0?<div className="ad-unlimited"><strong>اللعب بدون هدف</strong><small>يستطيع المضيف إنهاء اللعب في أي وقت، ويستمر ما دامت هناك أسئلة متاحة.</small></div>:numberField('targetScore','النقاط المطلوبة للفوز',2000,1,100000)}
        <div className="ad-goal-presets">{[1000,2000,3000,0].map(n=><button type="button" key={n} aria-pressed={(rules.targetScore??2000)===n} onClick={()=>update('targetScore',n)}>{n?arabicNumber(n):'بدون هدف'}</button>)}</div>
      </div></div>
    <p className="ad-help">قيم خلايا اللوحة ثابتة. السهل ٢٠٠، والمتوسط ٤٠٠، والصعب ٦٠٠ نقطة.</p>
    <div className="ad-form-divider">بطاقات كل فريق</div>
    {numberField('powerLimit','عدد وسائل المساعدة لكل فريق',4,0,11,'يختار كل فريق بطاقاته قبل بدء الجلسة. الحد الافتراضي ٤، والصفر يعطّل البطاقات. يُطبّق التعديل على الجلسات الجديدة.')}
    <div className="ad-form-divider">وسائل المساعدة قبل كشف السؤال</div>
    <div className="ad-setting-toggles">{toggle('enablePit','الحفرة')}{toggle('enableDouble','مضاعفة النقاط')}</div>
    <p className="ad-help">إذا أجاب الفريق صح مع الحفرة، يكسب نقاط السؤال وتُخصم من الفريق المستهدف. أما المضاعفة فتمنح الفريق ضعف نقاط السؤال. كل وسيلة مرة واحدة لكل فريق.</p>
    <details className="ad-rule-details"><summary>قواعد الجولة والمساعدات الأخرى</summary><div className="ad-fields-two">
      {numberField('defaultCategoryCount','عدد الأقسام الافتراضي',6,4,8)}
      {numberField('timer','وقت السؤال بالثواني',60,5,300)}
      {numberField('rounds','عدد الجولات',1,1,10)}
      {numberField('questionsPerRound','أقصى أسئلة الجولة',48,1,48,'تتوقف الجولة عند نفاد خلايا اللوحة.')}
      <label>الوضع الافتراضي<select value={rules.mode??'verbal'} onChange={e=>update('mode',e.target.value)}><option value="verbal">المضيف بدون جوالات</option><option value="phone">جوالات القادة</option><option value="buzzer">الجواب الأسرع</option><option value="bell">جرس الأول</option></select></label>
      <label>حسم التعادل<select value={rules.tieRule??'speed'} onChange={e=>update('tieRule',e.target.value)}><option value="speed">زمن الإجابات الصحيحة</option><option value="extra">سؤال فاصل</option></select></label>
      <label>قيمة السرقة<select value={rules.stealRate??50} onChange={e=>update('stealRate',Number(e.target.value))}><option value={50}>نصف النقاط</option><option value={100}>كامل النقاط</option></select></label>
      <p className="ad-help">استشارة الصديق تمنح الفريق ٦٠ ثانية. إذا نجحت السرقة يحصل الفريق السارق على النسبة المحددة من قيمة السؤال الأصلية، ولا تُطبّق حفرة الفريق الأول أو مضاعفته.</p>
    </div><div className="ad-setting-toggles">
      {toggle('enableFriend','اتصال بصديق بعد الكشف')}{toggle('enableEliminate','حذف خيارين خاطئين')}
      {toggle('enablePass','تمرير السؤال')}{toggle('enableSteal','سرقة السؤال')}
      {toggle('enableRetry','إجابتين خلال وقت السؤال نفسه')}{toggle('enableBlock','بلوك لفريق منافس')}{toggle('enableSilence','سكت لاعب في وضع الجوال')}
      {toggle('enableReview','طلب مراجعة')}{toggle('enableTime','تمديد الوقت دقيقة · مرة لكل فريق',rules.enablePause??true)}
      {toggle('captainOnly','القادة فقط افتراضيًا في الجواب الأسرع',true)}
      {toggle('lockAnswer','اعتماد أول إجابة في السؤال الموجّه')}{toggle('wrongPenalty','خصم قيمة السؤال عند الخطأ',false)}{toggle('showAnswers','عرض الإجابات بعد اعتماد النتيجة',false)}
      {toggle('allowTeamSwitch','تبديل الفريق أثناء الانتظار')}
    </div></details>
  </>;
  if(game.engine==='hive'){
    const powers:readonly string[]=rules.powers??HIVE_POWER_IDS;
    return <>
      <div className="ad-form-divider">إعدادات خلية+</div>
      <div className="ad-fields-two">{numberField('seconds','وقت الإجابة بالثواني',45,10,120)}
        <label>طريقة اللعب الافتراضية<select value={rules.mode??'host'} onChange={e=>update('mode',e.target.value)}>
          <option value="host">شاشة المضيف</option><option value="phones">دخول الفرق من الجوال</option>
        </select></label>
      </div>
      <fieldset className="ad-level-select"><legend>وسائل المساعدة المتاحة</legend>
        {hivePowerChoices.map(({id,name,description})=><label key={id} title={description}><input type="checkbox" checked={powers.includes(id)}
          onChange={e=>update('powers',e.target.checked?[...powers,id]:powers.filter(p=>p!==id))}/>{name}</label>)}
      </fieldset>
      <fieldset className="ad-level-select"><legend>الفئات المحددة قبل دخول المضيف</legend>
        {hiveCategories.map(c=><label key={c.id}><input type="checkbox" checked={rules.categoryIds?.includes(c.id)??false}
          onChange={e=>{const ids:string[]=rules.categoryIds??[];update('categoryIds',e.target.checked?[...ids,c.id]:ids.filter(id=>id!==c.id));}}/>{c.name}</label>)}
      </fieldset>
      {toggle('soundEnabled','تشغيل مؤثرات الصوت في اللعبة')}
      <p className="ad-help">تستخدم خلية+ أسئلة تحدّي سمرة ولمحة من الفئات المفعّلة. أضف سؤالًا أو عدّله من بنك الأسئلة ليظهر في الجلسات الجديدة.</p>
    </>;
  }
  if (game.engine === 'words') return <>
    <div className="ad-form-divider">جولات التمثيل الصامت</div>
    <p className="ad-help">اختر القيم الافتراضية للجلسات الجديدة. يحدد المضيف مدة الدور، ويختار الفريق مجال المشهد ومستواه قبل التمثيل.</p>
    <div className="ad-fields-three">{numberField('timer','مدة الدور بالثواني',60,15,300)}{numberField('rounds','عدد الجولات',3,1,10)}{numberField('fixedPoints','نقاط التخمين الصحيح (٠ لقيمة البطاقة)',0,0,5000)}</div>
    <WordCardsEditor cards={rules.cards} update={cards=>update('cards',cards)}/>
  </>;
  if (game.engine === 'jarimah') return <>
    <div className="ad-form-divider">أسماء شخصيات لغز منتصف الليل</div>
    <p className="ad-help">غيّر اسم أي بطاقة. تحتفظ البطاقة بقدرتها وتظهر الأسماء الجديدة عند إنشاء الغرفة التالية.</p>
    <div className="ad-fields-two">{JARIMAH_ROLES.map(role=><label key={role.id}>{role.name}
      <input required maxLength={40} value={rules[role.key]??role.name} onChange={e=>update(role.key,e.target.value)} />
    </label>)}</div>
    <div className="ad-form-divider">مؤقتات الليلة</div>
    <div className="ad-fields-three">
      {numberField('nightTime','ثواني تنفيذ دور الليل',45,15,120)}
      {numberField('discussionTime','ثواني النقاش',120,15,600)}
      {numberField('voteTime','ثواني التصويت',45,15,180)}
    </div>
  </>;
  if (game.engine === 'crime') return <>
    <div className="ad-form-divider">توقيت المراحل الافتراضي</div>
    <p className="ad-help">يضبط المقدّم أوقات الغرفة عند فتحها.</p>
    <div className="ad-fields-three">
      {numberField('discussionTime','وقت النقاش بالثواني',120,15,600)}
      {numberField('nightTime','وقت الليل بالثواني',75,15,600)}
      {numberField('voteTime','وقت التصويت بالثواني',60,15,600)}
    </div>
    <div className="ad-setting-toggles">{toggle('doctorEnabled','تفعيل دور الطبيب افتراضيًا')}{toggle('detectiveEnabled','تفعيل دور المحقق افتراضيًا')}</div>
  </>;
  return <>
    <div className="ad-form-divider">إعدادات تحدّي لمحة</div>
    <div className="ad-fields-two">
      {numberField('timer','وقت السؤال بالثواني',20,5,120)}
      {numberField('questionCount','عدد أسئلة الجولة الافتراضي',8,1,50)}
      {numberField('points','نقاط الإجابة الصحيحة',1000,10,5000)}
      {numberField('maxPlayers','سعة الغرفة',40,1,60)}
    </div>
    <div className="ad-setting-toggles">
      {toggle('speedBonus','احتساب النقاط بحسب سرعة الإجابة')}
      {toggle('shuffleQuestions','خلط ترتيب الأسئلة')}
      {toggle('allowCustom','السماح للمقدّم بإضافة أسئلته الخاصة')}
    </div>
  </>;
}


type DirectoryKind = 'accounts' | 'rooms' | 'saves';
type DirectoryReport = {
  accounts: Array<{id:string;name:string;phone:string;createdAt:string|number;lastLoginAt:string|number;activeSessions:number;savedGames:number}>;
  rooms: Array<{code:string;kind:string;title:string;hostName:string;playerCount:number;phase:string;createdAt:string|number;updatedAt:string|number;participants?:Array<{name:string}>}>;
  saves: Array<{ownerName:string;key:string;title:string;game:string;finished:boolean;updatedAt:string|number;revision:number}>;
  totals: Record<DirectoryKind | 'activeSessions',number> & {activeAccounts?:number};
};
const directoryLabels: Record<DirectoryKind,string> = {accounts:'الحسابات',rooms:'غرف اللعب',saves:'الجولات المحفوظة'};
const phaseNames: Record<string,string> = {lobby:'بانتظار اللاعبين',reveal:'الكشف',night:'الليل',discussion:'النقاش',vote:'التصويت',verdict:'نتيجة التصويت',finished:'مكتملة',question:'السؤال مفتوح',results:'النتائج',leaderboard:'الترتيب',closed:'مغلقة',answer:'إجابة',guess:'تخمين السالفة',drawing:'دور الرسم',roundResult:'نتيجة الجولة',revealRoles:'البطاقات السرية',answers:'كتابة الأجوبة'};
function showDate(value: string|number|undefined) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ar-SA-u-ca-gregory',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Riyadh'});
}
function DirectoryPanel() {
  const [kind,setKind] = useState<DirectoryKind>('accounts');
  const [offset,setOffset] = useState(0);
  const [refresh,setRefresh] = useState(0);
  const [report,setReport] = useState<DirectoryReport|null>(null);
  const [error,setError] = useState('');
  const limit = 30;
  useEffect(() => {
    const controller = new AbortController();
    setError(''); setReport(null);
    async function fetchReport() {
      try {
        const res = await fetch('/api/admin-data?offset='+offset+'&limit='+limit,{cache:'no-store',credentials:'same-origin',signal:controller.signal});
        const response = await res.json() as DirectoryReport & {error?:string};
        if (!res.ok || !response.totals) throw new Error(response.error || 'تعذّر تحميل سجل اللاعبين.');
        if (!controller.signal.aborted) setReport(response);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof TypeError ? 'انقطع الاتصال أثناء تحميل السجل. حاول مرة أخرى.' : err instanceof Error ? err.message : 'تعذّر تحميل السجل.');
      }
    }
    fetchReport();
    return () => controller.abort();
  },[offset,refresh]);
  const pageTotal = report?.totals[kind] ?? 0;
  const columns = kind === 'accounts' ? ['اللاعب','رقم الجوال','التسجيل','آخر دخول','جلسات الدخول','جولات محفوظة'] : kind === 'rooms' ? ['الغرفة','المقدّم','المشاركون','المرحلة','آخر نشاط'] : ['الجولة','المالك','الحالة','آخر حفظ'];
  const selectKind = (item: DirectoryKind) => { setOffset(0); setKind(item); };
  return <>
    <div className="ad-section-title"><div><span className="ad-eyebrow">سجل المنصة</span><h2>اللاعبون والجلسات</h2><p>راجع الحسابات والغرف والجولات المحفوظة وتوقيت آخر نشاط.</p></div><button className="ad-btn" onClick={() => setRefresh(n => n+1)}><RefreshCw size={16}/>تحديث</button></div>
    {error && <p role="alert" className="ad-inline-error">{error}</p>}
    {report && <div className="ad-directory-stats">
      {([['accounts','حساب مسجّل'],['activeSessions','جلسة دخول سارية'],['rooms','غرفة لعب'],['saves','جولة محفوظة']] as const).map(([k,label]) => <div key={k}><b>{arabicNumber(report.totals[k]||0)}</b><small>{label}</small></div>)}
    </div>}
    {typeof report?.totals.activeAccounts==='number' && <div className="ad-directory-summary">
      <span>{arabicNumber(report.totals.activeAccounts)} حساب لديه جلسة دخول سارية</span>
      <span>{arabicNumber(Math.max(0,report.totals.accounts-report.totals.activeAccounts))} حساب بلا جلسة دخول سارية</span>
    </div>}
    <section className="ad-panel ad-directory-panel">
      <div className="ad-directory-tabs">{(Object.keys(directoryLabels) as DirectoryKind[]).map(key => <button key={key} aria-pressed={kind===key} className={kind===key?'active':''} onClick={() => selectKind(key)}>{directoryLabels[key]}</button>)}</div>
      {!report && !error && <div className="ad-empty"><Loader2 className="ad-spin"/>جارٍ تحميل البيانات…</div>}
      {report && <><div className="ad-table-container"><table className="ad-table"><thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead><tbody>
        {kind==='accounts' && report.accounts.map(a => <tr key={a.id}><td><strong>{a.name}</strong></td><td dir="ltr">{a.phone}</td><td>{showDate(a.createdAt)}</td><td>{showDate(a.lastLoginAt)}</td><td>{arabicNumber(a.activeSessions)}</td><td>{arabicNumber(a.savedGames)}</td></tr>)}
        {kind==='rooms' && report.rooms.map(room => <tr key={room.code}><td><strong>{room.title}</strong><small dir="ltr">{room.code}</small></td><td>{room.hostName}</td><td><details><summary>{arabicNumber(room.playerCount)} مشارك</summary><p>{room.participants?.map(p => p.name).filter(Boolean).join('، ')||'لم ينضم أحد بعد'}</p></details></td><td>{phaseNames[room.phase]||'جولة جارية'}</td><td>{showDate(room.updatedAt)}</td></tr>)}
        {kind==='saves' && report.saves.map((save,i) => <tr key={save.key+'-'+i}><td><strong>{save.title || gameNames[save.game as GameConfig['engine']] || 'جولة'}</strong><small>{gameNames[save.game as GameConfig['engine']]}</small></td><td>{save.ownerName}</td><td>{save.finished?'مكتملة':'قابلة للاستكمال'}</td><td>{showDate(save.updatedAt)}</td></tr>)}
      </tbody></table></div>
      {!report[kind].length && <div className="ad-empty"><UsersRound size={26}/><p>لا توجد سجلات في هذه الصفحة.</p></div>}
      <div className="ad-pagination"><span>الصفحة {arabicNumber(Math.floor(offset/limit)+1)} من {arabicNumber(Math.max(1,Math.ceil(pageTotal/limit)))}</span><div><button className="ad-icon" aria-label="الصفحة السابقة" disabled={!offset} onClick={() => setOffset(Math.max(0,offset-limit))}><ChevronRight size={17}/></button><button className="ad-icon" aria-label="الصفحة التالية" disabled={offset+limit>=pageTotal} onClick={() => setOffset(offset+limit)}><ChevronLeft size={17}/></button></div></div>
      </>}
    </section>
  </>;
}

export default function AdminPanel({ data, onSave, onExit, onDirtyChange, ownerScope, revision, importSummary, letterReview=[], onLaunchGame }: Props) {
  const [draft,setDraft]=useState<AppData>(data);
  const [tab, setTab] = useState<Tab>('overview');
  const [saving, setSaving] = useState(false);
  const [audioUploading,setAudioUploading]=useState(false);
  const savePending=useRef(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [gameFilter, setGameFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter,setSourceFilter]=useState('all');
  const [reviewedId,setReviewedId]=useState('');
  const [page, setPage] = useState(1);
  const [question, setQuestion] = useState<Question | null>(null);
  const flaggedRow=question ? letterReview.find(row=>question.id==='file-letters-p'+row[0]+'-q'+row[1]):undefined;
  const [category, setCategory] = useState<Category | null>(null);
  const [editingGame, setEditingGame] = useState<GameConfig | null>(null);
  const hiveCategories=useMemo(()=>{
    if(editingGame?.engine!=='hive')return [];
    const available=new Set(hiveQuestions(draft).map(q=>q.categoryId));
    return draft.categories.filter(c=>available.has(c.id));
  },[editingGame?.engine,draft.categories,draft.questions]);

  const [confirm, setConfirm] = useState<{ message: string; run: () => void } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [csvImportOpen,setCsvImportOpen]=useState(false);
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<Question[]>([]);
  const [importError, setImportError] = useState('');
  const [importSkipped, setImportSkipped] = useState<SkippedQuestion[]>([]);
  const [showDuplicates,setShowDuplicates] = useState(false);
  const duplicateGroups = useMemo(()=>scanQuestionDuplicates(draft.questions),[draft.questions]);
  const [reviewBrief,setReviewBrief]=useState<DraftBrief|null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const base=useRef(data);
  const edits=useMemo(()=>changesFrom(base.current,draft),[draft]);
  const dirty=edits.length>0;
  const allowReload = useRef(false);
  const draftKey = ownerScope ? 'samar-admin-draft-v2:' + encodeURIComponent(ownerScope) : null;
  const [hydratedScope,setHydratedScope] = useState<string|null>(null);
  const [needsReload,setNeedsReload] = useState(false);
  const [draftBackupError,setDraftBackupError] = useState(false);
  const [overlap,setOverlap] = useState<{labels:string[]; remoteChoice:AppData}|null>(null);
  useEffect(() => {
    base.current=data;
    setDraft(data); setOverlap(null);
    if (draftKey) {
      try {
        const raw=sessionStorage.getItem(draftKey);
        if (raw) {
          const pending:LocalDraft=JSON.parse(raw);
          if (!Array.isArray(pending.edits)||pending.edits.length>6000) throw new Error('draft');
          const local=applyChanges(data,pending.edits,true);
          const server=applyChanges(data,pending.edits,false);
          setDraft(local.data);
          if (local.conflicts.length) setOverlap({labels:local.conflicts, remoteChoice:server.data});
          setNotice('استُعيدت تعديلاتك غير المحفوظة. راجعها ثم احفظها.');
        }
      } catch { setDraftBackupError(true); }
    }
    setHydratedScope(draftKey);
  },[draftKey]);
  useEffect(() => {
    if (!draftKey || hydratedScope!==draftKey || overlap) return;
    try {
      if (edits.length) sessionStorage.setItem(draftKey,JSON.stringify({revision,edits}));
      else sessionStorage.removeItem(draftKey);
      setDraftBackupError(false);
    } catch { setDraftBackupError(true); }
  },[edits,draftKey,hydratedScope,overlap,revision]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => { onDirtyChange?.(false); }, [onDirtyChange]);
  const activeQuestions = useMemo(()=>draft.questions.filter(q => q.enabled).length,[draft.questions]);
  const filtered = useMemo(() => draft.questions.filter(q => (gameFilter === 'all' || q.game === gameFilter) && (categoryFilter === 'all' || q.categoryId === categoryFilter) && (levelFilter === 'all' || q.difficulty === levelFilter) && (statusFilter === 'all' || q.enabled === (statusFilter === 'enabled')) &&
    (sourceFilter==='all'||(sourceFilter==='pdf'&&q.id.startsWith('file-letters-'))||(sourceFilter==='xlsx'&&q.id.startsWith('sj-xlsx-'))||
    (sourceFilter==='other'&&!q.id.startsWith('file-letters-')&&!q.id.startsWith('sj-xlsx-'))) && (!search || normalize(q.question + ' ' + q.answer).includes(normalize(search)))), [draft.questions, gameFilter, categoryFilter, levelFilter, statusFilter, sourceFilter, search]);
  const maxPages = Math.max(1, Math.ceil(filtered.length / 12));
  const safePage = Math.min(page, maxPages);
  const pageRows = filtered.slice((safePage - 1) * 12, safePage * 12);
  useEffect(() => { setPage(1); }, [search, gameFilter, categoryFilter, levelFilter, statusFilter, sourceFilter]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => { const fn = (e: BeforeUnloadEvent) => { if (dirty && !allowReload.current) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', fn); return () => window.removeEventListener('beforeunload', fn); }, [dirty]);
  const updateSettings = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => setDraft(d => ({ ...d, settings: { ...d.settings, [key]: value } }));
  const categoryName = (id: string) => draft.categories.find(c => c.id === id)?.name || 'بلا فئة';
  const leave = () => dirty ? setConfirm({ message: 'لديك تعديلات لم تُحفظ. هل تريد مغادرة لوحة الإدارة والتخلي عنها؟', run: () => { if(draftKey) try{sessionStorage.removeItem(draftKey);}catch{} onExit(); } }) : onExit();
  async function saveSnapshot(next:AppData):Promise<boolean> {
    if(savePending.current)return false;
    if(audioUploading){setError('انتظر اكتمال رفع التسجيل قبل حفظ التعديلات.');return false;}
    if(needsReload){setError('حدّث الصفحة لمراجعة النسخة الأحدث قبل محاولة الحفظ.');return false;}
    if (!next.settings.siteName.trim() || !next.settings.heroTitle.trim()) { setError('اسم المنصة والعنوان الرئيسي مطلوبان.'); setTab('identity'); return false; }
    const newGroups=findNewQuestionDuplicates(base.current.questions,next.questions);
    if(newGroups.length){setTab('questions');setShowDuplicates(true);setError('يوجد تطابق جديد في بنك الأسئلة. راجعه قبل الحفظ.');return false;}
    const checked=appDataSchema.safeParse(next);
    if (!checked.success) {
      const issue=checked.error.issues[0];
      const section=issue.path[0];
      if (section==='questions'||section==='categories'||section==='games') setTab(section);
      else if(section==='settings'&&issue.path[1]==='audioLibrary')setTab('audio');
      else if(section==='settings'&&Object.hasOwn(siteContentDefaults,String(issue.path[1])))setTab('content');
      else setTab('identity');
      const index=typeof issue.path[1]==='number' ? ' · السجل ' + arabicNumber(issue.path[1]+1) : '';
      const hint=/[ء-ي]/.test(issue.message) ? issue.message : 'أكمل الحقول المطلوبة ضمن الحدود المعروضة.';
      setError(hint+index); return false;
    }
    if (overlap) { setError('راجع الحقول المتعارضة قبل الحفظ.'); return false; }
    savePending.current=true;setSaving(true); setError('');
    try {
      const snapshot=checked.data as AppData;
      await onSave(snapshot);
      base.current=snapshot; setDraft(snapshot); setNeedsReload(false);
      setNotice('تم حفظ جميع التعديلات بنجاح');
      return true;
    } catch (err) {
      const message=err instanceof Error ? err.message : '';
      setNeedsReload(/تعارض|تغيّرت|جلسة أخرى|أعد تحميل|تحديث الصفحة|409/.test(message));
      setError(!message || /failed to fetch|network|load failed|fetch failed/i.test(message) ? 'انقطع الاتصال أثناء الحفظ. تعديلاتك باقية في هذه الصفحة، ويمكنك إعادة الحفظ.' : message);
      return false;
    } finally { savePending.current=false;setSaving(false); }
  }
  async function save(){await saveSnapshot(draft);}
  async function saveQuestion(e: React.SyntheticEvent, moveNext=false) {
    e.preventDefault(); if (!question||saving) return;
    if(flaggedRow && question.enabled && !draft.questions.some(q=>q.id===question.id && q.enabled) && reviewedId!==question.id){
      setError('راجع سبب تعليق السؤال وأكّد صحة الإجابة قبل تفعيله.');return;
    }
    const q = { ...question, question: question.question.trim(), answer: question.answer.trim(), letter: question.game === 'letters' ? question.letter?.trim() : undefined };
    if (!q.question || !q.answer || !draft.categories.some(c => c.id === q.categoryId)) { setError('اختر فئة وأكمل نص السؤال وإجابته.'); return; }
    if (q.game === 'live' || (q.game==='quiz' && q.options)) {
      const live = checkLiveOptions(q.options,q.answer);
      if (live.error) { setError(live.error); return; }
      q.options = live.choices; q.answer = live.correct!;
    } else { delete q.options; }
    if (q.game === 'letters' && (!q.letter || !letterMatchesAnswer(q.letter,q.answer))) { setError('يجب أن تبدأ الإجابة بالحرف المطلوب، ويُسمح بأل التعريف.'); return; }
    const previous=draft.questions.find(item=>item.id===q.id);
    const match=draft.questions.find(item=>item.id!==q.id && duplicateKey(item)===duplicateKey(q));
    if (match && (!previous || duplicateKey(previous)!==duplicateKey(q))) { setError('سؤال مطابق موجود في «'+categoryName(match.categoryId)+'». إجابته «'+match.answer+'». عدّل صياغتك أو راجع السؤال الموجود.'); return; }
    const checked=questionFieldsSchema.safeParse(q);
    if(!checked.success){setError('راجع طول الحقول وقيمة النقاط.');return;}
    const nextDraft={...draft,questions:draft.questions.some(x=>x.id===q.id)?draft.questions.map(x=>x.id===q.id?q:x):[q,...draft.questions]};
    setDraft(nextDraft);setError('');
    if(moveNext){
      const index=filtered.findIndex(item=>item.id===q.id),nextQuestion=index>=0?filtered[index+1]:undefined;
      if(await saveSnapshot(nextDraft)){setReviewedId('');setQuestion(nextQuestion?clone(nextQuestion):null);setNotice(nextQuestion?'حُفظ السؤال. راجع السؤال التالي.':'حُفظ السؤال؛ وصلت إلى نهاية القائمة.');}
    }else{setQuestion(null);setNotice('أُضيف السؤال للتعديلات. احفظها لنشره.');}
  }
  function saveCategory(e: React.FormEvent) { e.preventDefault(); if (!category?.name.trim()) return; if (draft.categories.some(x => x.id !== category.id && normalize(x.name) === normalize(category.name))) { setError('توجد فئة بهذا الاسم.'); return; } const c = { ...category, name: category.name.trim() }; setDraft(d => ({ ...d, categories: d.categories.some(x => x.id === c.id) ? d.categories.map(x => x.id === c.id ? c : x) : [...d.categories, c] })); setCategory(null); setError(''); }
  function exportBank() { const blob = new Blob([JSON.stringify({ version: 1, categories: draft.categories, questions: draft.questions }, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'samar-question-bank.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setNotice('تم تصدير بنك الأسئلة'); }
  function validateImport(text: string) {
    setImportError(''); setImportPreview([]); setImportSkipped([]);
    try {
      const parsed = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
      const items = Array.isArray(parsed) ? parsed : parsed.questions;
      if (!Array.isArray(items) || !items.length || items.length > 1000) throw new Error('أدخل مصفوفة من سؤال واحد إلى ١٠٠٠ سؤال، أو ملفًا يحتوي على questions.');
      const rows: Question[] = [];
      for (let i = 0; i < items.length; i++) {
        let q=items[i];
        if(reviewBrief){
          try{q=applyBrief(q,reviewBrief);}
          catch(err){throw new Error('السؤال '+arabicNumber(i+1)+' · '+(err instanceof Error?err.message:'راجع حقول السؤال.'));}
        }
        if (!q || !textGuard(q.question) || !textGuard(q.answer, 500) || !['letters', 'quiz', 'live'].includes(q.game) || !['easy', 'medium', 'hard'].includes(q.difficulty) || !draft.categories.some(c => c.id === q.categoryId)) throw new Error(`السؤال ${arabicNumber(i + 1)}: تحقّق من نص السؤال والإجابة واللعبة والمستوى ومعرّف الفئة.`);
        if (q.game === 'letters' && (typeof q.letter !== 'string' || !letters.includes(normalize(q.letter)) || !letterMatchesAnswer(q.letter,q.answer))) throw new Error(`السؤال ${arabicNumber(i + 1)}: الإجابة لا تبدأ بالحرف المحدد.`);
        if (q.source !== undefined && typeof q.source !== 'string') throw new Error(`السؤال ${arabicNumber(i + 1)}: المصدر يجب أن يكون نصًا.`);
        if (q.enabled !== undefined && typeof q.enabled !== 'boolean') throw new Error(`السؤال ${arabicNumber(i + 1)}: enabled يجب أن تكون true أو false.`);
        if (q.game==='live' || (q.game==='quiz' && q.options!==undefined)) {
          const live = checkLiveOptions(q.options,q.answer);
          if (live.error) throw new Error('السؤال ' + arabicNumber(i+1) + ' · ' + live.error);
          q.options = live.choices; q.answer = live.correct;
        }
        const row=questionFieldsSchema.safeParse({id:uid(),game:q.game,categoryId:q.categoryId,difficulty:q.difficulty,
          question:q.question,answer:q.answer,enabled:q.enabled!==false,source:q.source,letter:q.letter,
          options:q.options,points:q.points,format:q.format,hint:q.hint,explanation:q.explanation});
        if(!row.success || (q.game==='letters'&&q.options) || (q.format && (q.game!=='quiz'||q.options))) {
          throw new Error('السؤال '+arabicNumber(i+1)+' يحتوي على حقول غير صالحة للعبة المختارة.');
        }
        rows.push(row.data as Question);
      }
      const {accepted,duplicates}=deduplicateIncoming(draft.questions,rows);
      setImportSkipped(duplicates);
      if (accepted.length + draft.questions.length > 5000) throw new Error('الحد الأقصى لبنك الأسئلة هو ٥٠٠٠ سؤال.');
      if (!accepted.length) throw new Error('كل الأسئلة المطروحة موجودة. راجع التطابقات أدناه.');
      setImportPreview(accepted);
      if(duplicates.length)setImportError('استُبعد '+arabicNumber(duplicates.length)+' سؤال مطابق. راجع النسخ الموجودة قبل إضافة البقية.');
    } catch (e) { setImportError(e instanceof SyntaxError ? 'تنسيق JSON غير صحيح. راجع الفواصل وعلامات الاقتباس.' : e instanceof Error ? e.message : 'تعذّرت قراءة الملف.'); }
  }
  function commitImport() {
    const {accepted,duplicates}=deduplicateIncoming(draft.questions,importPreview);
    setDraft(d=>({...d,questions:[...accepted,...d.questions]}));
    setNotice('أُضيف '+arabicNumber(accepted.length)+' سؤالًا للمسودة.'+(duplicates.length?' استُبعد '+arabicNumber(duplicates.length)+' تطابق جديد.':''));
    setImportPreview([]);setImportSkipped([]);setImportText('');setImportOpen(false);
  }
  async function uploadLogo(file: File | undefined, field:'logoUrl'|'footerAvatar'='logoUrl') { if (!file) return; if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setError('ارفع صورة بصيغة PNG أو JPG أو WebP.'); return; } if (file.size > 500 * 1024) { setError('حجم الصورة يجب ألا يتجاوز ٥٠٠ كيلوبايت.'); return; } const reader = new FileReader(); reader.onload = () => { updateSettings(field, String(reader.result)); setError(''); }; reader.readAsDataURL(file); }

  return <div className="admin-shell" dir="rtl">
    <header className="ad-topbar"><div><button className="ad-back" onClick={leave}><ArrowRight size={17} /> العودة للمنصة</button><h1>إدارة <span>{draft.settings.siteName}</span></h1><p>الألعاب والأسئلة وحسابات اللاعبين.</p></div><div className="ad-save-wrap"><span className={`ad-save-state ${dirty ? 'is-dirty' : ''}`}>{dirty ? 'تعديلات غير محفوظة' : 'جميع التعديلات محفوظة'}</span><button className="ad-btn ad-btn-primary" onClick={save} disabled={saving || audioUploading || !dirty || !!overlap || needsReload}>{saving ? <Loader2 className="ad-spin" size={18} /> : <Save size={18} />} {saving ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}</button></div></header>
    {notice && <div className="ad-toast" role="status"><Check size={18} />{notice}</div>}
    {error && <div className="ad-error" role="alert"><AlertCircle size={18} />{error}<button className="ad-icon" onClick={() => setError('')} aria-label="إغلاق التنبيه"><X size={16} /></button></div>}
    {draftBackupError && <p className="ad-inline-error">تعذرت كتابة نسخة احتياطية لهذه التعديلات على الجهاز. أبقِ الصفحة مفتوحة حتى يكتمل الحفظ.</p>}
    {needsReload && <div className="ad-recovery"><strong>تغيّرت نسخة الخادم</strong><p>حدّث الصفحة لمقارنة مسودتك مع النسخة الأحدث قبل الحفظ.</p>
      <button className="ad-btn" disabled={!draftKey || draftBackupError} onClick={() => { allowReload.current=true;window.location.reload(); }}><RefreshCw size={16}/>تحديث ودمج المسودة</button>
    </div>}
    {overlap && <div className="ad-recovery"><strong>تعديلات متعارضة في {arabicNumber(overlap.labels.length)} سجلات</strong><p>{overlap.labels.slice(0,5).join('، ')}. اختر القيم التي تريد اعتمادها عند التعارض. التعديلات الأخرى مدمجة في المسودة.</p>
      <div className="ad-inline-buttons"><button className="ad-btn" onClick={() => setOverlap(null)}>إبقاء تعديلاتي</button><button className="ad-btn" onClick={() => {setDraft(overlap.remoteChoice);setOverlap(null);}}>استخدام قيم الخادم</button></div>
    </div>}
    <div className="ad-layout" inert={saving}><aside className="ad-sidebar"><div className="ad-sidebar-label">لوحة الإدارة</div><nav aria-label="أقسام لوحة الإدارة">{tabs.map(t => <button className={tab === t.id ? 'active' : ''} key={t.id} onClick={() => setTab(t.id)}><t.icon size={19} /><span>{t.label}</span>{t.id === 'ai' && <span className="ad-new">جديد</span>}</button>)}</nav><div className="ad-sidebar-note"><ShieldCheck size={23} /><strong>إدارة خاصة</strong><p>راجع تعديلاتك، ثم احفظها لتظهر في المنصة.</p></div></aside>
      <main className="ad-content">
        <label className="ad-mobile-nav">القسم<select value={tab} onChange={e => setTab(e.target.value as Tab)}>{tabs.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        {tab === 'directory' && <UsersAdmin/>}
        {tab === 'subscriptions' && <SubscriptionsAdmin/>}
        {tab === 'overview' && <>
          {onLaunchGame && data.games.some(g=>g.engine==='quiz'&&g.enabled) && <section className="ad-quiz-launch">
            <div><span className="ad-eyebrow">إدارة اللعب المباشر</span><h3>جهّز جلسة للفرق</h3><p>حدّد الفرق والقواعد، ثم شارك رمز الغرفة مع اللاعبين.</p></div>
            <div>{data.games.filter(g=>g.engine==='quiz'&&g.enabled).map(g=><button key={g.id} className="ad-btn ad-btn-primary" onClick={()=>onLaunchGame(g)}><Gamepad2 size={17}/>{g.id==='quiz'?'إنشاء جلسة تحدّي سمرة':'إنشاء جلسة '+g.title}</button>)}</div>
          </section>}
          <div className="ad-section-title"><div><span className="ad-eyebrow">أهلًا بصانع الوناسة</span><h2>نظرة على منصتك</h2><p>ألعاب جاهزة، وأسئلة تنتظر التحدي.</p></div><span className="ad-status"><span /> المنصة جاهزة للّعب</span></div>
          <div className="ad-stats">{[{ label: 'سؤال في البنك', value: draft.questions.length, icon: BookOpen, detail: `${arabicNumber(activeQuestions)} سؤال مفعّل` }, { label: 'فئة متنوعة', value: draft.categories.length, icon: Layers3, detail: 'لكل شغف مساحة' }, { label: 'لعبة مفعّلة', value: draft.games.filter(g => g.enabled).length, icon: Gamepad2, detail: 'قابلة للتخصيص' }].map(s => <div className="ad-stat" key={s.label}><span className="ad-stat-icon"><s.icon size={22} /></span><div className="ad-stat-value">{arabicNumber(s.value)}</div><strong>{s.label}</strong><small>{s.detail}</small></div>)}</div>
          <div className="ad-overview-grid"><section className="ad-panel"><div className="ad-panel-title"><h3>ابدأ من هنا</h3><WandSparkles size={20} /></div><div className="ad-quick-actions">{[{ title: 'أضف سؤالًا جديدًا', sub: 'سؤال واحد قد يصنع التحدي', icon: Plus, action: () => { setTab('questions'); setQuestion({ id: uid(), game: 'quiz', categoryId: draft.categories[0]?.id || '', difficulty: 'medium', question: '', answer: '', enabled: true }); } }, { title: 'اجعلها على ذوقك', sub: 'الاسم، الشعار، الألوان، والتوقيع', icon: Palette, action: () => setTab('identity') }, { title: 'جدّد محتوى الألعاب', sub: 'إعدادات خاصة لكل لعبة', icon: Settings2, action: () => setTab('games') }].map(a => <button key={a.title} onClick={a.action}><span className="ad-quick-icon"><a.icon size={21} /></span><span><strong>{a.title}</strong><small>{a.sub}</small></span><ChevronLeft size={19} /></button>)}</div></section><section className="ad-panel"><div className="ad-panel-title"><h3>توزيع الأسئلة</h3><BookOpen size={20} /></div>{(['easy', 'medium', 'hard'] as Difficulty[]).map((level, i) => { const n = draft.questions.filter(q => q.difficulty === level).length; return <div className="ad-level-row" key={level}><div><strong>{difficultyLabels[level]}</strong><span>{arabicNumber(n)} سؤال</span></div><div className="ad-track"><span style={{ width: `${draft.questions.length ? n / draft.questions.length * 100 : 0}%`, background: ['#69bda9', '#b395e4', '#eca66d'][i] }} /></div></div>; })}<p className="ad-help">وازن المستويات لتحافظ على الحماس وتمنح الجميع فرصة للمشاركة.</p></section></div>
          <section className="ad-panel"><div className="ad-panel-title"><h3>ألعاب المنصة</h3><button className="ad-text-btn" onClick={() => setTab('games')}>إدارة الألعاب <ChevronLeft size={16} /></button></div><div className="ad-game-summary">{[...draft.games].sort((a, b) => a.order - b.order).map(g => <button key={g.id} onClick={() => { setEditingGame(clone(g)); setTab('games'); }}><span style={{ background: g.color }} className="ad-game-dot"><Gamepad2 size={24} /></span><span><strong>{g.title}</strong><small>{g.enabled ? 'متاحة للّعب' : 'مخفية حاليًا'}</small></span><ChevronLeft size={18} /></button>)}</div></section>
        </>}
        {tab === 'questions' && <>
          <div className="ad-section-title"><div><h2>بنك الأسئلة</h2><p>سؤال مضبوط، وتحدٍ يستاهل. أضف، راجع، ونوّع.</p></div><button className="ad-btn ad-btn-primary" onClick={() => { setError(''); setQuestion({ id: uid(), game: 'quiz', categoryId: draft.categories[0]?.id || '', difficulty: 'medium', question: '', answer: '', enabled: true }); }}><Plus size={18} /> إضافة سؤال</button></div>
          <AdminImportReview summary={importSummary} letterReview={letterReview} questions={draft.questions}
            edit={(row,existing)=>{const [page,number,letter,prompt,answer]=row;setReviewedId('');setError('');setQuestion(existing?clone(existing):{
              id:'file-letters-p'+page+'-q'+number,game:'letters',categoryId:draft.categories.some(c=>c.id==='general')?'general':draft.categories[0]?.id??'',
              letter,difficulty:'medium',question:prompt,answer,enabled:false,source:'حروف وألوف(1).pdf · ص '+page+' · سؤال '+number,
            });}}
            seeDisabled={()=>{setSourceFilter('xlsx');setStatusFilter('disabled');setGameFilter('quiz');setCategoryFilter('all');setLevelFilter('all');setSearch('');}}
          />
          <div className="ad-filterbar"><label className="ad-search"><Search size={18} /><input aria-label="ابحث في الأسئلة والإجابات" placeholder="ابحث في الأسئلة والإجابات…" value={search} onChange={e => setSearch(e.target.value)} /></label><select aria-label="تصفية حسب الملف" value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)}><option value="all">كل المصادر</option><option value="pdf">ملف حروف وألوف</option><option value="xlsx">ملف تحدّي سمرة</option><option value="other">مصادر أخرى</option></select><select aria-label="تصفية حسب اللعبة" value={gameFilter} onChange={e => setGameFilter(e.target.value)}><option value="all">كل الألعاب</option><option value="letters">حروف وألوف</option><option value="quiz">تحدّي سمرة</option><option value="live">لمحة</option></select><select aria-label="تصفية حسب الفئة" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}><option value="all">كل الفئات</option>{draft.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><select aria-label="تصفية حسب المستوى" value={levelFilter} onChange={e => setLevelFilter(e.target.value)}><option value="all">كل المستويات</option>{Object.entries(difficultyLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><select aria-label="تصفية حسب الحالة" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">كل الحالات</option><option value="enabled">مفعّل</option><option value="disabled">معطّل</option></select></div>
          <div className="ad-table-toolbar"><span>{arabicNumber(filtered.length)} سؤال</span><div><button className="ad-text-btn" aria-expanded={showDuplicates} onClick={()=>setShowDuplicates(open=>!open)}><Search size={16}/> فحص التكرار{duplicateGroups.length>0 && <strong>{arabicNumber(duplicateGroups.length)}</strong>}</button><button className="ad-text-btn" onClick={exportBank}><Download size={16} /> تصدير البنك</button><button className="ad-text-btn" onClick={()=>{setError('');setCsvImportOpen(true);}}><Upload size={16}/> قالب ورفع CSV</button><button className="ad-text-btn" onClick={() => { setReviewBrief(null);setImportOpen(true); setImportText(''); setImportPreview([]); setImportSkipped([]); setImportError(''); }}><Upload size={16} /> استيراد JSON</button></div></div>
          {showDuplicates && <DuplicateReport groups={duplicateGroups} questions={draft.questions} categoryName={categoryName} edit={q=>{setError('');setQuestion(clone(q));}} remove={q=>setConfirm({
            message:'حذف هذه النسخة وحدها من المسودة؟ «'+q.question+'» — الإجابة «'+q.answer+'»',
            run:()=>setDraft(d=>({...d,questions:d.questions.filter(x=>x.id!==q.id)})),
          })}/>}
          <div className="ad-table-container"><table className="ad-table"><thead><tr><th>السؤال والإجابة</th><th>اللعبة / الفئة</th><th>المستوى</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>{pageRows.map(q => <tr key={q.id}><td><strong>{q.question}</strong><span className="ad-answer">{q.answer}{q.letter && <small> • حرف {q.letter}</small>}</span></td><td><span>{gameNames[q.game]}</span><small>{categoryName(q.categoryId)}</small></td><td><span className={`ad-level ad-level-${q.difficulty}`}>{difficultyLabels[q.difficulty]}</span></td><td><Toggle label={q.enabled ? 'مفعّل' : 'معطّل'} checked={q.enabled} onChange={enabled => {if(enabled && (letterReview.some(r=>q.id==='file-letters-p'+r[0]+'-q'+r[1]) || (q.id.startsWith('sj-xlsx-')&&q.source?.includes('مراجعة')))){setReviewedId('');setError('راجع بيانات السؤال ثم فعّله من المحرر.');setQuestion(clone(q));return;}setDraft(d => ({ ...d, questions: d.questions.map(x => x.id === q.id ? { ...x, enabled } : x) }));}} /></td><td><div className="ad-row-actions"><button className="ad-icon" aria-label={`تعديل السؤال: ${q.question}`} onClick={() => { setError(''); setQuestion(clone(q)); }}><Pencil size={16} /></button><button className="ad-icon ad-danger" aria-label={`حذف السؤال: ${q.question}`} onClick={() => setConfirm({ message: `حذف السؤال «${q.question}» من بنك الأسئلة؟`, run: () => setDraft(d => ({ ...d, questions: d.questions.filter(x => x.id !== q.id) })) })}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table>{!filtered.length && <div className="ad-empty"><Search size={30} /><h3>لم نجد أسئلة مطابقة</h3><p>جرّب تغيير البحث أو الفلاتر.</p></div>}</div>
          <div className="ad-pagination"><span>الصفحة {arabicNumber(safePage)} من {arabicNumber(maxPages)}</span><div><button className="ad-icon" disabled={safePage === 1} onClick={() => setPage(safePage - 1)} aria-label="الصفحة السابقة"><ChevronRight size={18} /></button><button className="ad-icon" disabled={safePage === maxPages} onClick={() => setPage(safePage + 1)} aria-label="الصفحة التالية"><ChevronLeft size={18} /></button></div></div>
        </>}
        {tab === 'categories' && <><div className="ad-section-title"><div><h2>فئات تجمع كل الاهتمامات</h2><p>قسّم المعرفة بطريقتك، واجعل الاختيار أسهل.</p></div><button className="ad-btn ad-btn-primary" onClick={() => setCategory({ id: `cat-${uid()}`, name: '', icon: 'Sparkles', color: '#a994d6', enabled: true })}><Plus size={18} /> إضافة فئة</button></div><div className="ad-category-grid">{draft.categories.map(c => <section className="ad-category" key={c.id}><div className="ad-category-top"><span className="ad-category-icon" style={{ backgroundColor: `${c.color}22`, color: c.color }}>{/^[\p{L}\d_]+$/u.test(c.icon) ? <Layers3 size={24} /> : c.icon}</span><div className="ad-row-actions"><button className="ad-icon" aria-label={`تعديل ${c.name}`} onClick={() => { setError(''); setCategory(clone(c)); }}><Pencil size={16} /></button><button className="ad-icon ad-danger" aria-label={`حذف ${c.name}`} onClick={() => { const used = draft.questions.some(q => q.categoryId === c.id); if (draft.categories.length <= 1) { setError('يجب أن تبقى فئة واحدة على الأقل في المنصة.'); return; } if (used) { setError('لا يمكن حذف فئة مرتبطة بأسئلة. انقل أسئلتها أولًا، أو عطّل الفئة لإخفائها.'); return; } setConfirm({ message: `حذف فئة «${c.name}»؟`, run: () => setDraft(d => ({ ...d, categories: d.categories.filter(x => x.id !== c.id) })) }); }}><Trash2 size={16} /></button></div></div><h3>{c.name}</h3><p>{arabicNumber(draft.questions.filter(q => q.categoryId === c.id).length)} سؤال في هذه الفئة</p><div className="ad-category-bottom"><Toggle checked={c.enabled} label={c.enabled ? 'ظاهرة في اللعبة' : 'مخفية'} onChange={enabled => setDraft(d => ({ ...d, categories: d.categories.map(x => x.id === c.id ? { ...x, enabled } : x) }))} /></div></section>)}</div></>}
        {tab === 'games' && <><div className="ad-section-title"><div><h2>ألعابك، بطريقتك</h2><p>عدّل التفاصيل والإعدادات، ورتّب ما يظهر للاعبين.</p></div><button className="ad-btn" onClick={() => { const base = draft.games.find(g => g.engine === 'quiz') || draft.games[0]; if (base) setEditingGame({ ...clone(base), id: `game-${uid()}`, title: 'تحدٍ جديد', description: 'نسخة جديدة بإعداداتك الخاصة', order: draft.games.length + 1, enabled: false }); }}><Plus size={18} /> إضافة نسخة لعبة</button></div><div className="ad-info"><Boxes size={20} /><p>يمكنك إنشاء نسخ إضافية من محركات الألعاب التسعة بإعدادات مختلفة. إضافة طريقة لعب جديدة بالكامل تحتاج تطوير محرك جديد.</p></div><div className="ad-games-list">{[...draft.games].sort((a, b) => a.order - b.order).map(g => <section className="ad-game-card" key={g.id}><div className="ad-game-art" style={{ background: g.color }}>{g.coverImage?<img src={g.coverImage} alt={g.coverAlt||g.title} loading="lazy" referrerPolicy="no-referrer"/>:<><Gamepad2 size={44} /><span>{gameNames[g.engine]}</span></>}</div><div className="ad-game-body"><span className="ad-mini-label">ترتيب الظهور {arabicNumber(g.order)}</span><h3>{g.title}</h3><p>{g.description}</p><div className="ad-game-meta"><span>{g.players}</span><span>{g.duration}</span></div></div><div className="ad-game-actions"><Toggle checked={g.enabled} label={g.enabled ? 'متاحة' : 'مخفية'} onChange={enabled => setDraft(d => ({ ...d, games: d.games.map(x => x.id === g.id ? { ...x, enabled } : x) }))} /><button className="ad-btn" onClick={() => setEditingGame(clone(g))}><Settings2 size={17} /> الإعدادات</button></div></section>)}</div></>}
        {tab === 'content' && <SiteContentEditor settings={draft.settings} change={updateSettings}/>}
        {tab === 'audio' && <AudioAdmin settings={draft.settings} change={updateSettings} onBusyChange={setAudioUploading}/>}
        {tab === 'identity' && <><div className="ad-section-title"><div><h2>هوية تشبه جمعتكم</h2><p>من أول نظرة، حتى التوقيع الأخير.</p></div><Palette size={27} /></div><div className="ad-identity-grid"><section className="ad-panel"><h3>الاسم والكلمات</h3><div className="ad-fields"><label>اسم المنصة<input maxLength={40} value={draft.settings.siteName} onChange={e => updateSettings('siteName', e.target.value)} /></label><label>الوصف المختصر<input maxLength={100} value={draft.settings.tagline} onChange={e => updateSettings('tagline', e.target.value)} /></label><label>عنوان الصفحة الرئيسية<input maxLength={100} value={draft.settings.heroTitle} onChange={e => updateSettings('heroTitle', e.target.value)} /></label><label>النص الترحيبي<textarea maxLength={400} value={draft.settings.heroSubtitle} onChange={e => updateSettings('heroSubtitle', e.target.value)} rows={3} /></label><label>توقيع أسفل المنصة<input maxLength={150} value={draft.settings.footerText} onChange={e => updateSettings('footerText', e.target.value)} /><small>يظهر القلب بجانب التوقيع تلقائيًا.</small></label>
          <label>واتساب التطوير والأفكار<input type="tel" dir="ltr" maxLength={36} value={draft.settings.footerWhatsApp??creatorFooter.footerWhatsApp} onChange={e=>updateSettings('footerWhatsApp',e.target.value)}/><small>أدخل الرقم مع مفتاح الدولة. اتركه فارغًا لإخفاء الزر.</small></label>
          <label>رابط ملف لينكدإن<input type="url" dir="ltr" maxLength={360} value={draft.settings.footerLinkedIn??creatorFooter.footerLinkedIn} onChange={e=>updateSettings('footerLinkedIn',e.target.value)}/><small>اترك الحقل فارغًا لإخفاء الرابط.</small></label>
          <label>الصورة الصغيرة بجانب التوقيع<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{void uploadLogo(e.target.files?.[0],'footerAvatar');e.target.value='';}}/></label>
          <div className="ad-footer-photo">{(draft.settings.footerAvatar??creatorFooter.footerAvatar)&&<img width={28} height={28} src={draft.settings.footerAvatar??creatorFooter.footerAvatar} alt="معاينة صورة التوقيع"/>}<button className="ad-btn" type="button" onClick={()=>updateSettings('footerAvatar',draft.settings.footerAvatar===''?creatorFooter.footerAvatar:'')}>{draft.settings.footerAvatar===''?'استعادة صورة التوقيع':'إخفاء صورة التوقيع'}</button></div></div></section><div><section className="ad-panel"><h3>الشعار والألوان</h3><div className="ad-logo-preview">{draft.settings.logoUrl ? <img src={draft.settings.logoUrl} alt="معاينة الشعار" /> : <span style={{ background: draft.settings.primaryColor }}>{draft.settings.logoText}</span>}<div><strong>{draft.settings.siteName}</strong><small>{draft.settings.tagline}</small></div></div><input hidden ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={e => uploadLogo(e.target.files?.[0])} /><div className="ad-inline-buttons"><button className="ad-btn" onClick={() => logoInput.current?.click()}><Upload size={16} /> رفع شعار</button>{draft.settings.logoUrl && <button className="ad-text-btn ad-danger" onClick={() => updateSettings('logoUrl', '')}>إزالة الشعار</button>}</div><p className="ad-help">PNG أو JPG أو WebP، بحد أقصى ٥٠٠ كيلوبايت.</p><div className="ad-fields"><label>نص الشعار البديل<input maxLength={6} value={draft.settings.logoText} onChange={e => updateSettings('logoText', e.target.value)} /></label><label>لون الهوية<div className="ad-color-field"><input type="color" value={draft.settings.primaryColor} onChange={e => updateSettings('primaryColor', e.target.value)} /><span dir="ltr">{draft.settings.primaryColor}</span></div></label></div></section><section className="ad-panel"><h3>التفضيلات الافتراضية</h3><div className="ad-preference"><div><strong>الوضع الداكن</strong><p>للزائر الذي لم يختر مظهره بعد.</p></div><Toggle label="وضع داكن" checked={draft.settings.defaultDark} onChange={v => updateSettings('defaultDark', v)} /></div><div className="ad-preference"><div><strong>الأصوات</strong><p>السماح بمؤثرات الألعاب الصوتية.</p></div><Toggle label="تشغيل الصوت" checked={draft.settings.soundEnabled} onChange={v => updateSettings('soundEnabled', v)} /></div><div className="ad-font-note"><span>ث</span><div><strong>خط ثمانية</strong><small>الخط المعتمد في جميع واجهات المنصة</small></div><Check size={18} /></div></section></div></div><div className="ad-identity-grid ad-portal-grid"><HomeContentEditor settings={draft.settings} change={updateSettings}/></div></>}
        {tab === 'ai' && <QuestionAssistant data={draft} pending={dirty} saveError={error} onCommit={async incoming=>{
          const {accepted}=deduplicateIncoming(draft.questions,incoming);
          if(!accepted.length){setError('الأسئلة المحددة موجودة بالفعل.');return false;}
          if(draft.questions.length+accepted.length>5000){setError('الحد الأقصى لبنك الأسئلة ٥٠٠٠ سؤال.');return false;}
          return saveSnapshot({...draft,questions:[...accepted,...draft.questions]});
        }}/>}
      </main>
    </div>
    {question && <Modal title={draft.questions.some(q => q.id === question.id) ? 'تعديل السؤال' : 'إضافة سؤال جديد'} onClose={() => { if(!saving){setQuestion(null); setError('');} }}><form onSubmit={saveQuestion} className="ad-fields" inert={saving} aria-busy={saving}>{flaggedRow && <div className="ad-review-warning"><strong>مراجعة سؤال الملف</strong><p>{flaggedRow[5]}</p><small>الإجابة الأصلية «{flaggedRow[4]}»</small>
      <label><input type="checkbox" checked={reviewedId===question.id} onChange={e=>setReviewedId(e.target.checked?question.id:'')}/> راجعت السؤال والإجابة وأعتمد تفعيله</label>
    </div>}<div className="ad-fields-two"><label>اللعبة<select value={question.game} onChange={e => setQuestion(q => q && ({ ...q, game: e.target.value as Question['game'], letter: e.target.value === 'letters' ? 'أ' : undefined, options: e.target.value === 'live' ? [q.answer || '', '', '', ''] : undefined, format:undefined, points:e.target.value==='quiz'?q.points:undefined }))}><option value="quiz">تحدّي سمرة</option><option value="letters">حروف وألوف</option><option value="live">لمحة</option></select></label><label>المستوى<select value={question.difficulty} onChange={e => setQuestion(q => q && ({ ...q, difficulty: e.target.value as Difficulty }))}>{Object.entries(difficultyLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label></div><label>الفئة<select required value={question.categoryId} onChange={e => setQuestion(q => q && ({ ...q, categoryId: e.target.value }))}><option value="" disabled>اختر الفئة</option>{draft.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>{question.game === 'letters' && <label>حرف الإجابة<select value={question.letter?.replace(/[إآا]/g, 'أ')} onChange={e => setQuestion(q => q && ({ ...q, letter: e.target.value }))}>{['أ', ...letters.filter(l => l !== 'ا')].map(l => <option key={l}>{l}</option>)}</select></label>}<label>نص السؤال<textarea rows={3} maxLength={1000} required value={question.question} onChange={e => setQuestion(q => q && ({ ...q, question: e.target.value }))} /></label>{question.game==='quiz' && <label>نوع السؤال<select value={question.format==='charade'?'charade':question.options?'choices':'open'} onChange={e=>{const kind=e.target.value;setQuestion(q=>q&&({...q,format:kind==='charade'?'charade':undefined,options:kind==='choices'?(q.options??[q.answer||'','','','']):undefined}));}}>
      <option value="open">إجابة مفتوحة</option><option value="choices">اختيار من متعدد</option><option value="charade">تمثيل كلمة</option></select></label>}
    {question.game==='quiz' && <div className="ad-fields"><label>قيمة السؤال الأصلية <small>(اختياري)</small><input type="number" min={1} max={10000} value={question.points??''} onChange={e=>setQuestion(q=>q&&({...q,points:e.target.value?Number(e.target.value):undefined}))}/></label>
      <label>شرح الإجابة <small>(اختياري)</small><textarea rows={2} maxLength={2000} value={question.explanation??''} onChange={e=>setQuestion(q=>q&&({...q,explanation:e.target.value||undefined}))}/></label></div>}
    {(question.game === 'live' || (question.game==='quiz' && question.options)) ? <>
      <div className="ad-form-divider">اختيارات الإجابة</div>
      <div className="ad-fields-two">{[0,1,2,3].map(index => <label key={index}>الخيار {arabicNumber(index+1)}
        <input maxLength={500} required value={question.options?.[index] ?? ''} onChange={e => {
          const text=e.target.value;
          setQuestion(q => {
            if (!q) return q;
            const options=[...(q.options ?? ['','','',''])];
            const matched=Boolean(options[index]) && q.answer===options[index];
            options[index]=text;
            return {...q,options,answer:matched?text:q.answer};
          });
        }}/></label>)}</div>
      <label>الإجابة الصحيحة<select required value={question.answer} onChange={e => setQuestion(q => q && ({...q,answer:e.target.value}))}>
        <option value="">اختر الإجابة الصحيحة</option>
        {question.options?.map((option,index) => option.trim() && <option value={option} key={index}>{arabicNumber(index+1)} · {option}</option>)}
      </select></label>
    </> : <label>الإجابة<input maxLength={500} required value={question.answer} onChange={e => setQuestion(q => q && ({ ...q, answer:e.target.value }))} /></label>}<label>المصدر أو ملاحظة التحقق <small>(اختياري)</small><input maxLength={500} value={question.source || ''} onChange={e => setQuestion(q => q && ({ ...q, source: e.target.value }))} /></label><Toggle label="السؤال مفعّل في اللعب" checked={question.enabled} onChange={enabled => setQuestion(q => q && ({ ...q, enabled }))} />{error && <p className="ad-inline-error" role="alert">{error}</p>}<div className="ad-modal-actions"><button className="ad-btn ad-btn-primary" type="submit"><Check size={17} /> اعتماد للمسودة</button><button className="ad-btn" type="button" disabled={saving||!!overlap||needsReload} onClick={e=>{if(e.currentTarget.form?.reportValidity())void saveQuestion(e,true);}}>{saving?<Loader2 size={16} className="ad-spin"/>:<Save size={16}/>}حفظ ومراجعة التالي</button><button className="ad-btn" type="button" onClick={() => { setQuestion(null); setError(''); }}>إلغاء</button></div></form></Modal>}
    {category && <Modal title="إعدادات الفئة" onClose={() => { setCategory(null); setError(''); }}><form className="ad-fields" onSubmit={saveCategory}><label>اسم الفئة<input required maxLength={60} value={category.name} onChange={e => setCategory(c => c && ({ ...c, name: e.target.value }))} /></label><div className="ad-fields-two"><label>الرمز<input maxLength={30} placeholder="مثال: 🌍" value={category.icon} onChange={e => setCategory(c => c && ({ ...c, icon: e.target.value }))} /><small>رمز تعبيري أو اسم أيقونة</small></label><label>اللون<input type="color" value={category.color} onChange={e => setCategory(c => c && ({ ...c, color: e.target.value }))} /></label></div><Toggle label="إظهار الفئة في قائمة الاختيار" checked={category.enabled} onChange={enabled => setCategory(c => c && ({ ...c, enabled }))} />{error && <p className="ad-inline-error">{error}</p>}<div className="ad-modal-actions"><button className="ad-btn ad-btn-primary" type="submit">اعتماد الفئة</button><button className="ad-btn" type="button" onClick={() => setCategory(null)}>إلغاء</button></div></form></Modal>}
    {editingGame && <Modal title={`إعدادات ${editingGame.title}`} onClose={() => setEditingGame(null)} wide><form className="ad-fields" onSubmit={e => { e.preventDefault(); const game = editingGame; setDraft(d => ({ ...d, games: d.games.some(g => g.id === game.id) ? d.games.map(g => g.id === game.id ? game : g) : [...d.games, game] })); setEditingGame(null); }}><div className="ad-fields-two"><label>اسم اللعبة<input required maxLength={60} value={editingGame.title} onChange={e => setEditingGame(g => g && ({ ...g, title: e.target.value }))} /></label><label>محرك اللعبة<select value={editingGame.engine} onChange={e => setEditingGame(g => g && ({ ...g, engine: e.target.value as GameConfig['engine'], settings: {} }))}>{Object.entries(gameNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label></div><label>الوصف<textarea rows={2} maxLength={300} required value={editingGame.description} onChange={e => setEditingGame(g => g && ({ ...g, description: e.target.value }))} /></label><div className="ad-fields-two"><label>شارة البطاقة<input maxLength={40} value={editingGame.badge} onChange={e => setEditingGame(g => g && ({ ...g, badge: e.target.value }))} /></label><label>ترتيب الظهور<input type="number" min={0} max={99} required value={editingGame.order} onChange={e => setEditingGame(g => g && ({ ...g, order: Number(e.target.value) }))} /></label><label>وصف عدد اللاعبين<input maxLength={50} value={editingGame.players} onChange={e => setEditingGame(g => g && ({ ...g, players: e.target.value }))} /></label><label>وصف مدة اللعب<input maxLength={50} value={editingGame.duration} onChange={e => setEditingGame(g => g && ({ ...g, duration: e.target.value }))} /></label><label>لون بطاقة اللعبة<input type="color" value={editingGame.color} onChange={e => setEditingGame(g => g && ({ ...g, color: e.target.value }))} /></label></div><AdminImageField label="غلاف اللعبة في الرئيسية" value={editingGame.coverImage??''} alt={editingGame.coverAlt??editingGame.title} onChange={v=>setEditingGame(g=>g&&({...g,coverImage:v}))} onAltChange={v=>setEditingGame(g=>g&&({...g,coverAlt:v}))} help="أضف صورة مخصّصة لبطاقة اللعبة. إزالة الصورة يعيد الرسم الأصلي."/><GameRulesEditor game={editingGame} hiveCategories={hiveCategories} update={(key,value) => setEditingGame(g => g && ({...g,settings:{...g.settings,[key]:value}}))} /><GameGuideEditor game={editingGame} update={(key,value) => setEditingGame(g => g && ({...g,settings:{...g.settings,[key]:value}}))} /><Toggle label="إتاحة اللعبة في المنصة" checked={editingGame.enabled} onChange={enabled => setEditingGame(g => g && ({ ...g, enabled }))} /><div className="ad-modal-actions"><button className="ad-btn ad-btn-primary" type="submit">اعتماد الإعدادات</button><button className="ad-btn" type="button" onClick={() => setEditingGame(null)}>إلغاء</button></div></form></Modal>}
    {dirty && !question && !category && !editingGame && !importOpen && !csvImportOpen && !confirm && <div className="ad-mobile-savebar">
      <span><i/> تعديلات غير محفوظة</span><button className="ad-btn ad-btn-primary" onClick={save} disabled={saving||audioUploading||!!overlap||needsReload}>
        {saving ? <Loader2 className="ad-spin" size={16}/> : <Save size={16}/>} {saving ? 'جارٍ الحفظ…' : 'حفظ الآن'}
      </button>
    </div>}
    {confirm && <Modal title="تأكيد الإجراء" onClose={() => setConfirm(null)}><p className="ad-confirm-text">{confirm.message}</p><div className="ad-modal-actions"><button className="ad-btn ad-btn-danger" onClick={() => { confirm.run(); setConfirm(null); }}>نعم، متابعة</button><button className="ad-btn" onClick={() => setConfirm(null)}>إلغاء</button></div></Modal>}
    {csvImportOpen&&<Modal title="قوالب الأسئلة والاستيراد" onClose={()=>{if(!saving)setCsvImportOpen(false);}} wide><QuestionImportWizard categories={draft.categories} questions={draft.questions} hasPendingChanges={dirty} saveError={error} onCommit={async incoming=>{
      const {accepted}=deduplicateIncoming(draft.questions,incoming);
      if(!accepted.length){setError('الأسئلة موجودة بالفعل؛ لم تُضف نسخ جديدة.');return false;}
      if(draft.questions.length+accepted.length>5000){setError('الحد الأقصى لبنك الأسئلة ٥٠٠٠ سؤال.');return false;}
      const next={...draft,questions:[...accepted,...draft.questions]};
      if(!await saveSnapshot(next))return false;
      setCsvImportOpen(false);setNotice('حُفظ '+arabicNumber(accepted.length)+' سؤالًا في بنك المنصة.');return true;
    }}/></Modal>}
    {importOpen && <Modal title="مراجعة واستيراد الأسئلة" onClose={() => setImportOpen(false)} wide><div className="ad-fields">{reviewBrief&&<div className="ad-info"><Sparkles size={17}/><strong>{gameNames[reviewBrief.game]} · {categoryName(reviewBrief.categoryId)} · {difficultyLabels[reviewBrief.difficulty]}</strong></div>}<div className="ad-info"><CircleHelp size={20} /><p>يدعم مصفوفة أسئلة أو ملف تصدير البنك. اختر فئات موجودة، وأضف أربعة خيارات لأسئلة لمحة ولأسئلة تحدّي سمرة متعددة الاختيارات. تُستبعد الأسئلة المكررة تلقائيًا.</p></div><details className="ad-import-schema"><summary>عرض معرّفات الفئات وصيغة الاستيراد</summary><pre dir="ltr">{JSON.stringify({ game: 'quiz', categoryId: draft.categories[0]?.id, difficulty: 'easy', question: 'نص السؤال', answer: 'الإجابة', enabled: true }, null, 2)}</pre><div className="ad-category-ids">{draft.categories.map(c => <span key={c.id}>{c.name}: <code>{c.id}</code></span>)}</div></details><label>الأسئلة بصيغة JSON<textarea className="ad-json" dir="ltr" rows={7} value={importText} onChange={e => { setImportText(e.target.value); setImportPreview([]); setImportSkipped([]);setImportError(''); if(reviewBrief&&(e.nativeEvent as InputEvent).inputType==='insertFromPaste')validateImport(e.target.value); }} placeholder='[{"game":"quiz", ...}]' /></label><input ref={fileInput} hidden type="file" accept=".json,application/json" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 1024 * 1024) { setImportError('حجم الملف يجب ألا يتجاوز ١ ميجابايت.'); return; } const text = await f.text(); setImportText(text); setImportPreview([]); validateImport(text); e.target.value = ''; }} /><div className="ad-inline-buttons"><button className="ad-btn" onClick={() => fileInput.current?.click()}><Upload size={17} /> رفع ملف</button><button className="ad-btn ad-btn-primary" onClick={() => validateImport(importText)} disabled={!importText.trim()}><Eye size={17} /> فحص ومعاينة</button></div>{importError && <p className="ad-inline-error" role="alert">{importError}</p>}{importSkipped.length>0&&<details className="ad-duplicates"><summary>عرض التطابقات المستبعدة ({arabicNumber(importSkipped.length)})</summary><div className="ad-skipped-list">{importSkipped.map(({incoming,existing},i)=><div key={i}>
      <b>{incoming.question}</b><p>الإجابة المستوردة «{incoming.answer}» · الإجابة المحفوظة «{existing.answer}»</p><small>{gameNames[existing.game]} · {categoryName(existing.categoryId)}</small></div>)}</div></details>}{importPreview.length > 0 && <><div className="ad-import-summary"><Check size={20} /><strong>{arabicNumber(importPreview.length)} سؤال جاهز للمراجعة</strong><span>يمكن حذف أي سؤال قبل الاعتماد</span></div><div className="ad-import-list">{importPreview.map(q => <div key={q.id}><div><strong>{q.question}</strong><p>{q.answer}</p>{q.options && <div className="ad-choice-preview">{q.options.map(option => <span key={option} className={option===q.answer?"correct":""}>{option}</span>)}</div>}<small>{categoryName(q.categoryId)} • {difficultyLabels[q.difficulty]}{q.source && ` • ${q.source}`}</small></div><button className="ad-icon ad-danger" aria-label="استبعاد السؤال" onClick={() => setImportPreview(rows => rows.filter(x => x.id !== q.id))}><Trash2 size={17} /></button></div>)}</div><button className="ad-btn ad-btn-primary" onClick={commitImport}><Check size={18} /> اعتماد وإضافة {arabicNumber(importPreview.length)} سؤال</button></>}</div></Modal>}
  </div>;
}
