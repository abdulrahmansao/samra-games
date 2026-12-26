import type {CSSProperties} from 'react';
import {Atom,BookOpen,Castle,Clapperboard,Compass,Drama,Earth,Feather,Flag,FlaskConical,Flower2,Gem,GraduationCap,Landmark,Lightbulb,Medal,Microscope,MonitorSmartphone,Music2,Orbit,Palette,Palmtree,PawPrint,ScrollText,Shapes,Shield,Smile,Star,Telescope,Trophy,UtensilsCrossed,Volleyball} from 'lucide-react';
import './game-visuals.css';

const emblems={general:Lightbulb,saudi:Palmtree,geography:Earth,history:Castle,islamic:BookOpen,science:FlaskConical,animals:PawPrint,space:Telescope,sports:Medal,football:Volleyball,arabic:Feather,food:UtensilsCrossed,technology:MonitorSmartphone,nature:Flower2,landmarks:Landmark,puzzles:Shapes,children:Smile,arts:Palette,'sj-quran':BookOpen,'sj-sunnah':ScrollText,'sj-literature':Feather,'sj-saudi-sports':Trophy,'sj-world-sports':Medal,'sj-charades':Drama,'sj-capitals':Compass,'sj-sirah':ScrollText};
const extraIcons={BookOpen,Compass,Earth,Feather,Flag,FlaskConical,Gem,GraduationCap,Lightbulb,Microscope,Music2,Orbit,Palette,PawPrint,ScrollText,Shield,Smile,Star,Trophy,Clapperboard,Atom,Drama,Landmark};
type ArtCategory={id?:string;name?:string;icon?:string;color?:string};
export default function CategoryArt({category,className=''}:{category:ArtCategory;className?:string}){
  const key=category.id??'', Icon=emblems[key as keyof typeof emblems]??extraIcons[category.icon as keyof typeof extraIcons]??Shapes;
  const color=/^#[\da-f]{6}$/i.test(category.color??'')?category.color:'#7354a7';
  return <span className={'cat-art '+className} style={{'--cat-ink':color} as CSSProperties} aria-hidden="true">
    <svg className="cat-backdrop" viewBox="0 0 136 82" preserveAspectRatio="xMidYMid slice" focusable="false">
      <circle cx="70" cy="42" r="28" fill="var(--cat-wash)"/><g stroke="currentColor" fill="none" strokeWidth="1.5" opacity=".45">
        <path d="m14 53 3-5 3 5m67-37 2-4 2 4 4 2-4 2-2 4-2-4-4-2zM37 23l2 2m-17 6v3m-2-1h4m99 34 3 2m-21-39 3-2"/>
        <path d="M5 72c21-4 31-1 40 5m56-14c8 5 17 6 29 4"/><circle cx="104" cy="40" r="2"/><circle cx="37" cy="58" r="2"/>
      </g></svg><Icon className="cat-symbol" strokeWidth={1.65}/>
  </span>;
}
