import {Check,SlidersHorizontal,X} from 'lucide-react';
import {defaultScreenPreferences,type ScreenPreferences} from '@/lib/screen-preferences';
export default function ScreenAppearance({value,change,close}:{value:ScreenPreferences;change:(value:ScreenPreferences)=>void;close:()=>void}){
  return <aside className="screen-appearance" aria-label="تخصيص شاشة العرض"><header><strong><SlidersHorizontal size={19}/> العرض على ذوقكم</strong><button type="button" aria-label="إغلاق تخصيص العرض" onClick={close}><X size={20}/></button></header>
    <fieldset><legend>المظهر</legend><div>{(['light','dark'] as const).map(theme=><button type="button" key={theme} aria-pressed={value.theme===theme} onClick={()=>change({...value,theme})}>{theme==='light'?'نهاري':'ليلي'}</button>)}</div></fieldset>
    <fieldset><legend>حجم السؤال</legend><div>{([1,1.2,1.4] as const).map((size,i)=><button type="button" key={size} aria-pressed={value.size===size} onClick={()=>change({...value,size})}>{['عادي','كبير','أكبر'][i]}</button>)}</div></fieldset>
    <fieldset><legend>مساحة العرض</legend><div>{(['balanced','question','board'] as const).map((layout,i)=><button type="button" key={layout} aria-pressed={value.layout===layout} onClick={()=>change({...value,layout})}>{['متوازن','ركّز على السؤال','كبّر اللوحة'][i]}</button>)}</div></fieldset>
    <div className="screen-display-toggles"><button type="button" aria-pressed={value.members} onClick={()=>change({...value,members:!value.members})}>{value.members&&<Check size={16}/>} أسماء اللاعبين</button><button type="button" aria-pressed={value.motion} onClick={()=>change({...value,motion:!value.motion})}>{value.motion&&<Check size={16}/>} الحركات</button></div>
    <footer><span>يُحفظ المظهر على هذه الشاشة.</span><button type="button" onClick={()=>change({...defaultScreenPreferences})}>استعادة</button></footer>
  </aside>;
}
