import {describe,expect,it} from 'vitest';
import {SPOKEN_CUES} from './audio-catalog';
import type {GameCue} from './game-audio';
import {roomAudioCue,salfaPhaseCue,guessHasAudioWinner} from './room-audio-policy';
describe('supplementary v3 audio audit',()=>{
  it('keeps outsider guessing silent',()=>expect(salfaPhaseCue('guess')).toBeUndefined());
  it('uses vote at Salfa vote',()=>expect(salfaPhaseCue('vote')).toBe('vote'));
  it('still reveals only the completed Salfa answer',()=>expect(salfaPhaseCue('result')).toBe('reveal'));
  it('blocks every general spoken cue for participants',()=>{
    for(const cue of SPOKEN_CUES){expect(roomAudioCue(cue as GameCue,false)).toBeUndefined();expect(roomAudioCue(cue as GameCue,true)).toBe(cue);}
  });
  it('keeps private nonverbal feedback for participants',()=>{
    for(const cue of ['tap','bell','roleReveal','curtain','cardTurn'] as const)expect(roomAudioCue(cue,false)).toBe(cue);
  });
  it('preserves TeamQuiz answer reveal for host only',()=>{
    expect(roomAudioCue('reveal',true)).toBe('reveal');expect(roomAudioCue('reveal',false)).toBeUndefined();
  });
  it('never congratulates Guess without a round winner',()=>expect(guessHasAudioWinner({result:{winnerId:null},players:[{score:1},{score:0}]})).toBe(false));
  it('never congratulates a tied Guess series even with a round winner',()=>expect(guessHasAudioWinner({result:{winnerId:'a'},seriesComplete:true,players:[{score:2},{score:2}]})).toBe(false));
  it('congratulates an untied winning series',()=>expect(guessHasAudioWinner({result:{winnerId:'a'},seriesComplete:true,players:[{score:3},{score:2}]})).toBe(true));
});