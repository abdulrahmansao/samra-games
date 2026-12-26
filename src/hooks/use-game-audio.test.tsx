import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,renderHook} from '@testing-library/react';
import {useMysteryNarration,useStageSound} from './use-game-audio';
import {playGameAnnouncement,stopGameAnnouncement,playGameCue} from '@/lib/game-audio';
vi.mock('@/lib/game-audio',()=>({playGameAnnouncement:vi.fn(),stopGameAnnouncement:vi.fn(),playGameCue:vi.fn(),enterStorm:vi.fn(),invalidatePendingEffects:vi.fn(),ownAudio:(start:()=>unknown)=>{start();return ()=>stopGameAnnouncement();}}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe('room host stage speech',()=>{
  it('consumes participant speech phases without replaying them after authority changes',()=>{
    const {rerender}=renderHook(({stage,host})=>useStageSound(stage,'question',host),{initialProps:{stage:'1',host:false}});
    rerender({stage:'2',host:false});expect(playGameCue).not.toHaveBeenCalled();
    rerender({stage:'2',host:true});expect(playGameCue).not.toHaveBeenCalled();
    rerender({stage:'3',host:true});expect(playGameCue).toHaveBeenCalledWith('question');
  });
  it('still plays participant nonverbal bell feedback',()=>{
    const {rerender}=renderHook(({stage})=>useStageSound(stage,'bell',false),{initialProps:{stage:'1'}});
    rerender({stage:'2'});expect(playGameCue).toHaveBeenCalledWith('bell');
  });
});
describe('stable public phase announcements',()=>{
  it('baselines initial state and never repeats after polling/reconnect/reenabling',()=>{
    const {rerender}=renderHook(({stage,active})=>useMysteryNarration(stage,'crime.narration.night',active),{initialProps:{stage:'session/1/night',active:true}});
    expect(playGameAnnouncement).not.toHaveBeenCalled();
    rerender({stage:'session/2/night',active:true});expect(playGameAnnouncement).toHaveBeenCalledTimes(1);
    rerender({stage:'',active:false});rerender({stage:'session/2/night',active:true});rerender({stage:'session/2/night',active:false});rerender({stage:'session/2/night',active:true});
    expect(playGameAnnouncement).toHaveBeenCalledTimes(1);
  });
  it('consumes phases while inactive and stops current speech on transitions/unmount',()=>{
    const {rerender,unmount}=renderHook(({stage,active})=>useMysteryNarration(stage,'jarimah.narration.vote',active),{initialProps:{stage:'session/1/discussion',active:true}});
    rerender({stage:'session/1/vote',active:false});rerender({stage:'session/1/vote',active:true});
    expect(playGameAnnouncement).not.toHaveBeenCalled();unmount();expect(stopGameAnnouncement).not.toHaveBeenCalled();
  });
});