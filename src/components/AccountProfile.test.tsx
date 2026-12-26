import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import AccountProfile from './AccountProfile';
import {PLAYER_GAME_NAMES,type PlayerStats} from '@/lib/player-stats';
import type {RoomKind} from '@/lib/room-types';

const profile={user:{id:'p',name:'لاعب سمرة'},profile:{name:'لاعب سمرة',email:'player@example.test',emailVerified:false,hasPassword:true,createdAt:'2026-01-01'},sessions:[],verification:{enabled:false,message:''},otpContent:{}};
const stats:PlayerStats={games:(Object.keys(PLAYER_GAME_NAMES) as RoomKind[]).map(kind=>({kind,played:kind==='letters'?1:0,completed:kind==='letters'?1:0,wins:kind==='letters'?1:0,draws:0,hosted:0,correctAnswers:null,answerAttempts:null})),totals:{played:1,completed:1,wins:1,draws:0,hosted:0,correctAnswers:null,gamesPlayed:1},recent:[{code:'123456',kind:'letters',title:'لمّة الخميس',updatedAt:'2026-01-01',outcome:'win'}],truncated:false,limit:100};
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe('private player dashboard',()=>{
  it('shows the signed-in player subscription expiry in their profile',async()=>{
    vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path==='/api/subscriptions'?{entitlement:{active:true,expiresAt:Date.now()+86400000}}:path.includes('view=stats')?stats:profile)));
    render(<AccountProfile onExit={vi.fn()} onUpdated={vi.fn()}/>);
    expect(await screen.findByRole('timer')).toBeVisible();
    expect(screen.getByText('بتوقيت السعودية')).toBeVisible();
  });
  it('labels the saved-session scope, keeps unavailable answers unknown and preserves account settings',async()=>{
    vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.includes('view=stats')?stats:profile)));
    render(<AccountProfile onExit={vi.fn()} onUpdated={vi.fn()}/>);
    await screen.findByRole('heading',{name:'إحصاءات جلساتك المحفوظة'});
    const letters=screen.getByRole('heading',{name:'حروف وألوف'}).closest('article')!;
    expect(within(letters).getByText('—')).toBeVisible();
    expect(screen.getByText(/حذف الجلسة يزيلها من هذه اللوحة/)).toBeVisible();
    expect(screen.getByRole('link',{name:/لمّة الخميس/})).toHaveAttribute('href','/sessions/123456');
    fireEvent.click(screen.getByRole('button',{name:'إعدادات الحساب'}));
    expect(screen.getByRole('textbox',{name:'اسم اللاعب'})).toHaveValue('لاعب سمرة');
    expect(screen.getByRole('heading',{name:'كلمة المرور'})).toBeVisible();
  });
  it('keeps settings usable if statistics fail and lets the player retry statistics',async()=>{
    let failures=true;
    vi.stubGlobal('fetch',vi.fn(async(path:string)=>path.includes('view=stats')&&failures?Response.json({error:'تعذّر تحميل الإحصاءات.'},{status:503}):Response.json(path.includes('view=stats')?stats:profile)));
    render(<AccountProfile onExit={vi.fn()} onUpdated={vi.fn()}/>);
    await screen.findByRole('alert');
    expect(screen.getByRole('button',{name:'إعدادات الحساب'})).toBeEnabled();
    failures=false;fireEvent.click(screen.getByRole('button',{name:'إعادة تحميل الإحصاءات'}));
    await screen.findByRole('heading',{name:'إحصاءات جلساتك المحفوظة'});
  });
});
