import {BookOpen,Clapperboard,Hand,Medal,PawPrint,Sparkles,Theater} from 'lucide-react';
import type {CSSProperties} from 'react';

const scenes:Record<string,[typeof BookOpen,string,string]>={
  'أمثال عربية':[BookOpen,'#8b522c','#f3ddb4'],'خمن اللاعب':[Medal,'#285d4e','#c6e4d9'],'مواقف يومية':[Clapperboard,'#69518c','#e8dbf5'],
  'شخصيات وحكايات':[Theater,'#8b4257','#f4d5dd'],'مهن وهوايات':[Hand,'#3b577b','#d8e7f6'],'أشياء وحيوانات':[PawPrint,'#795817','#f7e6aa'],
};
export default function WordGenreArt({category}:{category:string}){
  const [Icon,ink,tint]=scenes[category]??[Sparkles,'#674e82','#e7ddee'];
  return <span aria-hidden="true" className="wd-genre-art" style={{'--genre-ink':ink,'--genre-wash':tint} as CSSProperties}><i/><Icon strokeWidth={1.6}/></span>;
}
