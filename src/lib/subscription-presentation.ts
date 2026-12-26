/** Display the configured duration without assuming a day or month plan length. */
export function subscriptionDuration(totalMinutes: number): string {
  if (!Number.isSafeInteger(totalMinutes) || totalMinutes <= 0) return 'مدة غير متاحة';
  const parts: string[] = [];
  const amount = (value: number, one: string, two: string, plural: string, singular: string) => {
    if (!value) return;
    parts.push(value === 1 ? one : value === 2 ? two : `${value.toLocaleString('ar-SA')} ${value <= 10 ? plural : singular}`);
  };
  amount(Math.floor(totalMinutes / 1440), 'يوم', 'يومان', 'أيام', 'يومًا');
  amount(Math.floor(totalMinutes % 1440 / 60), 'ساعة', 'ساعتان', 'ساعات', 'ساعة');
  amount(totalMinutes % 60, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة');
  return parts.join(' و');
}
