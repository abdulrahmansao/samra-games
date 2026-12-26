import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import JarimahRoleBrief from './JarimahRoleBrief';
import {JarimahTurnStage} from './JarimahMoments';
import {SharedSeatPanel} from './JarimahShared';
import {initializeJarimah} from '@/lib/jarimah-room';
import {jarimahNames} from '@/lib/jarimah-roles';
import type {SharedNight} from '@/lib/jarimah-shared';
import type {AppData,GameConfig} from '@/lib/types';
import {useMysteryNarration} from '@/hooks/use-game-audio';

vi.mock('@/hooks/use-game-audio',()=>({playGameCue:vi.fn(),useStageSound:vi.fn(),useStormScene:vi.fn(),useMysteryNarration:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});

const names=jarimahNames({roleNameSeer:'شيخ القرية'});
function seerTurn():SharedNight {
  const config={id:'night-presentation',engine:'jarimah',title:'ليلة القرية',description:'',enabled:true,badge:'',players:'3',duration:'',color:'#7655b4',order:0,settings:{roleNameSeer:names.seer}} satisfies GameConfig;
  const game=initializeJarimah(config,{},{} as AppData);
  Object.assign(game,{
    phase:'night',round:1,steps:['seer'],nightStep:0,
    players:[{id:'seer',name:'أمل'},{id:'wolf',name:'سالم'},{id:'villager',name:'نورة'}],
    original:{seer:'seer',wolf:'wolf',villager:'villager'},
    current:{seer:'seer',wolf:'wolf',villager:'villager'},
    center:['robber','troublemaker','villager'],cast:['seer','wolf','villager','robber','troublemaker','villager'],
  });
  return {mode:'jarimah-shared-v1',flow:'ordered',title:'ليلة القرية',stage:'actions',cursor:0,finished:false,game,plans:{},seatUntil:Date.now()+45000};
}

describe('Jarimah role presentation and private handover',()=>{
  it('uses the configured role name and keeps its actionable instructions visible',()=>{
    render(<JarimahRoleBrief role="seer" names={names} label="القدرة المتاحة لك الآن" activeTurn/>);
    expect(screen.getByRole('heading',{name:'حان دور شيخ القرية'})).toBeVisible();
    const card=screen.getByRole('article',{name:'شرح شيخ القرية'});
    expect(within(card).getByText('أكشف بطاقة لاعب آخر، أو بطاقتين مختلفتين من الوسط.')).toBeVisible();
    expect(card.querySelector('img')?.getAttribute('src')).toBe('/jarimah/midnight-v1/seer.webp');
    expect(useMysteryNarration).not.toHaveBeenCalled();
  });

  it('keeps the role/card hidden during handover and enables the action immediately after opening',()=>{
    const session=seerTurn(),commit=vi.fn(),props={session,reveal:vi.fn(),conceal:vi.fn(),commit};
    const {container,rerender}=render(<SharedSeatPanel {...props} open={false}/>);
    expect(screen.getByRole('heading',{name:'مرّر الجوال إلى أمل'})).toBeVisible();
    expect(screen.queryByText(/شيخ القرية/)).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByRole('button',{name:'اكشف البطاقة'})).toBeNull();

    rerender(<SharedSeatPanel {...props} open/>);
    expect(screen.getByRole('heading',{name:'حان دور شيخ القرية'})).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'سالم'}));
    const execute=screen.getByRole('button',{name:'اكشف البطاقة'});
    expect(execute).toBeEnabled();
    fireEvent.click(execute);
    expect(commit).toHaveBeenCalledTimes(1);
    const result=commit.mock.calls[0][0] as SharedNight;
    expect(result.stage).toBe('result');
    expect(result.game.observations?.seer?.at(-1)?.cards).toEqual([{label:'سالم',role:'wolf'}]);
    expect(useMysteryNarration).not.toHaveBeenCalled();

    rerender(<SharedSeatPanel {...props} open={false}/>);
    expect(screen.queryByText(/شيخ القرية/)).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the public role announcement without identifying a player',()=>{
    const {container}=render(<JarimahTurnStage step="seer" names={names}/>);
    expect(screen.getByRole('heading',{name:'حان دور شيخ القرية'})).toBeVisible();
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/jarimah/midnight-v1/seer.webp');
    expect(screen.queryByText(/أمل|سالم|نورة/)).toBeNull();
  });

  it('does not infer or reveal a role when the public step is absent or copied',()=>{
    const {container,rerender}=render(<JarimahTurnStage step={null} names={names}/>);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText(/شيخ القرية|المجرم/)).toBeNull();
    rerender(<JarimahTurnStage step="copiedAction" names={names}/>);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText(/شيخ القرية|المجرم/)).toBeNull();
  });
});
