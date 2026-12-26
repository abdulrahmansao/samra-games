/** Readable campaign paths; the private capability stays out of requests and referrers. */
export function marketingReportUrl(slug: string, token: string, origin: string): string {
  if (!/^[a-z0-9][a-z0-9_-]{1,79}$/.test(slug) || !/^[0-9a-f]{64}$/.test(token)) {
    throw new Error('تعذّر تجهيز رابط التقرير. حدّث الحملة وأعد المحاولة.');
  }
  const url = new URL('/partners/' + encodeURIComponent(slug), origin);
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('عنوان الموقع غير صالح.');
  url.hash = new URLSearchParams({ access: token }).toString();
  return url.href;
}
