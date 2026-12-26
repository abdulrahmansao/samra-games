export const HIVE_POWER_IDS = ['swap', 'block', 'friend', 'trap', 'secondTry', 'shield', 'eliminate'] as const;
export type HivePowerId = typeof HIVE_POWER_IDS[number];
export const HIVE_POWER_LIMIT = 2;

export const hivePowerChoices: ReadonlyArray<{
  id: HivePowerId;
  name: string;
  timing: 'قبل السؤال' | 'أثناء السؤال';
  description: string;
}> = [
  {id: 'swap', name: 'تبديل اللون', timing: 'قبل السؤال', description: 'اختر خلية يملكها خصم. تتحوّل إلى لون فريقك وينتهي دورك.'},
  {id: 'block', name: 'تعطيل الخلية', timing: 'قبل السؤال', description: 'أزل لون الخصم من إحدى خلاياه. تعود الخلية متاحة للجميع وينتهي دورك.'},
  {id: 'trap', name: 'فخ', timing: 'أثناء السؤال', description: 'وجّه السؤال إلى فريق منافس. إن أجاب صح يكسب الخلية ونقاطها، وإن أخطأ أو انتهى وقته يخسر قيمة السؤال.'},
  {id: 'shield', name: 'درع الخلية', timing: 'قبل السؤال', description: 'احمِ خلية يملكها فريقك. يصدّ الدرع محاولة واحدة لتبديل لونها أو تعطيلها، وتواصل أنت دورك.'},
  {id: 'secondTry', name: 'إجابتين', timing: 'أثناء السؤال', description: 'فعّل البطاقة قبل إجابتك. إذا أخطأت، جرّب جوابًا مختلفًا قبل انتهاء الوقت نفسه.'},
  {id: 'eliminate', name: 'حذف خيارين', timing: 'أثناء السؤال', description: 'احذف إجابتين خاطئتين من سؤال فيه أربعة خيارات أو أكثر، ثم اختر من الإجابات المتبقية.'},
  {id: 'friend', name: 'اتصال بصديق', timing: 'أثناء السؤال', description: 'حين يكون حق الإجابة لفريقك، استشر صديقًا. تُضاف دقيقة كاملة إلى الوقت المتبقي.'},
];

export function isHivePower(value: unknown): value is HivePowerId {
  return HIVE_POWER_IDS.some(id => id === value);
}

export function selectHivePowers(value: unknown, allowed: readonly HivePowerId[] = HIVE_POWER_IDS, limit = HIVE_POWER_LIMIT): HivePowerId[] {
  if (!Number.isInteger(limit) || limit < 0 || limit > HIVE_POWER_IDS.length) throw new Error('راجع عدد بطاقات المساعدة.');
  if (!Array.isArray(value) || value.length > limit) throw new Error(limit===0?'بطاقات المساعدة معطّلة لهذه الجلسة.':'اختر '+limit.toLocaleString('ar-SA')+' بطاقات على الأكثر لكل فريق.');
  const selected: HivePowerId[] = [];
  for (const id of value) {
    if (!isHivePower(id) || !allowed.includes(id)) throw new Error('هذه البطاقة غير متاحة في هذه اللعبة.');
    if (selected.includes(id)) throw new Error('لا يمكن اختيار البطاقة نفسها مرتين.');
    selected.push(id);
  }
  return selected;
}

export function toggleHivePower(selected: readonly HivePowerId[], id: HivePowerId, limit = HIVE_POWER_LIMIT): HivePowerId[] {
  if (selected.includes(id)) return selected.filter(choice => choice !== id);
  if (selected.length >= limit) return [...selected];
  return [...selected, id];
}

type UsePower = {
  power: unknown;
  team: number;
  selected: readonly HivePowerId[];
  used: readonly HivePowerId[];
  phase: 'board' | 'question';
  targetOwner?: number | null;
  targetTeam?: number;
  shielded?: boolean;
  canEliminate?: boolean;
  trapped?: boolean;
  deadline?: number | null;
  now: number;
};

export function applyHivePower({power, team, selected, used, phase, targetOwner, targetTeam, trapped, shielded, canEliminate, deadline, now}: UsePower):
  {type: 'cell'; owner: number | null} | {type: 'time'; deadline: number} | {type: 'redirect'; team: number} | {type:'shield'|'absorb'|'retry'|'eliminate'} {
  if (!isHivePower(power) || !selected.includes(power)) throw new Error('هذه البطاقة ليست ضمن بطاقات الفريق.');
  if (used.includes(power)) throw new Error('استُخدمت هذه البطاقة بالفعل.');
  if (power === 'friend' || power === 'trap' || power === 'eliminate' || power === 'secondTry') {
    if (phase !== 'question' || typeof deadline !== 'number' || !Number.isFinite(deadline) || now >= deadline) {
      throw new Error('تُستخدم هذه البطاقة خلال مهلة الإجابة فقط.');
    }
    if (power === 'secondTry') return {type:'retry'};
    if (power === 'eliminate') {
      if (!canEliminate) throw new Error('يلزم سؤال فيه أربعة خيارات على الأقل وإجابتان خاطئتان يمكن حذفهما.');
      return {type:'eliminate'};
    }
    if (power === 'friend') return {type: 'time', deadline: deadline + 60_000};
    if (trapped) throw new Error('لا يمكن تمرير الفخ مرة أخرى في السؤال نفسه.');
    if (typeof targetTeam !== 'number' || !Number.isInteger(targetTeam) || targetTeam < 0 || targetTeam > 3 || targetTeam === team) {
      throw new Error('اختر فريقًا منافسًا للإجابة عن الفخ.');
    }
    return {type: 'redirect', team: targetTeam};
  }
  if (phase !== 'board') throw new Error('تُستخدم هذه البطاقة قبل فتح السؤال.');
  if (power === 'shield') {
    if (targetOwner !== team || shielded) throw new Error('اختر خلية يملكها فريقك وليس عليها درع.');
    return {type:'shield'};
  }
  if (typeof targetOwner !== 'number' || !Number.isInteger(targetOwner) || targetOwner < 0 || targetOwner > 3 || team === targetOwner) {
    throw new Error('اختر خلية يملكها أحد الفرق المنافسة.');
  }
  if (shielded) return {type:'absorb'};
  return {type: 'cell', owner: power === 'swap' ? team : null};
}
