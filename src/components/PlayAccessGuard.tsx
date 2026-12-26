'use client';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {Clock3,Gamepad2,RefreshCw} from 'lucide-react';
import {fetchJson} from '@/lib/client-api';
import type {SubscriptionEntitlement as Entitlement} from '@/lib/subscription-types';
import type {RoomKind} from '@/lib/room-types';
import {TRIAL_GAME_NAMES} from '@/lib/trial-policy';

const PlayAccessContext=createContext<Entitlement|null>(null);
export function usePlayAccess(){return useContext(PlayAccessContext);}

/** Refresh on device focus as well as expiry; room guests remain free to join. */
export default function PlayAccessGuard({children,canAdmin,onPlans,gameKind,allowSavedResume=false}:{children:ReactNode;canAdmin:boolean;onPlans:()=>void;gameKind?:RoomKind;allowSavedResume?:boolean}){
  const [access,setAccess]=useState<Entitlement|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(canAdmin)return;
    let alive=true,timeout:ReturnType<typeof setTimeout>|undefined;
    async function check(){
      try{const value=await fetchJson<{entitlement:Entitlement}>('/api/subscriptions');if(!alive)return;setAccess(value.entitlement);setError('');if(timeout)clearTimeout(timeout);
        if(value.entitlement.active&&value.entitlement.expiresAt)timeout=setTimeout(()=>void check(),Math.min(2147483647,Math.max(1000,value.entitlement.expiresAt-Date.now()+100)));
      }catch(e){if(alive)setError(e instanceof Error?e.message:'تعذّر التحقق من الباقة.');}
    }
    const focus=()=>{if(document.visibilityState==='visible')void check();};
    void check();document.addEventListener('visibilitychange',focus);
    return()=>{alive=false;if(timeout)clearTimeout(timeout);document.removeEventListener('visibilitychange',focus);};
  },[canAdmin,attempt]);
  const exhausted=access?.access==='trial'&&gameKind&&access.trialGames[gameKind]?.remaining===0;
  // A controlled saved match still checks ownership and commands on the server.
  const resuming=allowSavedResume&&gameKind==='jarimah'&&access?.authenticated;
  if(canAdmin||!error&&(access?.active&&!exhausted||resuming))return <PlayAccessContext.Provider value={access}>{children}</PlayAccessContext.Provider>;
  if(!access&&!error)return <div className="loading-state" role="status"><span className="loader"/>نتحقق من باقتك…</div>;
  return <main className="sessions-page"><section className="empty-state panel"><Clock3 size={40}/><h1>{error?'نحتاج نحاول مرة ثانية':exhausted?'جرّبت '+TRIAL_GAME_NAMES[gameKind!]:access?.trialAvailable?'كل الألعاب بانتظارك':'انتهت مدة باقتك'}</h1><p>{error||(exhausted?'اكتملت محاولاتك المجانية لهذه اللعبة. رقِّ باقتك لجولات جديدة؛ المباراة التي بدأتها محفوظة في جلساتك.':access?.trialAvailable?'فعّل باقة التجربة: مباراة لكل لعبة، وثلاث مباريات لمافيا ولغز منتصف الليل.':'اختر باقة لبدء مباراة جديدة. يمكنك استكمال مباراة قائمة من جلساتك، والانضمام إلى غرفة صديقك متاح برمز الغرفة.')}</p>{error?<button className="button" onClick={()=>setAttempt(n=>n+1)}><RefreshCw size={17}/>إعادة المحاولة</button>:<button className="button primary" onClick={onPlans}><Gamepad2 size={18}/>{exhausted?'ترقية الباقة':'عرض الباقات'}</button>}</section></main>;
}
