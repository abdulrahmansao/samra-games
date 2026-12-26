import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {useState} from 'react';
import GameDisplayControls from './GameDisplayControls';

vi.mock('./GameSoundControls',()=>({default:()=> <button>إعدادات الصوت</button>}));
vi.mock('./ScreenConnect',()=>({default:()=> <dialog open>شاشة العرض العامة</dialog>}));
afterEach(()=>{cleanup();vi.restoreAllMocks();Reflect.deleteProperty(document.documentElement,'requestFullscreen');Reflect.deleteProperty(document,'fullscreenElement');});
function Controls({scope='one'}:{scope?:string}){
  const [focused,setFocused]=useState(false);
  return <div data-testid="layout" data-focused={focused}><GameDisplayControls active scope={scope} focused={focused} onFocusChange={setFocused} sound soundAllowed onSoundChange={()=>{}} roomCode="123456" mystery/></div>;
}

describe('immersive game display',()=>{
  it('keeps the game in full display if browser fullscreen is unavailable, with small accessible exit controls',async()=>{
    render(<Controls/>);
    fireEvent.click(screen.getByRole('button',{name:'عرض كامل'}));
    await screen.findByText('وضع العرض الكامل جاهز.');
    expect(screen.getByTestId('layout')).toHaveAttribute('data-focused','true');
    expect(screen.queryByRole('button',{name:'العرض على الشاشة'})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'إظهار أدوات اللعب'}));
    expect(screen.getByRole('button',{name:'العرض على الشاشة'})).toBeVisible();
    expect(screen.getByRole('button',{name:'إعدادات الصوت'})).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'الخروج من العرض الكامل'}));
    expect(screen.getByTestId('layout')).toHaveAttribute('data-focused','false');
  });
  it('exits the focused layout on Escape or when the game changes',async()=>{
    const {rerender}=render(<Controls/>);
    fireEvent.click(screen.getByRole('button',{name:'عرض كامل'}));
    await screen.findByText('وضع العرض الكامل جاهز.');
    fireEvent.keyDown(document,{key:'Escape'});
    expect(screen.getByTestId('layout')).toHaveAttribute('data-focused','false');
    fireEvent.click(screen.getByRole('button',{name:'عرض كامل'}));
    await screen.findByText('وضع العرض الكامل جاهز.');
    rerender(<Controls scope="two"/>);
    expect(screen.getByTestId('layout')).toHaveAttribute('data-focused','false');
  });
  it('requests real browser fullscreen in the click and lets native exit restore the layout',async()=>{
    let fullscreen:Element|null=null;
    Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>fullscreen});
    document.documentElement.requestFullscreen=vi.fn(async()=>{fullscreen=document.documentElement;});
    render(<Controls/>);
    fireEvent.click(screen.getByRole('button',{name:'عرض كامل'}));
    expect(document.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
    await waitFor(()=>expect(screen.getByTestId('layout')).toHaveAttribute('data-focused','true'));
    fullscreen=null;fireEvent(document,new Event('fullscreenchange'));
    expect(screen.getByTestId('layout')).toHaveAttribute('data-focused','false');
  });
});
