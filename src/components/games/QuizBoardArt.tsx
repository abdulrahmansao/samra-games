import CategoryArt from '../CategoryArt';

type Category={id:string;name:string;icon?:string;color?:string};
type Scene='idea'|'palm'|'atlas'|'fort'|'book'|'lab'|'match'|'orbit'|'stage';
const scenes:Record<string,Scene>={
  general:'idea',saudi:'palm',geography:'atlas',history:'fort',islamic:'book',science:'lab',
  football:'match',sports:'match',space:'orbit','sj-quran':'book','sj-sunnah':'book','sj-sirah':'book',
  'sj-capitals':'atlas','sj-saudi-sports':'match','sj-world-sports':'match','sj-charades':'stage',
};
const byIcon:Record<string,Scene>={Lightbulb:'idea',Palmtree:'palm',Flag:'palm',Globe:'atlas',Earth:'atlas',
  Landmark:'fort',Castle:'fort',BookOpen:'book',ScrollText:'book',FlaskConical:'lab',Medal:'match',
  Volleyball:'match',Orbit:'orbit',Telescope:'orbit',Clapperboard:'stage',Drama:'stage'};

function Illustration({scene}:{scene:Scene}){
  switch(scene){
    case 'idea':return <><path className="sq-fill" d="M62 45a23 23 0 1 1 42 14c-5 8-10 11-10 18H76c0-7-4-10-9-17a25 25 0 0 1-5-15Z"/><path d="m77 49 7 7 9-10m-9 10v19m-9 4h20m-18 5h16m-12 5h8M85 12v7m-32 5 5 6m51-7-5 6m-59 16h8m64 0h8"/><path className="sq-gold" d="m112 58 4 4 6 1-5 4v6l-5-4-5 3 1-6-4-4 6-1Z"/></>;
    case 'palm':return <><path className="sq-gold" d="M111 39a13 13 0 1 1 0-26 13 13 0 0 1 0 26Z"/><path className="sq-fill" d="M78 80c8-15 11-33 10-44l5-1c5 16 4 33 1 48z"/><path className="sq-leaf" d="M89 37C74 17 62 22 57 28c15 0 23 4 31 12-19-8-32-1-35 10 13-5 23-8 35-8-13 4-19 12-19 22 8-10 14-14 23-20 9 5 17 12 23 20 1-12-7-19-18-23 17 1 24 5 33 10-4-14-17-20-32-15 10-9 21-10 30-10-11-9-23-8-36 9-4-11-11-17-20-17 8 6 13 12 16 19z"/><path d="M45 82c16-10 28-8 43-4s29 9 46-2M42 90c20-5 34-2 48 1"/></>;
    case 'atlas':return <><circle className="sq-fill" cx="88" cy="46" r="26"/><path className="sq-leaf" d="m69 29 11 2 1 7 8 3 1 7-8 4-8-5-7-1-4-6Zm27-7 6 4 2 8 8 3 2 9-8 3-5-5-8-2-1-8Zm-6 32 10-3 6 6-6 9-7 4-4-7Z"/><path d="M108 16a37 37 0 0 1-43 60m23-3v10m-17 4h34m-42-8 49-63"/><path className="sq-gold" d="m125 27 4 4 6 1-5 4-1 6-4-4-6 1 2-6-3-4 6 1Z"/></>;
    case 'fort':return <><path className="sq-fill" d="M52 78V36h7v7h6v-7h7v42zM106 78V36h7v7h6v-7h7v42zM72 78V47h7v7h6v-7h7v7h6v-7h8v31z"/><path d="M82 78V65a7 7 0 0 1 14 0v13M61 53v7m55-7v7m-72 20h91M87 45V17"/><path className="sq-gold" d="M88 17c6-6 13 5 22-1l-3 9c-7 4-13-4-19 1z"/></>;
    case 'book':return <><path className="sq-fill" d="M50 40c13-4 27-1 38 6 12-7 25-10 38-6v35c-12-3-25 0-38 7-13-7-26-10-38-7z"/><path d="M46 47v34c14-4 27 0 41 7 15-8 28-11 43-7V47M88 46v36M58 52c7-1 13 1 21 5m-21 4c7 0 14 3 21 6m18-10c7-4 13-6 21-5m-21 15c7-4 13-6 21-6"/><path className="sq-gold" d="M93 16a10 10 0 0 0 9 13 14 14 0 0 1-17-3c-2-5-1-11 2-15 1 4 3 5 6 5z"/></>;
    case 'lab':return <><path className="sq-fill" d="M71 23h24v5h-5v19l18 29a5 5 0 0 1-4 8H60a5 5 0 0 1-4-8l19-29V28h-4z"/><path className="sq-leaf" d="M65 67c8-5 13 2 21-1 6-2 9-2 12-1l8 14H59z"/><circle className="sq-gold" cx="112" cy="34" r="7"/><circle cx="106" cy="16" r="3"/><circle cx="72" cy="73" r="2"/><path d="M48 88h77m-7-40h7m-3-3v7"/></>;
    case 'match':return <><circle className="sq-fill" cx="89" cy="53" r="29"/><path className="sq-leaf" d="m89 40 12 8-4 13H82l-5-13ZM66 34l8-6 4 4-7 9-8 1zm45 2 4 8-6-2-7-9 3-3Zm-48 28 9 3 3 10-7-4zm45 1 9-5-5 13-6 4z"/><path d="m89 40 2-12m10 20 9-6m-13 19 8 10m-23-10-9 7m4-20-8-8M44 57h10m-16 8h10m74-48 4 3 6-1-3 5v4l-5-2-5 2 1-5-4-3 6-1z"/></>;
    case 'orbit':return <><circle className="sq-fill" cx="89" cy="51" r="25"/><path d="M65 49c11 5 22 7 34 5m-24 9c10 4 23 5 32 1"/><path className="sq-gold" d="M64 48C39 52 32 60 35 65c5 9 37 6 69-5 32-10 56-25 51-30-4-6-24-5-44 1 14-2 27-2 29 1 3 4-17 15-42 23-26 8-46 10-48 7-2-2 4-7 14-11z"/><circle cx="48" cy="27" r="3"/><path d="M121 76h9m-4-4v8"/></>;
    case 'stage':return <><path className="sq-fill" d="M57 42h63v38H57z"/><path className="sq-gold" d="m53 33 60-14 3 12-60 15z"/><path d="m67 31 8 9m8-13 8 9m8-13 8 9M66 68h10m7 0h12"/><path className="sq-leaf" d="m81 52 16 8-16 9z"/></>;
  }
}

export default function QuizBoardArt({category}:{category:Category}){
  const scene=scenes[category.id]??byIcon[category.icon??''];
  if(!scene)return <CategoryArt category={category} className="sq-custom-art"/>;
  return <svg className="sq-illustration" viewBox="0 0 176 99" aria-hidden="true" focusable="false">
    <path className="sq-orbit" d="M33 67c-7-16 10-38 38-49s57-8 64 8-10 38-38 49-57 8-64-8Z"/>
    <circle className="sq-halo" cx="88" cy="51" r="36"/>
    <path className="sq-dust" d="m27 40 3-4 3 4-3 3zM141 60l4-4 3 4-3 4zm-18 23 2-3 3 3-3 2z"/>
    <g className="sq-etching" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round"><Illustration scene={scene}/></g>
  </svg>;
}
