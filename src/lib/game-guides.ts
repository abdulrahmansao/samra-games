import {guidePresets} from './game-guides-data';
import {isGuideVideoUrl} from './guide-video-url';
import {GUIDE_VIDEOS_V3} from './guide-videos-v3';
import type {GameConfig} from './types';

export function guideInfo(game:GameConfig){
  const preset=guidePresets[game.engine],s=game.settings;
  const override=typeof s.guideVideoUrl==='string'&&s.guideVideoUrl&&isGuideVideoUrl(s.guideVideoUrl)?s.guideVideoUrl:'';
  const customSteps=typeof s.guideSteps==='string'?s.guideSteps.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):[];
  const notes=customSteps.length
    ? customSteps.map((detail,i)=>({title:'',detail,icon:preset.chapters[i]?.icon??'step'}))
    : preset.chapters.map(({title,detail,icon})=>({title,detail,icon}));
  return {
    title:typeof s.guideTitle==='string'&&s.guideTitle.trim()?s.guideTitle.trim():game.title||preset.title,
    intro:typeof s.guideIntro==='string'&&s.guideIntro.trim()?s.guideIntro.trim():preset.intro,
    steps:notes.map(n=>n.detail),notes,chapters:preset.chapters,customSteps:customSteps.length>0,
    video:override||GUIDE_VIDEOS_V3[game.engine].sources.landscape.video,poster:override?'':GUIDE_VIDEOS_V3[game.engine].sources.landscape.poster,customVideo:!!override,
  };
}
