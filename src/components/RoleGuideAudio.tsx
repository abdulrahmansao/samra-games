import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Play,Square} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {ownAudio,acquireMediaFocus,enableFromGesture,getSoundOptions,playRoleGuide,getNarrationBusy,getServerNarrationBusy,subscribeNarration} from '@/lib/game-audio';
/** A public reference selection, never an assigned player role. */
export default function RoleGuideAudio({scope,role}:{scope:'crime'|'jarimah';role:string}){
  const [selected,setSelected]=useState('');
  const busy=useSyncExternalStore(subscribeNarration,getNarrationBusy,getServerNarrationBusy);
  const key='role-guide.'+scope+'.'+role;
  const release=useRef<(()=>void)|undefined>(undefined);
  const cancel=useRef<(()=>void)|undefined>(undefined);
  useEffect(()=>{if(!busy){release.current?.();release.current=undefined;}},[busy]);
  useEffect(()=>{setSelected('');return()=>{cancel.current?.();release.current?.();release.current=undefined;};},[key]);
  function play(asset:string){cancel.current?.();release.current?.();release.current=acquireMediaFocus();enableFromGesture(getSoundOptions());let started=false;cancel.current=ownAudio(()=>{started=playRoleGuide(asset);});if(started)setSelected(asset);else {release.current();release.current=undefined;}}
  return <div className="guide-audio" data-sound-controls>
    <Button type="button" variant="outline" onClick={()=>busy&&selected?cancel.current?.():play(key)}>{busy&&selected?<Square size={15}/>:<Play size={15}/>} {busy&&selected?'إيقاف الشرح الصوتي':'اسمع شرح الشخصية'}</Button>
    {['hunter','villager','tanner','citizen'].includes(role)&&<Button type="button" variant="ghost" onClick={()=>play(scope+'.narration.'+role)}><Play size={14}/>التعريف المختصر</Button>}
  </div>;
}