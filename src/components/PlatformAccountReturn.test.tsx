import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import Platform from './Platform';
import {seedData} from '@/lib/seed';
const {fetchJson,linkGuestRoom,navigate}=vi.hoisted(()=>({fetchJson:vi.fn(),linkGuestRoom:vi.fn(),navigate:vi.fn()}));
vi.mock('@/lib/client-api',()=>({fetchJson,postJson:vi.fn()}));
vi.mock('@/lib/claim-client',()=>({linkGuestRoom}));
vi.mock('@/lib/game-saves',()=>({setGameSaveAccount:vi.fn(),flushGameSaves:vi.fn()}));
vi.mock('@tanstack/react-router',()=>({useNavigate:()=>navigate,useRouterState:()=>'/'}));
vi.mock('./AudioScene',()=>({default:()=>null}));
vi.mock('./GameDisplayControls',()=>({default:()=>null}));
vi.mock('./SiteFooter',()=>({default:()=>null}));
vi.mock('./PlayerNavigation',()=>({PlayerMenu:()=>null,PlayerSessions:()=> <h1>ربط جلسات الضيف</h1>}));
vi.mock('./AccountPanel',()=>({default:({onSuccess}:{onSuccess:()=>void})=><button onClick={()=>void onSuccess()}>إكمال الدخول للاختبار</button>}));
const response=(user:unknown)=>({user,data:seedData,questionCount:0,canAdmin:false});
beforeEach(()=>{sessionStorage.clear();localStorage.clear();location.hash='#login';fetchJson.mockReset();linkGuestRoom.mockReset();navigate.mockReset();});
afterEach(()=>{cleanup();location.hash='';});
function intent(expiresAt=Date.now()+60000){sessionStorage.setItem('samar-login-return','room/123456');sessionStorage.setItem('samar-link-finished-room',JSON.stringify({code:'123456',expiresAt}));}
async function login(){render(<Platform/>);fireEvent.click(await screen.findByRole('button',{name:'إكمال الدخول للاختبار'}));}
describe('account return from finished guest match',()=>{
 it('claims the explicit guest seat using the refreshed account before returning to the room',async()=>{
  intent();fetchJson.mockResolvedValueOnce(response(null)).mockResolvedValueOnce(response({id:'account-1',name:'أمل'}));linkGuestRoom.mockResolvedValue({count:1});
  await login();await waitFor(()=>expect(linkGuestRoom).toHaveBeenCalledWith('123456','account-1'));
  await waitFor(()=>expect(navigate).toHaveBeenCalledWith({to:'/sessions/$code',params:{code:'123456'},hash:''}));
  expect(sessionStorage.getItem('samar-link-finished-room')).toBeNull();
 });
 it('opens the manual linker if claiming fails instead of entering an unauthorized room',async()=>{
  intent();fetchJson.mockResolvedValueOnce(response(null)).mockResolvedValueOnce(response({id:'account-1',name:'أمل'}));linkGuestRoom.mockRejectedValue(new Error('offline'));
  await login();await screen.findByRole('heading',{name:'ربط جلسات الضيف'});
  expect(navigate).not.toHaveBeenCalled();expect(location.hash).toBe('#sessions');
 });
 it('preserves the consent and return destination when the account refresh fails',async()=>{
  intent();fetchJson.mockResolvedValueOnce(response(null)).mockRejectedValueOnce(new Error('temporary failure'));
  await login();await screen.findByText('temporary failure');
  expect(linkGuestRoom).not.toHaveBeenCalled();expect(sessionStorage.getItem('samar-login-return')).toBe('room/123456');
  expect(sessionStorage.getItem('samar-link-finished-room')).not.toBeNull();
 });
 it('offers manual linking after an expired consent without automatically claiming',async()=>{
  intent(Date.now()-1000);fetchJson.mockResolvedValueOnce(response(null)).mockResolvedValueOnce(response({id:'account-1',name:'أمل'}));
  await login();await screen.findByRole('heading',{name:'ربط جلسات الضيف'});expect(linkGuestRoom).not.toHaveBeenCalled();
 });
});
