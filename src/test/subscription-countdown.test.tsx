import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SubscriptionCountdown from '@/components/SubscriptionCountdown';

const serverNow=1_794_500_000_000;
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(serverNow+3600000);});
afterEach(()=>{cleanup();vi.useRealTimers();});
describe('server-owned subscription duration',()=>{
  it('uses the server clock despite a fast device, updates seconds and stops at zero',async()=>{
    const expiresAt=serverNow+2000;
    render(<SubscriptionCountdown expiresAt={expiresAt} serverNow={serverNow}/>);
    expect(within(screen.getByRole('timer')).getByText('٠٢')).toBeVisible();
    expect(screen.getByText('بتوقيت السعودية')).toBeVisible();
    expect(document.querySelector('time')).toHaveAttribute('dateTime',new Date(expiresAt).toISOString());
    await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});
    expect(within(screen.getByRole('timer')).getByText('٠١')).toBeVisible();
    await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
    expect(screen.getByRole('heading',{name:'انتهت مدة باقتك'})).toBeVisible();
    expect(screen.queryByRole('timer')).toBeNull();
  });
  it('does not restart the duration when the view remounts and cleans up its timer',()=>{
    const first=render(<SubscriptionCountdown expiresAt={serverNow+86400000} serverNow={serverNow}/>);
    first.unmount();expect(vi.getTimerCount()).toBe(0);
    render(<SubscriptionCountdown expiresAt={serverNow+86400000} serverNow={serverNow+86400000}/>);
    expect(screen.getByRole('heading',{name:'انتهت مدة باقتك'})).toBeVisible();
  });
});
