/** Campaign dates are calendar days in Saudi Arabia, regardless of the editor's device. */
export function campaignCalendarDate(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value));
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}

export function campaignDateEndsAt(value: string, originalEndsAt: number | null = null): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('اختر تاريخ انتهاء صحيحًا.');
  if (originalEndsAt !== null && campaignCalendarDate(originalEndsAt) === value) return originalEndsAt;
  const endsAt = Date.parse(value + 'T23:59:59.999+03:00');
  if (!Number.isSafeInteger(endsAt) || campaignCalendarDate(endsAt) !== value) throw new Error('اختر تاريخ انتهاء صحيحًا.');
  return endsAt;
}
