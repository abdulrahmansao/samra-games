import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import GameOpening from './GameOpening';
import {playGameCue,stopGameAnnouncement} from '@/lib/game-audio';
vi.mock('@/lib/game-audio',()=>({playGameCue:vi.fn(),stopGameAnnouncement:vi.fn(),ownAudio:(start:()=>unknown)=>{start();return ()=>stopGameAnnouncement();}}));
beforeEach(()=>{vi.useFakeTimers();vi.stubGlobal('matchMedia',()=>({matches:false}));Object.defineProperty(HTMLDialogElement.prototype,'show',{configurable:true,value:function(this:HTMLDialogElement){this.setAttribute('open','');}});Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:vi.fn()});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.clearAllMocks();});
describe('nonblocking intro lifetime',()=>{
  it('does not truncate a long intro at 2450ms and skips without moving the game',()=>{
    const done=vi.fn();const {unmount}=render(<GameOpening game="letters" title="حروف وألوف" onDone={done}/>);
    expect(playGameCue).toHaveBeenCalledWith('introLetters');vi.advanceTimersByTime(2450);expect(done).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'تخطّ المقدمة'}));expect(stopGameAnnouncement).toHaveBeenCalled();expect(done).toHaveBeenCalledTimes(1);unmount();expect(stopGameAnnouncement).toHaveBeenCalledTimes(2);
  });
});