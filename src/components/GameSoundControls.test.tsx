import {useState} from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import GameSoundControls from './GameSoundControls';
import AudioScene from './AudioScene';
import {enableFromGesture} from '@/lib/game-audio';
import {getSoundPreferences,initializeSoundPreferences,updateSoundPreferences} from '@/lib/audio-preferences';

vi.mock('@/lib/game-audio',()=>({
  configureSound:vi.fn(),configureSoundLibrary:vi.fn(),enableFromGesture:vi.fn(),
  listenForGameAudio:vi.fn(()=>()=>{}),playGameCue:vi.fn(),stopGameAnnouncement:vi.fn(),
  getSoundOptions:vi.fn(()=>({enabled:true,volume:70,buttons:true,storm:true,narration:true})),
  subscribeNarration:vi.fn(()=>()=>{}),getNarrationBusy:()=>false,getServerNarrationBusy:()=>false,
}));

beforeEach(()=>{
  localStorage.clear();
  initializeSoundPreferences(70);
  updateSoundPreferences({volume:70,rain:true,taps:true,narration:true});
});
afterEach(()=>{cleanup();vi.clearAllMocks();});

function InteractiveControls(){
  const [enabled,setEnabled]=useState(true);
  return <GameSoundControls enabled={enabled} onToggle={()=>setEnabled(value=>!value)} mystery/>;
}

describe('compact independent game sound controls',()=>{
  it.each(['letters','quiz','crime','live','jarimah','words','hive','salfa','guess'])('exposes independent narrator controls for %s without advancing play',(game)=>{
    const toggle=vi.fn();render(<GameSoundControls enabled onToggle={toggle} mystery={game==='crime'||game==='jarimah'}/>);
    fireEvent.click(screen.getByRole('button',{name:'إعدادات الصوت'}));
    fireEvent.change(screen.getByRole('slider',{name:'مستوى صوت الراوي'}),{target:{value:'27'}});
    expect(getSoundPreferences().narratorVolume).toBe(27);expect(screen.getByRole('button',{name:'تخطّ الإلقاء'})).toBeDisabled();expect(toggle).not.toHaveBeenCalled();
  });
  it('opens from one compact control and restores focus when Escape closes its panel',()=>{
    render(<InteractiveControls/>);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    const trigger=screen.getByRole('button',{name:'إعدادات الصوت'});
    expect(trigger).toHaveAttribute('aria-expanded','false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded','true');
    fireEvent.keyDown(document,{key:'Escape'});
    expect(trigger).toHaveAttribute('aria-expanded','false');
    expect(trigger).toHaveFocus();
  });

  it('keeps narration and rain independent and offers a single action to stop both',()=>{
    render(<InteractiveControls/>);
    fireEvent.click(screen.getByRole('button',{name:'إعدادات الصوت'}));
    fireEvent.click(screen.getByRole('checkbox',{name:/الإلقاء/}));
    expect(getSoundPreferences()).toMatchObject({narration:false,rain:true});
    fireEvent.click(screen.getByRole('checkbox',{name:/المطر/}));
    expect(getSoundPreferences()).toMatchObject({narration:false,rain:false});
    act(()=>updateSoundPreferences({narration:true,rain:true}));
    fireEvent.click(screen.getByRole('button',{name:/إيقاف الإلقاء والمطر/}));
    expect(getSoundPreferences()).toMatchObject({narration:false,rain:false,taps:true});
  });

  it('preserves the chosen channels through master mute and unmute',()=>{
    act(()=>updateSoundPreferences({narration:false,rain:true}));
    render(<InteractiveControls/>);
    fireEvent.click(screen.getByRole('button',{name:'إعدادات الصوت'}));
    fireEvent.click(screen.getByRole('button',{name:'كتم الصوت'}));
    expect(getSoundPreferences()).toMatchObject({narration:false,rain:true});
    fireEvent.click(screen.getByRole('button',{name:'تشغيل الصوت'}));
    expect(getSoundPreferences()).toMatchObject({narration:false,rain:true});
    expect(screen.getByRole('checkbox',{name:/الإلقاء/})).not.toBeChecked();
    expect(screen.getByRole('checkbox',{name:/المطر/})).toBeChecked();
  });

  it('shares channel choices across mounted controls without changing the master state',()=>{
    const toggle=vi.fn();
    render(<><div data-testid="header-sound"><GameSoundControls enabled onToggle={toggle} mystery/></div><div data-testid="game-sound"><GameSoundControls enabled onToggle={toggle} mystery/></div></>);
    const header=within(screen.getByTestId('header-sound')),game=within(screen.getByTestId('game-sound'));
    fireEvent.click(header.getByRole('button',{name:'إعدادات الصوت'}));
    fireEvent.click(game.getByRole('button',{name:'إعدادات الصوت'}));
    fireEvent.click(header.getByRole('checkbox',{name:/الإلقاء/}));
    expect(game.getByRole('checkbox',{name:/الإلقاء/})).not.toBeChecked();
    expect(toggle).not.toHaveBeenCalled();
  });

  it('does not offer a way to override a game whose sound is disabled',()=>{
    const toggle=vi.fn();
    render(<GameSoundControls enabled allowed={false} onToggle={toggle} mystery/>);
    const trigger=screen.getByRole('button');
    expect(trigger).toBeDisabled();
    fireEvent.click(trigger);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(toggle).not.toHaveBeenCalled();
  });

  it('applies channel edits to the hidden playback controller while preserving platform restrictions',()=>{
    render(<><AudioScene enabled onToggle={vi.fn()} hideControls ambientAllowed={false}/><GameSoundControls enabled onToggle={vi.fn()} mystery/></>);
    fireEvent.click(screen.getByRole('button',{name:'إعدادات الصوت'}));
    fireEvent.click(screen.getByRole('checkbox',{name:/الإلقاء/}));
    expect(enableFromGesture).toHaveBeenLastCalledWith(expect.objectContaining({enabled:true,narration:false,storm:false}));
    fireEvent.click(screen.getByRole('checkbox',{name:/المطر/}));
    fireEvent.click(screen.getByRole('checkbox',{name:/المطر/}));
    expect(getSoundPreferences().rain).toBe(true);
    expect(enableFromGesture).toHaveBeenLastCalledWith(expect.objectContaining({narration:false,storm:false}));
  });
});
