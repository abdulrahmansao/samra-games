import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import JarimahSharedOnline from './JarimahSharedOnline';
import {fetchJson,postJson} from '@/lib/client-api';
import {playGameCue} from '@/hooks/use-game-audio';
import {initializeJarimah,viewJarimah} from '@/lib/jarimah-room';
import {executeSharedAction,type SharedNight} from '@/lib/jarimah-shared';
import type {SharedNightView} from '@/lib/shared-night-types';
import type {AppData,GameConfig} from '@/lib/types';

vi.mock('@/lib/client-api',async()=>({
  ...await vi.importActual<typeof import('@/lib/client-api')>('@/lib/client-api'),
  fetchJson:vi.fn(),postJson:vi.fn(),
}));
vi.mock('@/hooks/use-game-audio',()=>({playGameCue:vi.fn(),useStageSound:vi.fn(),useStormScene:vi.fn(),useMysteryNarration:vi.fn()}));
afterEach(()=>{cleanup();vi.resetAllMocks();vi.restoreAllMocks();});

const resumeId='a'.repeat(32);
const config={id:'night-online',engine:'jarimah',title:'ليلة القرية',description:'',enabled:true,badge:'',players:'3',duration:'',color:'#7655b4',order:0,settings:{introEnabled:false}} satisfies GameConfig;
function fixtures(){
  const game=initializeJarimah(config,{},{} as AppData);
  Object.assign(game,{
    phase:'night',round:1,steps:['seer'],nightStep:0,
    players:[{id:'seer',name:'أمل'},{id:'wolf',name:'سالم'},{id:'villager',name:'نورة'}],
    original:{seer:'seer',wolf:'wolf',villager:'villager'},
    current:{seer:'seer',wolf:'wolf',villager:'villager'},
    center:['robber','troublemaker','villager'],cast:['seer','wolf','villager','robber','troublemaker','villager'],
  });
  const night:SharedNight={mode:'jarimah-shared-v1',flow:'ordered',title:config.title,stage:'actions',cursor:0,finished:false,game,plans:{},seatUntil:null};
  const hidden:SharedNightView={key:`samar-jarimah-${config.id}-v1--controlled--${resumeId}`,revision:1,title:config.title,stage:'actions',cursor:0,finished:false,seatUntil:null,privateOpen:false,view:{...viewJarimah(game,{id:'host',host:true}),step:null,nightStep:-1}};
  const opened:SharedNightView={...hidden,revision:2,privateOpen:true,view:viewJarimah(game,{id:'seer',host:false})};
  const resultNight=executeSharedAction(night,{target:'wolf'});
  const result:SharedNightView={...opened,revision:3,stage:'result',resultObservationId:resultNight.resultObservationId,view:viewJarimah(resultNight.game,{id:'seer',host:false})};
  return {hidden,opened,result};
}
function deferred(){
  let resolve!:(value:{session:SharedNightView})=>void;
  const promise=new Promise<{session:SharedNightView}>(done=>{resolve=done;});
  return {promise,resolve};
}
function visibilityRoundTrip(){
  let hidden=false;
  vi.spyOn(document,'hidden','get').mockImplementation(()=>hidden);
  act(()=>{hidden=true;document.dispatchEvent(new Event('visibilitychange'));hidden=false;document.dispatchEvent(new Event('visibilitychange'));});
}
async function mount(session:SharedNightView){
  vi.mocked(fetchJson).mockResolvedValue({session});
  const rendered=render(<JarimahSharedOnline config={config} data={{} as AppData} onBack={vi.fn()} onExit={vi.fn()} initialTimes={{nightTime:45,discussionTime:120,voteTime:45}} initialTitle="" resumeId={resumeId}/>);
  await screen.findByRole('heading',{name:'مرّر الجوال إلى أمل'});
  return rendered;
}

describe('controlled shared-phone late replies',()=>{
  it('does not reopen or sound a private card when an open reply arrives after leaving and returning',async()=>{
    const {hidden,opened}=fixtures(),reply=deferred();
    const {container}=await mount(hidden);
    vi.mocked(postJson).mockReturnValueOnce(reply.promise);
    fireEvent.click(screen.getByRole('button',{name:'أنا أمل، افتح شاشتي'}));
    visibilityRoundTrip();
    await act(async()=>{reply.resolve({session:opened});await reply.promise;});

    expect(screen.getByRole('heading',{name:'مرّر الجوال إلى أمل'})).toBeVisible();
    expect(screen.queryByRole('heading',{name:'حان دور المحقّق'})).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(playGameCue).not.toHaveBeenCalled();

    vi.mocked(postJson).mockResolvedValueOnce({session:{...opened,revision:3}});
    fireEvent.click(screen.getByRole('button',{name:'أنا أمل، افتح شاشتي'}));
    expect(await screen.findByRole('heading',{name:'حان دور المحقّق'})).toBeVisible();
    expect(playGameCue).toHaveBeenCalledWith('roleTurn');
  });

  it('keeps a late investigation result concealed until the holder explicitly opens it again',async()=>{
    const {hidden,opened,result}=fixtures(),reply=deferred();
    const {container}=await mount(hidden);
    vi.mocked(postJson).mockResolvedValueOnce({session:opened});
    fireEvent.click(screen.getByRole('button',{name:'أنا أمل، افتح شاشتي'}));
    await screen.findByRole('heading',{name:'حان دور المحقّق'});
    vi.mocked(playGameCue).mockClear();
    vi.mocked(postJson).mockReturnValueOnce(reply.promise);
    fireEvent.click(screen.getByRole('button',{name:'سالم'}));
    fireEvent.click(screen.getByRole('button',{name:'اكشف البطاقة'}));
    visibilityRoundTrip();
    await act(async()=>{reply.resolve({session:result});await reply.promise;});

    expect(screen.getByRole('heading',{name:'مرّر الجوال إلى أمل'})).toBeVisible();
    expect(screen.queryByRole('heading',{name:'نتيجتك أنت فقط'})).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(playGameCue).not.toHaveBeenCalled();

    vi.mocked(postJson).mockResolvedValueOnce({session:{...result,revision:4}});
    fireEvent.click(screen.getByRole('button',{name:'أنا أمل، افتح شاشتي'}));
    expect(await screen.findByRole('heading',{name:'نتيجتك أنت فقط'})).toBeVisible();
    await waitFor(()=>expect(container.querySelector('img[src="/jarimah/midnight-v1/wolf.webp"]')).not.toBeNull());
  });
});
