'use client';

import {useState} from 'react';
import {BookOpen,Check,ChevronDown,ListFilter,Play,Search,X} from 'lucide-react';
import {JARIMAH_ROLES,JARIMAH_SIDES,jarimahNames,type JarimahRole} from '@/lib/jarimah-roles';
import {jarimahPortraitUrl} from '@/lib/jarimah-portraits';
import type {GameConfig} from '@/lib/types';
import JarimahRoleBrief from './games/JarimahRoleBrief';
import RoleGuideAudio from './RoleGuideAudio';
import './game-guide.css';
import './jarimah-role-atlas.css';

type Side=typeof JARIMAH_ROLES[number]['side'];
const normalize=(value:string)=>value.normalize('NFKC').replace(/[\p{M}ـ]/gu,'').replace(/[أإآ]/g,'ا').trim();
type Props={game:GameConfig;activeKey?:string;canSeek:boolean;onRoleScene?:(role:JarimahRole)=>void;spotlight?:boolean};
const quickRole:Record<typeof JARIMAH_ROLES[number]["id"],string>={wolf:'اعرف رفاقك وأبعد الشك عنكم',minion:'ساعد المجرمين بدون ما يعرفونك',mason:'اعرف الحليف الثاني، إن وجد',seer:'اكشف بطاقة لاعب أو بطاقتين من الوسط',robber:'بدّل بطاقتك بدون ما تشوف الجديدة',troublemaker:'بدّل بطاقتي لاعبين غيرك',insomniac:'شوف بطاقتك في نهاية الليل',hunter:'إذا خرجت، تختار شخصًا يخرج معك',villager:'اسمع، ناقش، وصوّت على المجرم',tanner:'خلّهم يصوّتون عليك عشان تفوز',doppelganger:'انسخ دور لاعب ونفّذ حركته'};

export default function JarimahRoleAtlas({game,activeKey,canSeek,onRoleScene,spotlight=false}:Props){
  const names=jarimahNames(game.settings);
  const [picked,setPicked]=useState<JarimahRole|null>(null),[search,setSearch]=useState(''),[filter,setFilter]=useState<Side|'all'>('all');
  const query=normalize(search),show=JARIMAH_ROLES.filter(r=>(filter==='all'||r.side===filter)&&(!query||normalize(names[r.id]+' '+r.name+' '+r.description).includes(query)));
  const selected=show.find(r=>r.id===picked)??show.find(r=>r.id===activeKey)??show.find(r=>r.id==='wolf')??show[0];
  if(spotlight)return <section className="jr-atlas-spotlight" aria-label="شخصيات لغز منتصف الليل">
    <header><div><span className="jr-atlas-kicker"><BookOpen size={15}/>تعرّف عليهم قبل البداية</span><h2>كل شخصية، لها سالفة</h2><p>اضغط على الشخصية لتعرف وش تسوي وكيف تفوز.</p></div><span className="jr-atlas-total">{JARIMAH_ROLES.length.toLocaleString('ar-SA')} <small>شخصية</small></span></header>
    <div className="jr-atlas-cast">{JARIMAH_ROLES.map(role=><button className={'jr-atlas-person jr-atlas-side-'+role.side} type="button" key={role.id} aria-pressed={picked===role.id} aria-expanded={picked===role.id} aria-controls="jr-atlas-selected-role" onClick={()=>setPicked(picked===role.id?null:role.id)}>
      <span className="jr-atlas-photo"><img src={jarimahPortraitUrl(role.id)} alt="" width="156" height="150" loading="lazy"/><span>{picked===role.id?<Check size={15}/>:<ChevronDown size={15}/>}</span></span><strong>{names[role.id]}</strong><small>{quickRole[role.id]}</small>
    </button>)}</div>
    {picked&&<div className="jr-atlas-expanded" id="jr-atlas-selected-role"><button type="button" className="jr-atlas-close" onClick={()=>setPicked(null)} aria-label="إغلاق تفاصيل الشخصية"><X size={17}/></button><JarimahRoleBrief key={picked} names={names} role={picked} label="تعرف على الشخصية"/><RoleGuideAudio scope="jarimah" role={picked}/></div>}
    <p className="jr-atlas-bottom">تختارون شخصيات الجولة بعد دخول اللاعبين. مو لازم تلعبون بكل الشخصيات.</p>
  </section>;
  return <aside className="guide-atlas" aria-label="دليل شخصيات لغز منتصف الليل">
    <header className="guide-atlas-heading"><div><span className="guide-atlas-kicker"><BookOpen size={14}/>المرجع السريع</span><h3>دليل الشخصيات</h3></div><span className="guide-atlas-count">{JARIMAH_ROLES.length.toLocaleString('ar-SA')}</span></header>
    <div className="guide-atlas-controls"><label><Search size={15}/><input aria-label="ابحث عن شخصية" placeholder="ابحث عن شخصية…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <label><ListFilter size={15}/><select aria-label="صفّ الشخصيات حسب الفريق" value={filter} onChange={e=>setFilter(e.target.value as Side|'all')}><option value="all">كل الفرق</option>{Object.entries(JARIMAH_SIDES).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label></div>
    <div className="guide-role-picker">{show.map(r=><button key={r.id} type="button" aria-pressed={r.id===selected?.id} onClick={()=>setPicked(r.id)}>
      <img src={jarimahPortraitUrl(r.id)} alt="" loading="lazy" width="26" height="32"/><span>{names[r.id]}</span>
    </button>)}</div>
    {!selected?<p className="guide-atlas-empty" role="status">لا توجد شخصية تطابق بحثك.</p>:<div className="guide-role-detail">
      <JarimahRoleBrief key={selected.id} names={names} role={selected.id} label={names[selected.id]===selected.name?'بطاقة الشخصية':'الاسم المعتمد «'+selected.name+'»'}/>
      <RoleGuideAudio scope="jarimah" role={selected.id}/>
      {canSeek&&<button type="button" className="guide-role-play" onClick={()=>{onRoleScene?.(selected.id);setPicked(null);}}><Play size={14}/>اعرض شرح {names[selected.id]}</button>}
    </div>}
  </aside>;
}
