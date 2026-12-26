import {describe,expect,it} from 'vitest';
import {seedData} from './seed';
import {projectPublicCatalog} from './public-catalog';
import {buildSitemap,gameHead,homeHead,isPublicSeoPath,jsonLd,publicGames,SITE_ORIGIN} from './seo';
import {siteSettingsSchema} from './platform-validation';
import {applyPlatformPatch,platformDiff} from './platform-patch';

describe('public SEO content boundary',()=>{
  it('only serializes display fields, never question answers, decks, recordings or unknown future fields',()=>{
    const source=structuredClone(seedData);
    source.questions=[{...source.questions[0],question:'PRIVATE_QUESTION',answer:'PRIVATE_ANSWER',enabled:true}];
    source.settings.audioLibrary={'shared.win':{enabled:true,volume:50,script:'PRIVATE_SCRIPT',fileName:'PRIVATE_FILE'}};
    source.settings.otpEmailBody='PRIVATE_EMAIL_DRAFT';
    Object.assign(source.settings,{apiSecret:'PRIVATE_SECRET',footerWhatsApp:'PRIVATE_CONTACT'});
    source.games[0].settings={guideTitle:'شرح مخصص',cards:[{word:'PRIVATE_CARD'}],futureSecret:'PRIVATE_FUTURE'};
    const result=projectPublicCatalog(source),serialized=JSON.stringify(result);
    expect(serialized).not.toContain('PRIVATE_');
    expect(result.data.questions).toEqual([]);
    expect(result.questionCount).toBe(1);
    expect(result.data.games[0].settings).toEqual({guideTitle:'شرح مخصص'});
  });
  it('excludes disabled games and categories while keeping administrator copy',()=>{
    const source=structuredClone(seedData);
    source.games[0].enabled=false;source.categories[0].enabled=false;source.settings.heroTitle='عنوان الإدارة';
    const result=projectPublicCatalog(source);
    expect(result.data.games.some(g=>g.id===source.games[0].id)).toBe(false);
    expect(result.data.categories.some(c=>c.id===source.categories[0].id)).toBe(false);
    expect(result.data.settings.heroTitle).toBe('عنوان الإدارة');
  });
  it('accepts and preserves SEO edits through the existing validated database document patch',()=>{
    const settings=siteSettingsSchema.parse({...seedData.settings,seoTitle:'عنوان سمرة',seoDescription:'وصف سمرة المخصص'});
    const next={...seedData,settings};
    const patched=applyPlatformPatch(seedData,platformDiff(seedData,next));
    expect(patched.settings.seoTitle).toBe('عنوان سمرة');
    expect(patched.settings.seoDescription).toBe('وصف سمرة المخصص');
    expect(siteSettingsSchema.safeParse({...settings,seoTitle:'أ'.repeat(81)}).success).toBe(false);
    expect(siteSettingsSchema.safeParse({...settings,seoDescription:'أ'.repeat(181)}).success).toBe(false);
  });
});
describe('metadata and search discovery',()=>{
  it('uses the same title and description in search and social metadata, with a canonical public URL',()=>{
    const head=homeHead({...seedData.settings,seoTitle:'عنوان مخصص',seoDescription:'وصف مخصص'},seedData.games);
    expect(head.meta).toContainEqual({title:'عنوان مخصص'});
    for(const property of ['og:title'])expect(head.meta).toContainEqual({property,content:'عنوان مخصص'});
    expect(head.meta).toContainEqual({name:'twitter:title',content:'عنوان مخصص'});
    expect(head.links).toEqual([{rel:'canonical',href:SITE_ORIGIN+'/'}]);
    expect(head.meta).toContainEqual({property:'og:image:width',content:'1200'});
  });
  it('does not advertise a successfully indexed homepage when its loader failed',()=>{
    const head=homeHead(undefined,[],false);
    expect(head.meta).toContainEqual({name:'robots',content:'noindex,nofollow'});
    expect(head.links).toEqual([]);expect(head.scripts).toEqual([]);
  });
  it('escapes script delimiters and preserves their original JSON values',()=>{
    const value={name:'</script><script>alert(1)</script>&\u2028\u2029'};
    const text=jsonLd(value);
    expect(text).not.toContain('<');expect(text).not.toContain('&');
    expect(JSON.parse(text)).toEqual(value);
  });
  it('gives every published game its own canonical and current name, without invented ratings or offers',()=>{
    const urls=new Set<string>();
    for(const game of seedData.games){
      const head=gameHead(game);urls.add(head.links[0].href);
      expect(head.meta).toContainEqual({title:`${game.title} — طريقة اللعب | ألعاب سمرة`});
      const schema=JSON.parse(head.scripts[0].children);
      expect(schema['@graph'][0].name).toBe(game.title);
      expect(schema['@graph'][0].aggregateRating).toBeUndefined();
      expect(schema['@graph'][0].offers).toBeUndefined();
    }
    expect(urls.size).toBe(9);
  });
  it('includes only canonical public pages and enabled games in XML, without fabricated lastmod',()=>{
    const games=structuredClone(seedData.games);games.find(g=>g.engine==='crime')!.enabled=false;
    const xml=buildSitemap(games);
    expect(xml).toContain('<loc>https://samra.example/</loc>');
    expect(xml).toContain('<loc>https://samra.example/games/midnight-mystery</loc>');
    expect(xml).not.toContain('/games/mafia');
    for(const secretPath of ['sessions','checkout','join','screen','account','admin','#','lastmod'])expect(xml).not.toContain(secretPath);
    expect(xml.match(/<loc>/g)?.length).toBe(12);
  });
  it('keeps fixed URLs if titles change and prevents duplicate canonical game entries',()=>{
    const first={...seedData.games[0],title:'اسم جديد'};
    expect(publicGames([first,{...first,id:'copy',order:first.order+1}])).toHaveLength(1);
    expect(gameHead(first).links).toEqual(gameHead(seedData.games[0]).links);
  });
  it('does not treat arbitrary game URLs or private paths as public search pages',()=>{
    for(const path of ['/','/help','/games/mafia','/games/mafia/'])expect(isPublicSeoPath(path)).toBe(true);
    for(const path of ['/games/unknown','/games/__proto__','/games/mafia/secret','/sessions/123456','/screen/123456','/api/platform','/checkout/return'])expect(isPublicSeoPath(path)).toBe(false);
  });
});
