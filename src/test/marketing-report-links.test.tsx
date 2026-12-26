import { StrictMode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import PartnerDashboard from '@/components/PartnerDashboard';
import { marketingReportUrl } from '@/lib/marketing-links';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });

it('builds a readable link on the current domain with the private token only in its fragment', () => {
  const token = 'a'.repeat(64);
  const url = new URL(marketingReportUrl('abu-saad', token, 'https://samra.example'));
  expect(url.pathname).toBe('/partners/abu-saad');
  expect(url.origin).toBe('https://samra.example');
  expect(url.search).toBe('');
  expect(new URLSearchParams(url.hash.slice(1)).get('access')).toBe(token);
  expect(() => marketingReportUrl('../outside', token, url.origin)).toThrow();
  expect(() => marketingReportUrl('abu-saad', 'broken', url.origin)).toThrow();
});

it('exchanges a named report link once, removes its fragment, and reads only that named report', async () => {
  const token = 'b'.repeat(64);
  window.history.replaceState(null, '', '/partners/abu-saad#access=' + token);
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    expect(window.location.hash).toBe('');
    expect(String(url)).not.toContain(token);
    if (init?.method === 'POST') {
      expect(JSON.parse(String(init.body))).toEqual({ action: 'exchange', slug: 'abu-saad', token });
      return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
    }
    expect(new URL(String(url), window.location.origin).searchParams.get('slug')).toBe('abu-saad');
    return new Response(JSON.stringify({ error: 'رابط التقرير غير صالح أو انتهت صلاحيته.' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetch);
  await act(async () => { render(<StrictMode><PartnerDashboard campaignSlug="abu-saad" /></StrictMode>); });
  await screen.findByRole('alert');
  expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  expect(write).not.toHaveBeenCalled();
  expect(screen.queryByText('مرات فتح الرابط')).toBeNull();
});
