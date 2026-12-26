import { getPrincipal } from '@/lib/accounts';

/** Marketing is best effort after authentication; it never grants a session or blocks login. */
export async function attachMarketingAttribution(request: Request, response: Response): Promise<Response> {
  if (!response.ok || !/(?:^|;\s*)samra_ref=/.test(request.headers.get('cookie') || '')) return response;
  const session = response.headers.get('set-cookie')?.match(/(?:^|,\s*)samar_player=([0-9a-f]{64})(?:;|$)/)?.[1];
  if (!session) return response;
  try {
    const headers = new Headers(request.headers);
    // Authenticate the newly issued session, never an account ID supplied by a browser.
    headers.set('cookie', 'samar_player=' + session);
    const principal = await getPrincipal(new Request(request.url, { headers }));
    if (principal) {
      const { bindMarketingAccount } = await import('./marketing-attribution');
      await bindMarketingAccount(request, principal.id);
    }
  } catch {
    // The paid/trial order transaction retries attribution from the original referral.
    console.warn('Marketing account attribution deferred.');
  }
  return response;
}
