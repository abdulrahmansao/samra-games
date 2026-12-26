import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {TeamQuizScreen} from './TeamQuizView';
import {actTeamQuiz,initializeTeamQuiz,viewTeamQuiz} from '@/lib/quiz-room';
import {publicScreen} from '@/lib/public-screen';
import {seedData} from '@/lib/seed';
import type {RoomActor} from '@/lib/room-types';

vi.mock('@/hooks/use-game-audio',()=>({useGameAudio:()=>vi.fn()}));
vi.mock('../RoomInvite',()=>({default:()=>null}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const host:RoomActor={id:'_host',host:true},player:RoomActor={id:'one',host:false},secret='إجابة خاصة لا تُبث';
function prepared(){
  let s=initializeTeamQuiz(seedData.games.find(game=>game.engine==='quiz')!,{mode:'phone'},seedData);
  s.players=[{id:'one',name:'أمل'},{id:'two',name:'سارة'}];s.assignments={one:'t1',two:'t2'};
  s=actTeamQuiz(s,host,'start');s=actTeamQuiz(s,player,'reserve',{slotId:s.slots.find(slot=>slot.status==='open')!.id});
  const item=s.bank.find(row=>row.id===s.active!.itemId)!;item.answer=secret;item.options=[];item.charade=false;
  return s;
}
function opened(){return actTeamQuiz(prepared(),player,'open');}
function connection(state=opened(),actor=host){return {room:{code:'123456',kind:'quiz' as const,host:actor.host,playerId:actor.id,revision:1,turnKey:'question',updatedAt:'',view:viewTeamQuiz(state,actor)},loading:false,error:'',busy:false,act:vi.fn(),refresh:vi.fn()};}

describe('quiz private answer peek',()=>{
  it('projects a private answer only to the host after opening while the public screen stays secret',()=>{
    const closed=prepared();expect(viewTeamQuiz(closed,host).active?.hostSolution).toBeNull();
    const state=actTeamQuiz(closed,player,'open');
    expect(viewTeamQuiz(state,host).active?.hostSolution).toBe(secret);
    const own=viewTeamQuiz(state,player);expect(own.active?.hostSolution).toBeNull();expect(own.active?.solution).toBeNull();
    expect(JSON.stringify(own)).not.toContain(secret);expect(JSON.stringify(publicScreen('123456','quiz',state))).not.toContain(secret);
  });
  it('shows a prominent optional peek without a shared reveal action and hides it for presentation',()=>{
    const room=connection();render(<TeamQuizScreen code="123456" onExit={vi.fn()} connection={room}/>);
    const peek=screen.getByRole('button',{name:'إظهار الجواب لي فقط'});
    expect(screen.queryByText(secret)).toBeNull();fireEvent.click(peek);
    expect(screen.getByText(secret)).toBeVisible();expect(room.act).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'شاشة العرض'}));expect(screen.queryByText(secret)).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'لوحة المضيف'}));expect(screen.queryByText(secret)).toBeNull();
    expect(screen.getByRole('button',{name:'إظهار الجواب لي فقط'})).toHaveAttribute('aria-expanded','false');
  });
  it('never renders the host answer control for a participant',()=>{
    render(<TeamQuizScreen code="123456" onExit={vi.fn()} connection={connection(opened(),player)}/>);
    expect(screen.queryByRole('button',{name:'إظهار الجواب لي فقط'})).toBeNull();expect(screen.queryByText(secret)).toBeNull();
  });
});
