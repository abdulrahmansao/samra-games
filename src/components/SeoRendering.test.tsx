import {describe,expect,it,vi} from 'vitest';
import {renderToString} from 'react-dom/server';
import type {ReactNode} from 'react';
import Platform from './Platform';
import GameLanding from './GameLanding';
import {seedData} from '@/lib/seed';
import {projectPublicCatalog} from '@/lib/public-catalog';
vi.mock('@tanstack/react-router',()=>({
  useNavigate:()=>vi.fn(),useRouterState:()=> '/',
  Link:({to,params,hash,preload:_preload,children,...props}:{to:string;params?:{slug:string};hash?:string;preload?:boolean;children?:ReactNode})=><a href={to.replace('$slug',params?.slug??'')+(hash?'#'+hash:'')} {...props}>{children}</a>,
}));
vi.mock('./AudioScene',()=>({default:()=>null}));
vi.mock('./GameDisplayControls',()=>({default:()=>null}));
vi.mock('./PlayerNavigation',()=>({PlayerMenu:()=>null,PlayerSessions:()=>null}));
describe('server-rendered discovery before JavaScript',()=>{
  it('renders the current homepage, all nine game links and administrator copy immediately',()=>{
    const catalog=projectPublicCatalog(seedData);catalog.data.settings.heroTitle='عنوان ظاهر قبل جافاسكربت';
    const html=renderToString(<Platform initialCatalog={catalog}/>);
    expect(html).toContain('عنوان ظاهر قبل جافاسكربت');
    expect(html).not.toContain('نجهّز لكم الوناسة');
    expect(new Set(html.match(/href="\/games\/[^" ]+/g)).size).toBe(9);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).not.toContain(seedData.questions[0].answer);
  });
  it('renders game rules and the real play destination as links, escaping administrator text',()=>{
    const catalog=projectPublicCatalog(seedData),game=catalog.data.games[0];
    game.settings.guideIntro='شرح الإدارة';game.settings.guideSteps='خطوة أولى\n<script>bad()</script>';
    const html=renderToString(<GameLanding catalog={catalog} game={game}/>);
    expect(html).toContain('شرح الإدارة');expect(html).toContain('خطوة أولى');
    expect(html).toContain('href="/#game/'+game.id+'"');
    expect(html).not.toContain('<script>bad()');expect(html).toContain('&lt;script&gt;');
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
  });
  it('honors the administrator choice to hide a guide',()=>{
    const catalog=projectPublicCatalog(seedData),game=catalog.data.games[0];game.settings.guideEnabled=false;
    expect(renderToString(<GameLanding catalog={catalog} game={game}/>)).not.toContain('id="how-to-play"');
  });
  it.each(seedData.games)('keeps $title discoverable with its own share URL and illustration',game=>{
    const catalog=projectPublicCatalog(seedData),html=renderToString(<GameLanding catalog={catalog} game={game}/>);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain('gl-visual-'+game.engine);
    expect(html).toContain('مشاركة اللعبة');expect(html).toContain('نسخ رابط اللعبة');
    expect(html).toContain('https://samra.example/games/');
    expect(html).toContain('href="/#game/'+game.id+'"');
  });
  it('preserves administrator titles, descriptions and cover image in the redesigned page',()=>{
    const catalog=projectPublicCatalog(seedData),game={...catalog.data.games[0],title:'اسم مخصص',description:'وصف الإدارة',coverImage:'https://images.example/cover.webp',coverAlt:'رسم مخصص'};
    const html=renderToString(<GameLanding catalog={catalog} game={game}/>);
    expect(html).toContain('اسم مخصص');expect(html).toContain('وصف الإدارة');expect(html).toContain('src="https://images.example/cover.webp"');expect(html).toContain('alt="رسم مخصص"');
  });
  it('separates the four midnight game steps from eleven expandable illustrated roles',()=>{
    const catalog=projectPublicCatalog(seedData),game=catalog.data.games.find(g=>g.engine==='jarimah')!;
    const html=renderToString(<GameLanding catalog={catalog} game={game}/>);
    expect(html.match(/class="gl-step-number"/g)).toHaveLength(4);
    expect(html.match(/<details /g)).toHaveLength(11);
    expect(html).toContain('midnight-v1/insomniac.webp');expect(html).toContain('كل شخصية، ولها سرّ.');
  });
  it('keeps a custom midnight guide intact without appending default character descriptions',()=>{
    const catalog=projectPublicCatalog(seedData),game=catalog.data.games.find(g=>g.engine==='jarimah')!;
    game.settings.guideSteps='الخطوة المخصصة الأولى\nالخطوة المخصصة الثانية';
    const html=renderToString(<GameLanding catalog={catalog} game={game}/>);
    expect(html).toContain('الخطوة المخصصة الأولى');expect(html.match(/class="gl-step-number"/g)).toHaveLength(2);expect(html).not.toContain('<details ');
  });
});
