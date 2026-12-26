import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import type {ReactNode} from 'react';
import Platform from './Platform';
import {projectPublicCatalog} from '@/lib/public-catalog';
import {seedData} from '@/lib/seed';
const {fetchJson,navigate}=vi.hoisted(()=>({fetchJson:vi.fn(),navigate:vi.fn()}));
vi.mock('@/lib/client-api',()=>({fetchJson,postJson:vi.fn()}));
vi.mock('@/lib/game-saves',()=>({setGameSaveAccount:vi.fn(),flushGameSaves:vi.fn()}));
vi.mock('@tanstack/react-router',()=>({useNavigate:()=>navigate,useRouterState:()=> '/',Link:({children}:{children:ReactNode})=><span>{children}</span>}));
vi.mock('./AudioScene',()=>({default:()=>null}));
vi.mock('./GameDisplayControls',()=>({default:()=>null}));
vi.mock('./SiteFooter',()=>({default:()=>null}));
vi.mock('./PlayerNavigation',()=>({PlayerMenu:()=>null,PlayerSessions:()=>null}));
vi.mock('./PlayAccessGuard',()=>({default:({children}:{children:ReactNode})=><>{children}</>,usePlayAccess:()=>null}));
vi.mock('./games/LocalGameBank',()=>({default:()=> <h1>شاشة اللعبة للاختبار</h1>}));
vi.mock('./AccountPanel',()=>({default:()=> <h1>الدخول للاختبار</h1>}));
beforeEach(()=>{location.hash='';sessionStorage.clear();localStorage.clear();fetchJson.mockReset();});
afterEach(()=>{cleanup();location.hash='';});
describe('play while public HTML hydrates',()=>{
  it('waits for identity when arriving from a game introduction link',()=>{
    location.hash='#game/letters';fetchJson.mockImplementation(()=>new Promise(()=>{}));
    render(<Platform initialCatalog={projectPublicCatalog(seedData)}/>);
    expect(screen.getByRole('status').textContent).toContain('لحظة ونبدأ');
    expect(screen.queryByRole('heading',{name:'الدخول للاختبار'})).toBeNull();
  });
  it('resolves the real account before starting, instead of sending an already signed-in player to login',async()=>{
    fetchJson.mockImplementationOnce(()=>new Promise(()=>{})).mockResolvedValueOnce({user:{id:'player-1',name:'لاعب'},data:seedData,questionCount:1,canAdmin:false});
    render(<Platform initialCatalog={projectPublicCatalog(seedData)}/>);
    fireEvent.click(screen.getAllByRole('button',{name:'يلا نلعب'})[0]);
    await screen.findByRole('heading',{name:'شاشة اللعبة للاختبار'},{timeout:5000});
    expect(location.hash).toBe('#game/letters');
    expect(sessionStorage.getItem('samar-login-return')).toBeNull();
  });
  it('sends a verified guest to login with the chosen game preserved',async()=>{
    fetchJson.mockImplementationOnce(()=>new Promise(()=>{})).mockResolvedValueOnce({user:null,data:seedData,questionCount:1,canAdmin:false});
    render(<Platform initialCatalog={projectPublicCatalog(seedData)}/>);
    fireEvent.click(screen.getAllByRole('button',{name:'يلا نلعب'})[0]);
    await screen.findByRole('heading',{name:'الدخول للاختبار'},{timeout:5000});
    expect(sessionStorage.getItem('samar-login-return')).toBe('game/letters');
  });
  it('does not treat an account lookup failure as logged-out or grant access from public HTML',async()=>{
    fetchJson.mockImplementationOnce(()=>new Promise(()=>{})).mockRejectedValueOnce(new Error('temporary'));
    render(<Platform initialCatalog={projectPublicCatalog(seedData)}/>);
    fireEvent.click(screen.getAllByRole('button',{name:'يلا نلعب'})[0]);
    await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('تعذّر تحديث العرض'));
    expect(location.hash).toBe('');expect(screen.queryByRole('heading',{name:'شاشة اللعبة للاختبار'})).toBeNull();
  });
});

it('keeps the home announcement visible when its link opens the games section',()=>{
  location.hash='#games';fetchJson.mockImplementation(()=>new Promise(()=>{}));
  const data={...seedData,settings:{...seedData.settings,announcement:{enabled:true,message:'إعلان تجريبي',couponCode:'',buttonLabel:'شوف الألعاب',href:'/#games',theme:'purple' as const,placement:'home' as const,dismissible:true,startsAt:'',endsAt:''}}};
  render(<Platform initialCatalog={projectPublicCatalog(data)}/>);
  expect(screen.getByRole('complementary',{name:'إعلان سمرة'})).toHaveTextContent('إعلان تجريبي');
  expect(screen.getByRole('button',{name:'أول مرة؟'})).toBeVisible();
});
