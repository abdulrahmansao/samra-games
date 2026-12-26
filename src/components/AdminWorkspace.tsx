'use client';

import {useEffect,useState} from 'react';
import type {AppData,GameConfig} from '@/lib/types';
import {ApiFailure,clientRequestId,fetchJson,postJson} from '@/lib/client-api';
import {platformDiff} from '@/lib/platform-patch';
import AdminPanel from './AdminPanel';
import type {LetterReviewRow,ImportSummary} from './AdminImportReview';

interface AdminSnapshot {data:AppData;revision:number;canAdmin:boolean;user:{id:string}|null;importSummary?:ImportSummary;letterReview?:readonly LetterReviewRow[]}
interface Props {ownerId:string;onExit:()=>void;onLaunchGame:(game:GameConfig)=>void;onDirtyChange:(dirty:boolean)=>void;onSaved:()=>void}
export default function AdminWorkspace({ownerId,onExit,onLaunchGame,onDirtyChange,onSaved}:Props){
  const [snapshot,setSnapshot]=useState<AdminSnapshot|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let mounted=true;
    setError('');setSnapshot(null);
    fetchJson<AdminSnapshot>('/api/platform').then(result=>{
      if(!mounted)return;
      if(!result.canAdmin||result.user?.id!==ownerId)throw new Error('انتهت جلسة المالك. سجّل الدخول مجددًا.');
      setSnapshot(result);
    }).catch(e=>{if(mounted)setError(e instanceof Error?e.message:'تعذّر تحميل لوحة الإدارة.');});
    return()=>{mounted=false;};
  },[ownerId,attempt]);

  async function save(next:AppData){
    if(!snapshot)throw new Error('أعد تحميل لوحة الإدارة.');
    const body={patch:platformDiff(snapshot.data,next),revision:snapshot.revision,mutationId:clientRequestId()};
    let result:{revision:number};
    try{result=await postJson('/api/platform',body);}
    catch(e){
      if(e instanceof ApiFailure && e.details.length)throw new Error(e.details.map(d=>d.message).join(' · '));
      if(!(e instanceof ApiFailure)||e.status!==0)throw e;
      result=await postJson('/api/platform',body);
    }
    setSnapshot({...snapshot,data:next,revision:result.revision});
    onSaved();
  }
  if(error)return <section className="error-state"><p role="alert">{error}</p><button className="button" onClick={()=>setAttempt(x=>x+1)}>إعادة المحاولة</button><button className="button" onClick={onExit}>الرئيسية</button></section>;
  if(!snapshot)return <div className="loading-state" role="status"><span className="loader"/>نفتح لوحة الإدارة…</div>;
  return <AdminPanel data={snapshot.data} revision={snapshot.revision} ownerScope={ownerId} letterReview={snapshot.letterReview} importSummary={snapshot.importSummary} onLaunchGame={onLaunchGame} onSave={save} onExit={onExit} onDirtyChange={onDirtyChange}/>;
}
