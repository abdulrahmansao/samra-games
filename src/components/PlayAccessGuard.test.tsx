import {cleanup,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import PlayAccessGuard from './PlayAccessGuard';
import {fetchJson} from '@/lib/client-api';
import type {SubscriptionEntitlement} from '@/lib/subscription-types';

vi.mock('@/lib/client-api',()=>({fetchJson:vi.fn()}));
afterEach(()=>{cleanup();vi.resetAllMocks();});
const expired={authenticated:true,active:false,admin:false,access:'none',trialAvailable:false,trialUsed:true,expiresAt:null,trialGames:{jarimah:{used:3,limit:3,remaining:0}}} as SubscriptionEntitlement;
function show(entitlement:SubscriptionEntitlement,allowSavedResume=false,gameKind:'jarimah'|'guess'='jarimah'){
  vi.mocked(fetchJson).mockResolvedValue({entitlement});
  render(<PlayAccessGuard canAdmin={false} gameKind={gameKind} allowSavedResume={allowSavedResume} onPlans={()=>{}}><div>مباراة محفوظة</div></PlayAccessGuard>);
}
describe('controlled shared-night resume entry',()=>{
  it('allows an authenticated expired account to reach its server-controlled saved match',async()=>{
    show(expired,true);
    expect(await screen.findByText('مباراة محفوظة')).toBeVisible();
  });
  it('continues blocking new starts after the trial expires',async()=>{
    show(expired);
    expect(await screen.findByText('انتهت مدة باقتك')).toBeVisible();
    expect(screen.queryByText('مباراة محفوظة')).toBeNull();
  });
  it('does not extend saved-match access to another game or an unauthenticated viewer',async()=>{
    show(expired,true,'guess');
    expect(await screen.findByText('انتهت مدة باقتك')).toBeVisible();
    cleanup();
    show({...expired,authenticated:false},true);
    expect(await screen.findByText('انتهت مدة باقتك')).toBeVisible();
    expect(screen.queryByText('مباراة محفوظة')).toBeNull();
  });
  it('allows resuming the third match while blocking a fourth start',async()=>{
    const exhausted={...expired,active:true,access:'trial' as const};
    show(exhausted,true);
    expect(await screen.findByText('مباراة محفوظة')).toBeVisible();
    cleanup();
    show(exhausted);
    expect(await screen.findByRole('button',{name:'ترقية الباقة'})).toBeVisible();
    expect(screen.queryByText('مباراة محفوظة')).toBeNull();
  });
});
