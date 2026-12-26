import { describe, expect, it } from 'vitest';
import { campaignCalendarDate, campaignDateEndsAt } from '@/components/marketing-campaign-date';

describe('campaign calendar dates', () => {
  it('interprets date-only expiry as the end of a Saudi day', () => {
    expect(campaignDateEndsAt('2026-12-31')).toBe(Date.parse('2026-12-31T20:59:59.999Z'));
    expect(campaignCalendarDate(Date.parse('2026-12-31T22:00:00Z'))).toBe('2027-01-01');
  });
  it('preserves the exact saved time when the date was not changed', () => {
    const original = Date.parse('2025-01-31T06:47:12.345Z');
    expect(campaignDateEndsAt('2025-01-31', original)).toBe(original);
    expect(campaignDateEndsAt('2025-02-01', original)).toBe(Date.parse('2025-02-01T20:59:59.999Z'));
  });
  it('rejects impossible and malformed dates instead of rolling them into another month', () => {
    for (const date of ['', '2026-02-30', '2026-13-01', '12/31/2026', '2026-1-1']) {
      expect(() => campaignDateEndsAt(date)).toThrow('اختر تاريخ انتهاء صحيحًا.');
    }
    expect(campaignCalendarDate(null)).toBe('');
  });
});
