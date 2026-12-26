import {ArrowLeftRight, CheckCircle2, Eye, LockKeyhole, MoonStar, ShieldCheck, Skull, Sparkles, UsersRound} from 'lucide-react';
import {arabicNumber} from '@/lib/types';
import {jarimahRoleGuide, type JarimahNames, type JarimahRole} from '@/lib/jarimah-roles';
import {jarimahTurnPresentation} from '@/lib/jarimah-presentation';
import type {viewJarimah} from '@/lib/jarimah-room';
import {JarimahPortrait} from './JarimahPortrait';
import './jarimah-moments.css';

type View=ReturnType<typeof viewJarimah>;
type Self=NonNullable<View['self']>;

export function JarimahTurnStage({step,names,personal=false}:{step:View['step'];names:JarimahNames;personal?:boolean}){
  const role=step&&step!=='copiedAction'?step:null;
  const guidance=role?jarimahRoleGuide(role,names):null;
  const presentation=jarimahTurnPresentation(step,names);
  return <div className={'jr-turn-scene'+(personal?' personal':'')} key={step} aria-live="polite">
    <div className="jr-turn-orbit" aria-hidden="true"><i/><i/><MoonStar size={23}/></div>
    {role?<JarimahPortrait role={role} variant="private"/>:<Sparkles className="jr-turn-symbol" size={48}/>}
    <span className="jr-eyebrow">{personal?'لحظتك في الليلة':'نداء من هدوء القرية'}</span>
    <h3>{presentation.title}</h3>
    <p className="jr-turn-story">{presentation.story}</p>
    <p className="jr-turn-instruction">{guidance?.action??(step==='copiedAction'?'نفّذ حركة الدور الذي نسخته من شاشتك الخاصة.':'تظهر تعليماتك عندما يحين دورك.')}</p>
    <small><LockKeyhole size={13}/>نفّذ من جوالك بسرّية. بقية القرية تُغمض أعينها.</small>
  </div>;
}

export function JarimahFindings({self,names}:{self:Self;names:JarimahNames}){
  const observation=self.latestObservation;
  if(!observation)return self.notes.length>0?<div className="jr-observations"><b><Eye size={16}/>ملاحظاتك من الليل</b>{self.notes.map((note,i)=><p key={i}>{note}</p>)}</div>:null;
  const exchanged=['rob','swap','copy','center'].includes(observation.kind);
  const blindSwap=observation.kind==='rob';
  const receivedRole=blindSwap?undefined:observation.receivedRole;
  const received=receivedRole?jarimahRoleGuide(receivedRole,names):null;
  const previousRole=self.copied??self.initial;
  const previous=self.observations.filter(item=>item.id!==observation.id);
  return <section className="jr-discovery" key={observation.id} aria-label="نتيجة حركتك الخاصة" aria-live="polite">
    <header><span className="jr-discovery-seal">{exchanged?<ArrowLeftRight size={20}/>:<Eye size={20}/>}</span><div><small>معلومة خاصة بك</small><h3>{blindSwap?'تم التبديل، ودورك سرّ':observation.title}</h3></div><CheckCircle2 size={19}/></header>
    <p className="jr-discovery-message">{blindSwap?`بدّلت بطاقتك مع ${observation.targetName||'لاعب آخر'}. دورك الجديد مخفي؛ حاول معرفته أثناء النقاش.`:observation.message}</p>
    {receivedRole&&<div className="jr-role-change-strip"><span>{observation.kind==='insomniac'?'آخر بطاقة رأيتها الليلة':observation.kind==='copy'?'اكتمل النسخ':'اكتمل التبديل'}</span><b>{names[receivedRole]}</b><Sparkles size={17}/></div>}
    {observation.kind==='copy'&&previousRole&&<div className="jr-before-role"><JarimahPortrait role="doppelganger" variant="thumb"/><span>بطاقتك قبل الحركة</span><ArrowLeftRight size={19}/><strong>والآن…</strong></div>}
    {!blindSwap&&observation.cards.length>0&&<div className="jr-discovery-cards">{observation.cards.map((card,i)=><article className="jr-discovery-card" key={i}>
      <span>{card.label}</span><JarimahPortrait role={card.role} variant="private"/><strong>{names[card.role]}</strong>
    </article>)}</div>}
    {blindSwap&&<div className="jr-unknown-card"><LockKeyhole size={30}/><h3>بطاقتك الجديدة مخفية</h3><p>انتهت حركتك. اسمع كلام اللاعبين واستنتج دورك وقت النقاش.</p></div>}
    {received&&<div className="jr-received-summary"><span><UsersRound size={14}/>{received.side}</span><p className="jr-received-goal"><ShieldCheck size={17}/>{received.goal}</p></div>}
    {previous.length>0&&<details className="jr-evidence-history"><summary>معلوماتك السابقة · {arabicNumber(previous.length)}</summary>{previous.map(item=><p key={item.id}><b>{item.kind==='rob'?'تم التبديل، ودورك سرّ':item.title}</b><span>{item.kind==='rob'?'بدّلت بطاقتك دون كشفها. استنتج دورك الجديد أثناء النقاش.':item.message}</span></p>)}</details>}
  </section>;
}

export function JarimahEliminated({players,names}:{players:View['players'];names:JarimahNames}){
  const dead=players.filter(p=>p.dead);
  return <section className={'jr-elimination-scene'+(!dead.length?' survived':'')} aria-label="نتيجة الاستبعاد">
    <span className="jr-elimination-mark">{dead.length?<Skull size={31}/>:<ShieldCheck size={31}/>}</span>
    <div><span className="jr-eyebrow">حكم القرية</span><h2>{dead.length?'خرج من هذه الليلة':'نجا الجميع هذه الليلة'}</h2><p>{dead.length?'هؤلاء اللاعبون استُبعدوا بعد التصويت والاختيارات الأخيرة.':'انتهى التصويت دون استبعاد أحد.'}</p></div>
    {dead.length>0&&<div className="jr-eliminated-people">{dead.map(p=><article key={p.id}>{p.final?<JarimahPortrait role={p.final} variant="thumb"/>:<UsersRound size={26}/>}<div><strong>{p.name}</strong>{p.final&&<span>{names[p.final]}</span>}</div><Skull size={17}/></article>)}</div>}
  </section>;
}
