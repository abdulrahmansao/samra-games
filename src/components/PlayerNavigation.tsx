'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ChevronDown,CircleUserRound,Clock3,Gamepad2,Hash,Hexagon,LayoutGrid,LogIn,LogOut,Settings2,UsersRound,RefreshCw,Pencil,Trash2} from 'lucide-react';
import type {GameConfig} from '@/lib/types';
import {arabicNumber} from '@/lib/types';
import {localRooms,manageHistoryRoom,type RecentRoom} from '@/lib/room-client';
import {claimableGuestRooms,linkGuestRoom} from '@/lib/claim-client';
import {ApiFailure,fetchJson,postJson,clientRequestId} from '@/lib/client-api';
import {controlledNightKey,type SharedNightView} from '@/lib/shared-night-types';
import {flushGameSaves,listLocalGameSaves,pendingLocalGameSaves,removeSavedRound,renameSavedRound,selectGameSave} from '@/lib/game-saves';
export interface PlayerUser {id:string;name:string;phone?:string;siteUser?:boolean;mustChangePassword?:boolean;}
export function PlayerMenu({user,canAdmin,go,logout}:{user:PlayerUser|null;canAdmin:boolean;go:(view:string)=>void;logout:()=>void}){
  const [open,setOpen]=useState(false);const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!open)return;const close=(e:MouseEvent)=>{if(!ref.current?.contains(e.target as Node))setOpen(false);};
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};
    document.addEventListener('mousedown',close);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('mousedown',close);document.removeEventListener('keydown',escape);};
  },[open]);
  const navigate=(value:string)=>{setOpen(false);go(value);};
  return <div className="player-menu" ref={ref}><button className="account-toggle" aria-expanded={open} aria-label="قائمة الحساب" onClick={()=>setOpen(!open)}><CircleUserRound size={20}/><span>{user?'حسابي':'دخول'}</span><ChevronDown size={13}/></button>{open&&<div className="player-pop"><small>{user?'أهلًا، '+user.name:'أهلًا في ألعاب سمرة'}</small>{!user&&<><button onClick={()=>navigate('login')}><LogIn size={16}/>تسجيل الدخول</button><button onClick={()=>navigate('register')}><CircleUserRound size={16}/>إنشاء حساب</button></>}{user?.siteUser&&!user.phone&&<button onClick={()=>navigate('login')}><LogIn size={16}/>الدخول بحساب الجوال</button>}{user&&!user.siteUser&&<button onClick={()=>navigate('account')}><CircleUserRound size={16}/>ملفي وإنجازاتي</button>}<button onClick={()=>navigate('subscriptions')}><Gamepad2 size={16}/>باقاتي واشتراكي</button><button onClick={()=>navigate('sessions')}><Clock3 size={16}/>جلساتي</button><button onClick={()=>navigate('join')}><Hash size={16}/>انضمام برمز</button>{canAdmin&&<button onClick={()=>navigate('admin')}><Settings2 size={16}/>إدارة المنصة</button>}{user&&<button onClick={()=>{setOpen(false);logout();}}><LogOut size={16}/>تسجيل الخروج</button>}</div>}</div>;
}
const dateLabel=(s:string)=>new Date(s).toLocaleString('ar-SA',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
interface SaveSummary{key:string;game:string;title:string;finished:boolean;updatedAt:string;}
function GuestRoomLinker({user,onLinked}:{user:PlayerUser;onLinked:()=>Promise<void>}) {
  const [rooms,setRooms]=useState<RecentRoom[]>([]);
  const [selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  useEffect(()=>{setRooms(claimableGuestRooms());},[user.id]);
  async function claim() {
    if (!selected || busy) return;
    setBusy(true);setMessage('');
    try {
      const result=await linkGuestRoom(selected,user.id);
      setSelected('');setRooms(claimableGuestRooms());
      setMessage(`تم ربط ${arabicNumber(result.count)} من جلسات هذه الغرفة بحسابك.`);
      await onLinked();
    } catch(error){setMessage(error instanceof Error?error.message:'تعذّر ربط الجلسة.');}
    finally {setBusy(false);}
  }
  if(!rooms.length&&!message)return null;
  return <section className="panel" style={{margin:'18px 0'}} aria-label="ربط جلسات الضيف">
    <h2>جلسات الضيف على هذا الجهاز</h2>
    {rooms.length>0&&<p>اختر جلستك لربطها بحساب «{user.name}». بعدها تقدر تفتحها من جوال آخر. إذا لعب أكثر من شخص من هذا الجهاز، اربط الجلسات التي تخصك فقط.</p>}
    <div className="session-cards">{rooms.map(room=><button key={room.code} className="session-card" disabled={busy} aria-pressed={selected===room.code} onClick={()=>{setSelected(room.code);setMessage('');}}>
      <div><b>{room.title}</b><small>رمز {room.code} · {dateLabel(room.updatedAt)}</small></div>
      <span>{selected===room.code?'محددة':'اختر الجلسة'}</span>
    </button>)}</div>
    {selected&&<div style={{marginTop:14}}><p>سيُربط مقعدك وجولات هذه الغرفة المحفوظة بحساب «{user.name}».</p>
      <button className="button primary" disabled={busy} onClick={claim}>{busy?'جارٍ الربط…':'تأكيد ربط الجلسة بحسابي'}</button>
      <button className="button" disabled={busy} onClick={()=>setSelected('')}>إلغاء</button>
    </div>}
    {message&&<p role="status" style={{marginTop:12}}>{message}</p>}
  </section>;
}
export function PlayerSessions({user,games,go}:{user:PlayerUser|null;games:GameConfig[];go:(view:string)=>void}){
  const [rooms,setRooms]=useState<RecentRoom[]>([]),[saves,setSaves]=useState<SaveSummary[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  type Entry = {room:RecentRoom} | {save:SaveSummary};
  const [editing,setEditing]=useState<{entry:Entry;mode:'rename'|'delete'}|null>(null);
  const [name,setName]=useState(''),[working,setWorking]=useState(false),[message,setMessage]=useState('');
  const epoch=useRef(0);
  function openEdit(entry:Entry,mode:'rename'|'delete'){
    setEditing({entry,mode});setName('room' in entry?entry.room.title:entry.save.title);setError('');setMessage('');
  }
  async function confirmEdit(event:React.FormEvent){
    event.preventDefault();
    if(!editing||working)return;
    const {entry,mode}=editing;
    const currentEpoch=epoch.current;
    setWorking(true);setError('');
    try{
      if('room' in entry) await manageHistoryRoom(entry.room,mode,name.trim());
      else if(controlledNightKey(entry.save.key)){
        const current=await fetchJson<{session:SharedNightView}>('/api/shared-night?key='+encodeURIComponent(entry.save.key));
        await postJson('/api/shared-night',{action:mode,key:entry.save.key,revision:current.session.revision,mutationId:clientRequestId(),title:name.trim()});
      }else {
        const ok=mode==='delete'?await removeSavedRound(entry.save.key):await renameSavedRound(entry.save.key,name.trim());
        if(!ok)throw new Error('تعذّر تحديث الجولة. تحقق من الاتصال ثم حدّث السجل.');
      }
      if(currentEpoch!==epoch.current)return;
      setEditing(null);setMessage(mode==='delete'?'حُذفت الجلسة.':'حُفظ اسم الجلسة.');
      await refresh();
    }catch(e){
      if(currentEpoch!==epoch.current)return;
      if(e instanceof ApiFailure && (e.status===404 || e.status===409)){
        setEditing(null);await refresh();
      }
      setError(e instanceof Error?e.message:'تعذّر تعديل الجلسة.');
    }
    finally{setWorking(false);}
  }
  async function refresh(){
    const request=++epoch.current;
    setLoading(true);setError('');setRooms(localRooms());setSaves(listLocalGameSaves());
    try{
      if(user){
        await flushGameSaves();
        const [matches,stored]=await Promise.all([fetchJson('/api/rooms?mine=1'),fetchJson('/api/saves?ownerId='+encodeURIComponent(user.id))]);
        if(request!==epoch.current)return;
        setRooms(matches.rooms);
        const combined=new Map<string,SaveSummary>(stored.saves.map((item:SaveSummary)=>[item.key,item]));
        for(const item of pendingLocalGameSaves())combined.set(item.key,item);
        setSaves([...combined.values()].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));
      }
    }catch(e){if(request===epoch.current)setError(e instanceof Error?e.message:'تعذّر تحميل الجلسات.');}
    finally{if(request===epoch.current)setLoading(false);}
  }
  useEffect(()=>{
    setEditing(null);setMessage('');void refresh();
    return ()=>{epoch.current++;};
  },[user?.id]);
  const hasAny=rooms.length>0||saves.length>0;
  return <main className="sessions-page"><span className="section-kicker">سجل اللمّة</span><div className="session-heading"><div><h1>جلساتي</h1><p>{user?'ارجع لجولتك من آخر حركة محفوظة في حسابك.':'الغرف التي دخلتها من هذا الجهاز. سجّل الدخول لحفظ جولاتك في حسابك.'}</p></div><button className="icon-button" onClick={refresh} aria-label="تحديث الجلسات"><RefreshCw size={18}/></button></div>{user&&<GuestRoomLinker key={user.id} user={user} onLinked={refresh}/>} {!user&&<button className="button" onClick={()=>go('login')}>سجّل الدخول واربط جلسات الضيف بحسابك</button>}{error&&<p className="inline-error" role="alert">{error}</p>}{loading&&<p>نستعيد جلساتك…</p>}{!loading&&!hasAny&&<section className="empty-state"><Gamepad2 size={38}/><h2>أول جولة تنتظرك</h2><p>أنشئ لعبة أو انضم برمز، وستجد جلستك هنا.</p><button className="button primary" onClick={()=>go('home')}>اكتشف الألعاب</button></section>}
  {message&&<p role="status">{message}</p>}
  {editing&&<form className="session-editor" onSubmit={confirmEdit} aria-label={editing.mode==='delete'?'تأكيد حذف الجلسة':'تعديل اسم الجلسة'}>
    <b>{editing.mode==='delete'?'حذف جلسة «'+name+'»؟':'تعديل اسم الجلسة'}</b>
    {editing.mode==='rename'?<label>الاسم الذي يظهر في السجل<input autoFocus value={name} maxLength={80} required onChange={e=>setName(e.target.value)}/></label>:
    <p>{'room' in editing.entry?'سيُحذف سجل هذه الغرفة للمضيف واللاعبين ويتوقف اللعب فيها. الجولات المؤرشفة الأخرى تبقى محفوظة.':'سيُحذف تقدم هذه الجولة من سجلك.'}</p>}
    <div><button className="button primary" type="submit" disabled={working||!name.trim()}>{editing.mode==='delete'?'تأكيد الحذف':'حفظ الاسم'}</button>
    <button className="button" type="button" autoFocus={editing.mode==='delete'} disabled={working} onClick={()=>setEditing(null)}>إلغاء</button></div>
  </form>}
  <div className="session-cards">
    {rooms.map(room=><article className="session-record" key={room.code}>
      <button className="session-card" onClick={()=>go('room/'+room.code)}><span className={'session-icon '+room.kind}>{room.kind==='hive'?<Hexagon/>:<UsersRound/>}</span><div><b>{room.title}</b><small>{room.host?'أنت المضيف':'مقعد لاعب'} · {room.phase==='finished'?'منتهية':'محفوظة'} · رمز {room.code}</small><small>{dateLabel(room.updatedAt)}</small></div><ArrowLeft size={18}/></button>
      {user&&!!room.host&&<div className="session-actions"><button disabled={loading||working} onClick={()=>openEdit({room},'rename')}><Pencil size={14}/>تعديل الاسم</button><button disabled={loading||working} onClick={()=>openEdit({room},'delete')}><Trash2 size={14}/>حذف</button></div>}
    </article>)}
    {saves.map(save=>{
      const controlled=controlledNightKey(save.key);
      const base=save.key.split(controlled?'--controlled--':'--round--')[0];
      const game=games.find(g=>base===('samar-'+g.engine+'-'+g.id+(g.engine==='letters'?'':'-v1')));
      return <article className="session-record" key={save.key}>
        <button className="session-card" disabled={!game} onClick={()=>{if(game&&controlled)go('game/'+game.id+'/shared/'+save.key.split('--controlled--')[1]);else if(game&&selectGameSave(base,save.key))go('game/'+game.id+'/saved');}}><span className="session-icon"><LayoutGrid/></span><div><b>{save.title}</b><small>{game?.title||'لعبة مؤرشفة'} · {save.finished?'منتهية':'قيد اللعب'}</small><small>{dateLabel(save.updatedAt)}</small></div><ArrowLeft size={18}/></button>
        <div className="session-actions"><button disabled={loading||working} onClick={()=>openEdit({save},'rename')}><Pencil size={14}/>تعديل الاسم</button><button disabled={loading||working} onClick={()=>openEdit({save},'delete')}><Trash2 size={14}/>حذف</button></div>
      </article>;
    })}
  </div>
  </main>;
}
