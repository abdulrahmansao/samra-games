import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import GameGuide from './GameGuide';
import {seedData} from '@/lib/seed';
import {guideInfo} from '@/lib/game-guides';
import {GUIDE_VIDEOS_V3} from '@/lib/guide-videos-v3';
beforeEach(()=>{
 HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
 vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{});
 vi.stubGlobal('fetch',vi.fn());
 vi.stubGlobal('matchMedia',vi.fn(()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
for(const engine of Object.keys(GUIDE_VIDEOS_V3) as (keyof typeof GUIDE_VIDEOS_V3)[])it(`${engine} assigns only a direct source after explicit play`,()=>{
 const game=seedData.games.find(g=>g.engine===engine);if(!game)throw new Error(engine);
 const {container,unmount}=render(<GameGuide game={game} onClose={()=>{}}/>);
 expect(container.querySelector('video')).toBeNull();expect(fetch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'شاهد شرح '+guideInfo(game).title}));
 const video=container.querySelector('video');expect(video?.getAttribute('src')).toBe(GUIDE_VIDEOS_V3[engine].sources.landscape.video);
 expect(video?.getAttribute('preload')).toBe('none');expect(video?.querySelector('track')?.getAttribute('src')).toBe(GUIDE_VIDEOS_V3[engine].sources.landscape.captions);
 expect(video?.getAttribute('crossorigin')).toBe('anonymous');
 expect(fetch).not.toHaveBeenCalled();unmount();expect(video?.getAttribute('src')).toBeNull();
});
it('preserves validated custom video and offers retry/text on errors',()=>{
 const game=seedData.games[0];const configured={...game,settings:{...game.settings,guideVideoUrl:'https://media.example/new-guide.mp4'}};
 const {container}=render(<GameGuide game={configured} onClose={()=>{}}/>);
 fireEvent.click(screen.getByRole('button',{name:/شاهد شرح/}));const video=container.querySelector('video');expect(video?.src).toBe('https://media.example/new-guide.mp4');
 expect(video?.hasAttribute('crossorigin')).toBe(false);
 if(!video)throw new Error('missing video');fireEvent.error(video);expect(screen.getByRole('button',{name:'حاول مرة ثانية'})).toBeVisible();expect(screen.getByText('الخطوات المكتوبة')).toBeVisible();
});
it('selects portrait and seeks to the supplied chapter timestamp',()=>{
 vi.stubGlobal('matchMedia',vi.fn(()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
 const game=seedData.games.find(g=>g.engine==='crime');if(!game)throw new Error('crime');
 const {container}=render(<GameGuide game={game} onClose={()=>{}}/>);fireEvent.click(screen.getByRole('button',{name:/شاهد شرح/}));
 const video=container.querySelector('video');if(!video)throw new Error('video');expect(video.getAttribute('src')).toBe(GUIDE_VIDEOS_V3.crime.sources.portrait.video);
 Object.defineProperty(video,'readyState',{value:1});fireEvent.click(screen.getByRole('button',{name:'حركة الليل'}));expect(video.currentTime).toBe(15.4);
});
