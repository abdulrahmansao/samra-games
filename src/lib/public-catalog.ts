import type { AppData, GameConfig, SiteSettings } from './types';
import { contentTextDefaults } from './site-content';
import {announcementSettings} from './announcement';

export type PublicCatalog = {data:AppData;questionCount:number};
/** Explicit allowlist: never serialize account, bank, deck, recording or payment data into HTML. */
export function projectPublicCatalog(source:AppData):PublicCatalog {
  const s=source.settings;
  const settings:SiteSettings={
    siteName:s.siteName,tagline:s.tagline,heroTitle:s.heroTitle,heroSubtitle:s.heroSubtitle,
    footerText:s.footerText,footerAvatar:s.footerAvatar,logoText:s.logoText,logoUrl:s.logoUrl,
    primaryColor:s.primaryColor,defaultDark:s.defaultDark,soundEnabled:s.soundEnabled,
    catalogTitle:s.catalogTitle,catalogSubtitle:s.catalogSubtitle,joinBannerTitle:s.joinBannerTitle,joinBannerText:s.joinBannerText,
    showStats:s.showStats,showJoinBanner:s.showJoinBanner,showHowTo:s.showHowTo,
    heroImageUrl:s.heroImageUrl,showFeatures:s.showFeatures,
    ...(s.announcement?{announcement:announcementSettings(s.announcement)}:{}),
  };
  for(const key of Object.keys(contentTextDefaults) as (keyof typeof contentTextDefaults)[]) {
    if(!key.startsWith('otp') && typeof s[key]==='string')settings[key]=s[key];
  }
  const games:GameConfig[]=source.games.filter(g=>g.enabled).map(g=>({
    id:g.id,engine:g.engine,title:g.title,description:g.description,enabled:true,
    badge:g.badge,players:g.players,duration:g.duration,color:g.color,order:g.order,
    coverImage:g.coverImage,coverAlt:g.coverAlt,
    settings:Object.fromEntries(['guideEnabled','guideTitle','guideIntro','guideSteps','guideVideoUrl'].flatMap(key=>
      typeof g.settings[key]==='string'||typeof g.settings[key]==='boolean'?[[key,g.settings[key]]]:[])),
  }));
  return {data:{settings,games,categories:source.categories.filter(c=>c.enabled).map(c=>({id:c.id,name:c.name,icon:c.icon,color:c.color,enabled:true})),questions:[]},questionCount:source.questions.filter(q=>q.enabled).length};
}
