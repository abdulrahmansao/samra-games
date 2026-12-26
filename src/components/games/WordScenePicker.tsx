'use client';
import {useState} from 'react';
import {Check,Clapperboard,Layers3,LockKeyhole} from 'lucide-react';
import {arabicNumber as n,difficultyLabels,type Difficulty} from '@/lib/types';
import type {WordCategory} from '@/lib/word-cards';
import WordGenreArt from './WordGenreArt';

export default function WordScenePicker({choices,levels,busy,confirm,withActor=false}:{choices:WordCategory[];levels:Difficulty[];busy:boolean;confirm:(category:string,difficulty:Difficulty,actorName?:string)=>void;withActor?:boolean}){
  const [category,setCategory]=useState(''),[difficulty,setDifficulty]=useState<Difficulty|null>(null);
  const [actorName,setActorName]=useState('');
  const selected=choices.find(row=>row.category===category);
  const available=difficulty&&selected?selected.counts[difficulty]:0;
  function pickCategory(row:WordCategory){setCategory(row.category);setDifficulty(levels.length===1&&row.counts[levels[0]]?levels[0]:null);}
  return <div className="wd-selection">
    <h2>اختاروا مشهد فريقكم</h2><p>{withActor?'أدخل اختيار الفريق. بعد التثبيت يظهر رمز لبطاقة الممثّل الخاصّة.':'اتفقوا على المجال والمستوى. تصل البطاقة إلى جوال الممثّل عندما يبدأ الوقت.'}</p>
    <fieldset><legend><Clapperboard size={16}/> مجال التمثيل</legend><div className="wd-choice-grid">{choices.map(row=>{
      const count=levels.reduce((total,level)=>total+row.counts[level],0);
      return <button type="button" key={row.category} aria-pressed={category===row.category} disabled={busy||!count} onClick={()=>pickCategory(row)}>
        <WordGenreArt category={row.category}/><span><strong>{row.category}</strong><small>{count?n(count)+' بطاقة متبقية':'اكتمل المجال'}</small></span>{category===row.category&&<Check size={16}/>}
      </button>;
    })}</div></fieldset>
    <fieldset><legend><Layers3 size={16}/> مستوى الصعوبة</legend><div className="wd-level-choices">{levels.map(level=><button type="button" key={level} aria-pressed={difficulty===level} disabled={!selected?.counts[level]||busy} onClick={()=>setDifficulty(level)}>
      <i className={'wd-bars wd-'+level} aria-hidden="true"><b/><b/><b/></i><strong>{difficultyLabels[level]}</strong><small>{selected?n(selected.counts[level])+' متبقية':'اختر المجال'}</small>
    </button>)}</div></fieldset>
    {withActor&&<label className="wd-field wd-cast-name">اسم ممثّل الفريق (اختياري)<input autoComplete="off" placeholder="مثلاً يمان" maxLength={32} value={actorName} onChange={e=>setActorName(e.target.value)}/></label>}
    <button type="button" className="wd-primary wd-select-submit" disabled={busy||!available||!difficulty} onClick={()=>{if(difficulty)confirm(category,difficulty,actorName.trim());}}><LockKeyhole size={16}/>تثبيت اختيار الفريق</button>
  </div>;
}
