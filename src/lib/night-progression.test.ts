// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {actMafia,initializeMafia,viewMafia} from './mafia-room';
import {actJarimah,initializeJarimah,viewJarimah,type JarimahState} from './jarimah-room';
import {executeSharedAction,finishSharedResult,type SharedNight} from './jarimah-shared';
import type {AppData,GameConfig} from './types';

const now=Date.UTC(2026,10,6,12);
const platform={} as AppData;
const config={id:'night-timing',title:'ليلة اختبار',settings:{}} as GameConfig;
const host={id:'host',host:true};
const player=(id:string)=>({id,host:false});
const stage=(s:{phase:string;round:number;nightStep?:number})=>({phase:s.phase,round:s.round,nightStep:s.nightStep});
beforeEach(()=>vi.spyOn(Date,'now').mockReturnValue(now));
afterEach(()=>vi.restoreAllMocks());

function mafia(phase:'reveal'|'night'|'vote'){
  const s=initializeMafia(config,{},platform);
  s.players=['mafia','doctor','detective','citizen-a','citizen-b','citizen-c'].map(id=>({id,name:id}));
  s.roles={mafia:'mafia',doctor:'doctor',detective:'detective','citizen-a':'citizen','citizen-b':'citizen','citizen-c':'citizen'};
  s.phase=phase;s.round=1;s.deadline=now+60_000;
  return s;
}
function jarimah(phase:'reveal'|'night'|'vote'='night'):JarimahState{
  const s=initializeJarimah(config,{},platform);
  s.players=['wolf-a','wolf-b','seer'].map(id=>({id,name:id}));
  s.original={'wolf-a':'wolf','wolf-b':'wolf',seer:'seer'};
  s.current={...s.original};s.center=['robber','villager','villager'];
  s.cast=['wolf','wolf','seer',...s.center];s.steps=['wolf','seer','robber'];
  s.phase=phase;s.round=1;s.deadline=now+45_000;
  return s;
}

describe('Mafia advances on completed actions without waiting for the clock',()=>{
  it('waits for every player to acknowledge their card, then starts night immediately',()=>{
    let s=mafia('reveal');
    for(const p of s.players.slice(0,-1))s=actMafia(s,player(p.id),'acknowledge',stage(s));
    expect(s.phase).toBe('reveal');expect(s.deadline).toBeGreaterThan(now);
    s=actMafia(s,player('citizen-c'),'acknowledge',stage(s));
    expect(s.phase).toBe('night');expect(Date.now()).toBe(now);
  });

  it('does not reveal dawn after one actor; resolves after all living night roles finish',()=>{
    let s=mafia('night');
    s=actMafia(s,player('mafia'),'night',{...stage(s),target:'citizen-a'});
    s=actMafia(s,player('doctor'),'night',{...stage(s),target:'citizen-a'});
    expect(s.phase).toBe('night');expect(viewMafia(s,host)).toMatchObject({completed:2,expected:3,outcome:null});
    expect(viewMafia(s,host).players.every(p=>!p.role)).toBe(true);
    s=actMafia(s,player('detective'),'night',{...stage(s),target:'mafia'});
    expect(s.phase).toBe('discussion');expect(s.outcome?.survived).toBe(true);
    expect(viewMafia(s,player('detective')).self?.latestInquiry?.mafia).toBe(true);
    expect(viewMafia(s,host).self).toBeNull();expect(Date.now()).toBe(now);
  });

  it('keeps ballots private until all living players vote, then resolves before the deadline',()=>{
    let s=mafia('vote');
    for(const p of s.players.slice(0,-1))s=actMafia(s,player(p.id),'vote',{...stage(s),target:'citizen-a'});
    expect(s.phase).toBe('vote');expect(viewMafia(s,host).counts).toEqual({});
    s=actMafia(s,player('citizen-c'),'vote',{...stage(s),target:'citizen-a'});
    expect(s.phase).toBe('verdict');expect(s.eliminated).toEqual(['citizen-a']);expect(Date.now()).toBe(now);
  });
});

