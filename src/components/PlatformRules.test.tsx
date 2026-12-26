import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import PlatformRules from './PlatformRules';
import {seedData} from '@/lib/seed';

beforeEach(()=>{
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
});
afterEach(cleanup);
const props=()=>({games:seedData.games,onClose:vi.fn(),onGuide:vi.fn(),onPlay:vi.fn(),onJoin:vi.fn()});

it('lets a guest choose joining without sending them through host signup or a new game',()=>{
  const actions=props();render(<PlatformRules {...actions}/>);
  expect(screen.getByRole('button',{name:'أنا بجهّز اللعبة'})).toHaveAttribute('aria-pressed','true');
  fireEvent.click(screen.getByRole('button',{name:'معي رمز غرفة'}));
  expect(screen.getByRole('button',{name:'معي رمز غرفة'})).toHaveAttribute('aria-pressed','true');
  expect(screen.getByRole('region',{name:'ادخل باسمك وخذ مكانك'})).toHaveTextContent('تقدر تنضم كضيف');
  fireEvent.click(screen.getByRole('button',{name:'أدخل رمز الغرفة'}));
  expect(actions.onJoin).toHaveBeenCalledTimes(1);expect(actions.onPlay).not.toHaveBeenCalled();
});

it('explains dedicated public-screen pairing instead of promising automatic mirroring on all devices',()=>{
  render(<PlatformRules {...props()}/>);
  fireEvent.click(screen.getByRole('button',{name:'نبي شاشة للجميع'}));
  const section=screen.getByRole('region',{name:'شاشة للّمة… والأسرار بالجوال'});
  expect(section).toHaveTextContent('رمز الربط');
  expect(section).toHaveTextContent('لا تعكس شاشة تحكم المضيف كاملة');
  expect(section).toHaveTextContent('تعتمد على المتصفح والجهاز');
  expect(screen.queryByRole('button',{name:'أدخل رمز الغرفة'})).toBeNull();
});

it('keeps game details collapsed and opens the selected current guide, respecting disabled guides',()=>{
  const actions=props(),games=actions.games.map(game=>game.engine==='guess'?{...game,settings:{...game.settings,guideEnabled:false}}:game);
  const {container}=render(<PlatformRules {...actions} games={games}/>);
  expect(container.querySelectorAll('.srules-games details[open]')).toHaveLength(0);
  const letters=Array.from(container.querySelectorAll('.srules-games details')).find(el=>el.textContent?.includes('حروف وألوف'))!;
  letters.setAttribute('open','');
  fireEvent.click(screen.getByRole('button',{name:'مشاهدة شرح حروف وألوف'}));
  expect(actions.onGuide).toHaveBeenCalledWith(games.find(game=>game.engine==='letters'));
  expect(screen.queryByRole('button',{name:'مشاهدة شرح تحدي الصور',hidden:true})).toBeNull();
});

it('supports native escape dismissal and restores the opener focus on unmount',()=>{
  const actions=props(),button=document.createElement('button');document.body.append(button);button.focus();
  const {unmount}=render(<PlatformRules {...actions}/>);
  fireEvent(screen.getByRole('dialog'),new Event('cancel',{cancelable:true}));
  expect(actions.onClose).toHaveBeenCalledTimes(1);
  unmount();expect(document.activeElement).toBe(button);button.remove();
});
