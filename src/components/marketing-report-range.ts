export function marketingDateRange(from: string, to: string) {
  const start = from ? new Date(from + 'T00:00:00').getTime() : undefined;
  const endDate = to ? new Date(to + 'T00:00:00') : null;
  if (endDate) endDate.setDate(endDate.getDate() + 1);
  const now = Date.now();
  const end = endDate ? Math.min(endDate.getTime(), now) : undefined;
  if ((start !== undefined && (!Number.isFinite(start) || start < 0 || start >= (end ?? now))) || (end !== undefined && (!Number.isFinite(end) || end <= 0))) {
    throw new Error('اختر فترة صحيحة تبدأ قبل اليوم أو الوقت الحالي.');
  }
  return { from: start, to: end };
}