describe('connected Jarimah advances after each required role finishes',()=>{
  it('begins night as soon as every starting card is acknowledged',()=>{
    let s=jarimah('reveal');
    for(const id of ['wolf-a','wolf-b'])s=actJarimah(s,player(id),'ack',stage(s));
    expect(s.phase).toBe('reveal');
    s=actJarimah(s,player('seer'),'ack',stage(s));
    expect(s.phase).toBe('night');expect(s.steps[s.nightStep]).toBe('wolf');expect(Date.now()).toBe(now);
  });

  it('waits for both holders of a repeated role, then advances after the Sheikh acts',()=>{
    let s=jarimah();
    s=actJarimah(s,player('wolf-a'),'nightAck',stage(s));
    expect(s.steps[s.nightStep]).toBe('wolf');
    expect(viewJarimah(s,player('seer')).self?.task).toBeNull();
    expect(()=>actJarimah(s,player('seer'),'choose',{...stage(s),target:'wolf-a'})).toThrow('لا توجد لك حركة');
    s=actJarimah(s,player('wolf-b'),'nightAck',stage(s));
    expect(s.steps[s.nightStep]).toBe('seer');expect(viewJarimah(s,player('seer')).self?.task).toBe('scan');
    s=actJarimah(s,player('seer'),'choose',{...stage(s),target:'wolf-a'});
    // The only robber card is in the center, so no player has a robber turn to wait for.
    expect(s.phase).toBe('discussion');expect(Date.now()).toBe(now);
    expect(viewJarimah(s,player('seer')).self?.latestObservation?.cards).toEqual([{label:'wolf-a',role:'wolf'}]);
    const publicView=viewJarimah(s,host);
    expect(publicView.self).toBeNull();expect(publicView.players.every(p=>!('initial' in p)&&!('final' in p))).toBe(true);
  });

  it('does not expose final cards until the last ballot, then finishes immediately',()=>{
    let s=jarimah('vote');
    for(const id of ['wolf-a','wolf-b'])s=actJarimah(s,player(id),'vote',{...stage(s),target:'none'});
    const pending=viewJarimah(s,host);
    expect(pending.phase).toBe('vote');expect(pending.center).toBeUndefined();
    expect(pending.players.every(p=>!('final' in p))).toBe(true);
    s=actJarimah(s,player('seer'),'vote',{...stage(s),target:'none'});
    expect(s.phase).toBe('finished');expect(viewJarimah(s,host).center).toHaveLength(3);expect(Date.now()).toBe(now);
  });
});

describe('shared-phone Jarimah preserves reading time without imposing a countdown',()=>{
  function shared(game:JarimahState,cursor:number):SharedNight{
    game.deadline=null;
    return {mode:'jarimah-shared-v1',flow:'ordered',title:'جوال واحد',game,cursor,stage:'actions',finished:false,plans:{},seatUntil:now+45_000};
  }

  it('keeps the Sheikh result private and visible until acknowledgment, then progresses immediately',()=>{
    const game=jarimah();game.nightStep=1;
    const s=shared(game,2);
    expect(()=>finishSharedResult(s)).toThrow('نفّذ حركتك أولًا');
    const result=executeSharedAction(s,{target:'wolf-a'});
    expect(result.stage).toBe('result');expect(result.seatUntil).toBeNull();
    expect(result.game.phase).toBe('night');expect(result.game.nightStep).toBe(1);
    expect(viewJarimah(result.game,player('seer')).self?.latestObservation?.cards).toHaveLength(1);
    expect(viewJarimah(result.game,host).self).toBeNull();
    const next=finishSharedResult(result,now);
    expect(next.stage).toBe('discussion');expect(next.seatUntil).toBeNull();expect(next.game.deadline).toBe(now+120_000);
    expect(Date.now()).toBe(now);
  });

  it('passes the shared phone to the other holder before moving to the next role',()=>{
    let s=shared(jarimah(),0);
    s=finishSharedResult(s,now);
    expect(s.stage).toBe('actions');expect(s.cursor).toBe(1);expect(s.game.steps[s.game.nightStep]).toBe('wolf');
    s=finishSharedResult(s,now);
    expect(s.stage).toBe('actions');expect(s.cursor).toBe(2);expect(s.game.steps[s.game.nightStep]).toBe('seer');
    expect(s.seatUntil).toBeNull();expect(Date.now()).toBe(now);
  });
});
