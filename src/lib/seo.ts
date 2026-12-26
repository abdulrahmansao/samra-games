import type { GameConfig, GameId, SiteSettings } from './types';
import { siteContent } from './site-content';

export const SITE_ORIGIN = 'https://samra.example';
export const SHARE_IMAGE = `${SITE_ORIGIN}/images/samra-share-v2.jpg`;
export const GAME_SLUGS: Record<GameId, string> = {
  letters: 'huroof-wa-aloof', quiz: 'tahaddi-samra', crime: 'mafia', live: 'lamha',
  jarimah: 'midnight-mystery', words: 'wala-kelma', hive: 'khaliya-plus',
  salfa: 'bara-al-salfa', guess: 'picture-challenge',
};
export const PUBLIC_PATHS = ['/', '/support', '/help', '/privacy'] as const;
export function gamePath(game: Pick<GameConfig, 'engine'>) { return `/games/${GAME_SLUGS[game.engine]}`; }
export function publicGames(games: GameConfig[]) {
  const engines = new Set<GameId>();
  return games.filter(g => g.enabled).sort((a,b) => a.order-b.order).filter(g => {
    if (!Object.hasOwn(GAME_SLUGS, g.engine) || engines.has(g.engine)) return false;
    engines.add(g.engine); return true;
  });
}
export function isPublicSeoPath(path: string) {
  const clean = path.replace(/\/+$/, '') || '/';
  return (PUBLIC_PATHS as readonly string[]).includes(clean) || Object.values(GAME_SLUGS).some(slug => clean === `/games/${slug}`);
}
/** Script content is escaped even when an administrator changes a title. */
export function jsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
export function pageHead({title, description, path, index = true, schema}: {
  title: string; description: string; path?: string; index?: boolean; schema?: unknown;
}) {
  const url = path ? SITE_ORIGIN + path : undefined;
  return {
    meta: [
      {title}, {name:'description',content:description},
      {name:'robots',content:index?'index,follow,max-image-preview:large':'noindex,nofollow'},
      {property:'og:title',content:title}, {property:'og:description',content:description},
      {property:'og:type',content:'website'}, {property:'og:site_name',content:'ألعاب سمرة'},
      {property:'og:locale',content:'ar_SA'}, ...(url?[{property:'og:url',content:url}]:[]),
      {property:'og:image',content:SHARE_IMAGE}, {property:'og:image:width',content:'1200'},
      {property:'og:image:height',content:'630'}, {property:'og:image:type',content:'image/jpeg'},
      {property:'og:image:alt',content:'ألعاب سمرة — ألعاب عربية تجمع الأهل والأصدقاء'},
      {name:'twitter:card',content:'summary_large_image'}, {name:'twitter:title',content:title},
      {name:'twitter:description',content:description}, {name:'twitter:image',content:SHARE_IMAGE},
      {name:'twitter:image:alt',content:'ألعاب سمرة — ألعاب عربية تجمع الأهل والأصدقاء'},
    ],
    links: url && index ? [{rel:'canonical',href:url}] : [],
    scripts: schema ? [{type:'application/ld+json',children:jsonLd(schema)}] : [],
  };
}
export function homeHead(settings?: SiteSettings, games: GameConfig[] = [], available = true) {
  const content=siteContent(settings), name=settings?.siteName || 'ألعاب سمرة';
  const title=content.seoTitle.trim() || 'ألعاب سمرة | ألعاب جماعية عربية للأهل والأصدقاء';
  const description=content.seoDescription.trim() || 'اجمع أصحابك مع ألعاب سمرة: ألعاب أسئلة وحروف، مافيا، تمثيل وتخمين. العبوا من الجوال، وانضموا برمز الغرفة، واعرضوا الجولة على شاشة مشتركة.';
  return pageHead({title,description,path:'/',index:available,schema:available?{
    '@context':'https://schema.org','@graph':[
      {'@type':'WebSite','@id':`${SITE_ORIGIN}/#website`,url:`${SITE_ORIGIN}/`,name,alternateName:['سمرة','Samra Games'],inLanguage:'ar',description},
      {'@type':'Organization','@id':`${SITE_ORIGIN}/#organization`,name,url:`${SITE_ORIGIN}/`,logo:`${SITE_ORIGIN}/apple-touch-icon.png`},
      {'@type':'ItemList',name:'ألعاب سمرة الجماعية',itemListElement:publicGames(games).map((g,i)=>({'@type':'ListItem',position:i+1,name:g.title,url:SITE_ORIGIN+gamePath(g)}))},
    ],
  }:undefined});
}
export function gameHead(game:GameConfig) {
  const url=SITE_ORIGIN+gamePath(game);
  return pageHead({title:`${game.title} — طريقة اللعب | ألعاب سمرة`,description:game.description,path:gamePath(game),schema:{
    '@context':'https://schema.org','@graph':[
      {'@type':'VideoGame','@id':`${url}#game`,name:game.title,description:game.description,url,inLanguage:'ar',gamePlatform:'Web browser',image:SHARE_IMAGE,publisher:{'@id':`${SITE_ORIGIN}/#organization`}},
      {'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'ألعاب سمرة',item:`${SITE_ORIGIN}/`},{'@type':'ListItem',position:2,name:game.title,item:url}]},
    ],
  }});
}
export function buildSitemap(games:GameConfig[]) {
  const paths=[...PUBLIC_PATHS,...publicGames(games).map(gamePath)];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(path=>`  <url><loc>${SITE_ORIGIN}${path}</loc></url>`).join('\n')+'\n</urlset>\n';
}
