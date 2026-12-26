import type {CSSProperties} from 'react';
import './salfa-art.css';

/** Small, original SVG character; shared by the catalog, private card and stage. */
export function SalfaFace({kind='mystery',className=''}:{kind?:'mystery'|'inside'|'outside';className?:string}){
  const outside=kind==='outside',inside=kind==='inside';
  return <svg className={'sf-face '+className} viewBox="0 0 160 170" fill="none" aria-hidden="true">
    <path d="M29 118C15 99 18 56 37 37C63 13 113 19 132 46C149 70 139 109 121 124L128 149L100 136C69 145 43 138 29 118Z" fill={outside?'#ff987e':inside?'#d7f46f':'#bcaff4'}/>
    <path d="M41 78C44 61 62 62 69 66L90 66C99 58 116 64 120 77C126 98 107 104 95 91C88 85 79 86 72 92C57 106 36 98 41 78Z" fill="#30243f"/>
    <ellipse cx="59" cy="80" rx="5" ry="8" fill="#fffdf7"/><ellipse cx="103" cy="80" rx="5" ry="8" fill="#fffdf7"/>
    <path d={outside?'M67 115Q81 103 96 115':inside?'M66 108Q82 126 99 108':'M70 113Q81 119 93 110'} stroke="#30243f" strokeWidth="5" strokeLinecap="round"/>
    <path d="M14 56L7 49M142 36L151 30M141 125L150 131" stroke={outside?'#ff987e':'#d7f46f'} strokeWidth="5" strokeLinecap="round"/>
    {!inside&&<path d="M76 35C74 25 90 22 92 30C94 37 83 36 83 43M83 51V52" stroke="#30243f" strokeWidth="4" strokeLinecap="round"/>}
    {inside&&<path d="M72 38L79 45L94 29" stroke="#30243f" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>}
  </svg>;
}

export default function SalfaArt({compact=false}:{compact?:boolean}){
  return <div className={'sf-art '+(compact?'sf-art-compact':'')} aria-hidden="true">
    <div className="sf-art-orbit"/><span className="sf-art-star">✦</span><span className="sf-art-dot"/>
    <div className="sf-art-chat sf-art-chat-one"><b>كلنا فاهمين…</b><span>صح؟</span></div>
    <div className="sf-art-faces">{(['inside','mystery','outside'] as const).map((kind,i)=><div key={kind} style={{'--sf-seat':i} as CSSProperties}><SalfaFace kind={kind}/></div>)}</div>
    <div className="sf-art-chat sf-art-chat-two"><span>مين</span><b>برا السالفة؟</b></div>
  </div>;
}
