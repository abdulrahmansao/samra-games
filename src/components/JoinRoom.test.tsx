import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {JoinRoom,RoomRoute} from './JoinRoom';
import {MATCH_BEAT_EVENT} from '@/lib/match-motion';
const {fetchRoom,navigate}=vi.hoisted(()=>({fetchRoom:vi.fn(),navigate:vi.fn()}));
vi.mock('@/lib/room-client',()=>({fetchRoom,joinRoom:vi.fn()}));
vi.mock('@tanstack/react-router',()=>({useNavigate:()=>navigate}));
vi.mock('./games/GuessView',()=>({default:()=> <h2>نتيجة تحدي الصور</h2>}));
vi.mock('./GameOpening',()=>({default:()=>null,MatchPulse:({beat}:any)=><span data-testid="match-pulse">{beat}</span>}));
beforeEach(()=>{fetchRoom.mockReset();navigate.mockReset();});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const envelope=(phase='finished')=>({code:'123456',kind:'guess',host:false,view:{phase}});
describe('room recovery and finished guest account prompt',()=>{
 it('retries a failed initial room request without losing the existing seat or joining again',async()=>{
  fetchRoom.mockRejectedValueOnce(new Error('تعذّر الاتصال')).mockResolvedValueOnce(envelope());
  render(<RoomRoute code="123456" onExit={()=>{}}/>);
  await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'إعادة الاتصال'}));
  await screen.findByText('نتيجة تحدي الصور');expect(fetchRoom).toHaveBeenCalledTimes(2);expect(navigate).not.toHaveBeenCalled();
 });
 it('offers a finished guest signup or login while keeping the game result visible',async()=>{
  fetchRoom.mockResolvedValue(envelope());const account=vi.fn();
  render(<RoomRoute code="123456" guest onAccount={account} onExit={()=>{}}/>);
  await screen.findByText('نتيجة تحدي الصور');
  fireEvent.click(screen.getByRole('button',{name:'إنشاء حساب وحفظ جلستي'}));expect(account).toHaveBeenCalledWith('register');
  fireEvent.click(screen.getByRole('button',{name:'عندي حساب'}));expect(account).toHaveBeenCalledWith('login');
  fireEvent.click(screen.getByRole('button',{name:'لاحقًا، متابعة نتيجة اللعبة'}));expect(screen.queryByText('خلّ لجلستك مكان في حسابك')).toBeNull();
 });
 it('shows the prompt on finish even with reduced motion and removes it on rematch',async()=>{
  fetchRoom.mockResolvedValue(envelope('playing'));
  vi.spyOn(window,'matchMedia').mockReturnValue({matches:true} as MediaQueryList);
  render(<RoomRoute code="123456" guest onAccount={()=>{}} onExit={()=>{}}/>);
  await screen.findByText('نتيجة تحدي الصور');expect(screen.queryByText('خلّ لجلستك مكان في حسابك')).toBeNull();
  fireEvent(window,new CustomEvent(MATCH_BEAT_EVENT,{detail:{code:'123456',beat:'finish'}}));
  expect(screen.getByText('خلّ لجلستك مكان في حسابك')).toBeVisible();
  expect(screen.queryByTestId('match-pulse')).toBeNull();
  fireEvent(window,new CustomEvent(MATCH_BEAT_EVENT,{detail:{code:'123456',beat:'rematch'}}));
  expect(screen.queryByText('خلّ لجلستك مكان في حسابك')).toBeNull();
 });
 it('shows a finish celebration without replacing the result or reacting to another room',async()=>{
  fetchRoom.mockResolvedValue(envelope('playing'));
  vi.spyOn(window,'matchMedia').mockReturnValue({matches:false} as MediaQueryList);
  vi.spyOn(document,'hidden','get').mockReturnValue(false);
  render(<RoomRoute code="123456" onExit={()=>{}}/>);
  await screen.findByText('نتيجة تحدي الصور');
  fireEvent(window,new CustomEvent(MATCH_BEAT_EVENT,{detail:{code:'654321',beat:'finish'}}));
  expect(screen.queryByTestId('match-pulse')).toBeNull();
  fireEvent(window,new CustomEvent(MATCH_BEAT_EVENT,{detail:{code:'123456',beat:'finish'}}));
  expect(screen.getByTestId('match-pulse')).toHaveTextContent('finish');
  expect(screen.getByText('نتيجة تحدي الصور')).toBeVisible();
 });
 it('lets a TV open a six-digit session without creating a named player seat',()=>{
  render(<JoinRoom initialCode="123456" onExit={()=>{}}/>);
  expect(screen.getByRole('button',{name:'انضم للغرفة'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'فتح الجلسة على التلفزيون'}));
  expect(navigate).toHaveBeenCalledWith({to:'/screen/$code',params:{code:'123456'},hash:''});
 });
});
