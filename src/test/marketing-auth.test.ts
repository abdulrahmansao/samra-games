import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ principal: vi.fn(), bind: vi.fn() }));
vi.mock('@/lib/accounts', () => ({ getPrincipal: mocks.principal }));
vi.mock('@/server/marketing-attribution', () => ({ bindMarketingAccount: mocks.bind }));
import { attachMarketingAttribution } from '@/server/marketing-auth';

const token = 'a'.repeat(64);
const request = () => new Request('https://samra.test/api/account', { method: 'POST', headers: { cookie: 'samra_ref=referral; samar_player=' + 'b'.repeat(64) } });
const response = () => new Response(JSON.stringify({ user: { id: 'response-is-not-authority' } }), { headers: { 'set-cookie': `samar_player=${token}; Path=/; HttpOnly; Secure` } });

describe('marketing after authentication', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.principal.mockResolvedValue({ id: 'validated-account' }); mocks.bind.mockResolvedValue(undefined); });
  it('binds only the server-validated newly issued session to the original referral', async () => {
    const req = request(), res = response();
    expect(await attachMarketingAttribution(req, res)).toBe(res);
    expect(mocks.principal).toHaveBeenCalledTimes(1);
    expect(mocks.principal.mock.calls[0][0].headers.get('cookie')).toBe(`samar_player=${token}`);
    expect(mocks.bind).toHaveBeenCalledWith(req, 'validated-account');
  });
  it('does not run on ordinary login without referral, rejected login or responses without a session', async () => {
    await attachMarketingAttribution(new Request('https://samra.test/api/account'), response());
    await attachMarketingAttribution(request(), new Response('', { status: 401 }));
    await attachMarketingAttribution(request(), new Response('{}'));
    expect(mocks.principal).not.toHaveBeenCalled(); expect(mocks.bind).not.toHaveBeenCalled();
  });
  it('does not trust a user ID in the response when the issued session is invalid', async () => {
    mocks.principal.mockResolvedValue(null);
    await attachMarketingAttribution(request(), response());
    expect(mocks.bind).not.toHaveBeenCalled();
  });
  it('leaves successful authentication intact if marketing is temporarily unavailable', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.bind.mockRejectedValue(new Error('database unavailable'));
    const res = response();
    expect(await attachMarketingAttribution(request(), res)).toBe(res);
    expect(warning).toHaveBeenCalledWith('Marketing account attribution deferred.');
    warning.mockRestore();
  });
});
