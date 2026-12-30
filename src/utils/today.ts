import { COMMON_CARDIO, CardioActivityType } from '../data/cardio';
import {
  AppSettings,
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  MealType,
  StrengthSetEntry,
  WaterEntry,
  WaterTap,
  normalizeTime,
} from '../types/fitness';
import { listWaterTaps } from '../services/pendingMerge';
import { computeRecompSummary } from './advancedMetrics';
import { computeTrainingFatigueAndRecovery, computeTrueTdeeInsight } from './crossDomainInsights';
import { localDateString, localTimeString } from './localDate';

export type MainMeal = '早餐' | '午餐' | '晚餐';

const MEAL_SLOTS: { meal: MainMeal; time: string; label: string; missingFrom: string }[] = [
  { meal: '早餐', time: '08:00', label: '早上', missingFrom: '10:00' },
  { meal: '午餐', time: '12:30', label: '中午', missingFrom: '13:00' },
  { meal: '晚餐', time: '18:30', label: '晚上', missingFrom: '14:00' },
];

export const mealSlot = (meal: MealType) => MEAL_SLOTS.find((s) => s.meal === meal);

export interface Records {
  body: BodyMetricEntry[];
  diet: DietEntry[];
  water: WaterEntry[];
  cardio: CardioEntry[];
  strength: StrengthSetEntry[];
}

/** One line on the timeline. `time` is '' when unknown; those go last. */
export type DayItem =
  | { kind: 'weight'; time: string; entry: BodyMetricEntry }
  | { kind: 'meal'; time: string; entry: DietEntry }
  | { kind: 'cardio'; time: string; entry: CardioEntry }
  | { kind: 'strength'; time: string; sets: StrengthSetEntry[] }
  | { kind: 'water'; time: string; taps: WaterTap[] } // drinks with nothing else in between
  | { kind: 'waterRest'; time: ''; ml: number } // part of the total without a time
  | { kind: 'missingMeal'; time: string; meal: MainMeal };

/** Sessions saved by this app carry their start in the id; the sheet has no time column. */
function sessionTime(set: StrengthSetEntry): string {
  const ms = Number(/^ses_(\d{13})$/.exec(set.sessionId)?.[1]);
  if (!ms) return '';
  const saved = new Date(ms);
  return localDateString(saved) === set.date ? localTimeString(saved) : '';
}

/**
 * Main meals this person normally logs, so someone who skips breakfast is not told it is missing.
 * Lunch and dinner until there are a few days to go by.
 */
export function usualMeals(diet: DietEntry[], today: string): MainMeal[] {
  const byDay = new Map<string, Set<MealType>>();
  for (const d of diet) {
    if (d.date >= today) continue;
    byDay.set(d.date, (byDay.get(d.date) ?? new Set()).add(d.mealType));
  }
  const recent = [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14);
  if (recent.length < 3) return ['午餐', '晚餐'];
  return MEAL_SLOTS.map((s) => s.meal).filter(
    (meal) => recent.filter(([, meals]) => meals.has(meal)).length * 2 >= recent.length,
  );
}

/** Everything recorded on a day in time order, plus the usual meals still missing by `now`. */
export function dayItems(records: Records, date: string, today: string, now: string): DayItem[] {
  const on = <T extends { date: string }>(list: T[]) => list.filter((x) => x.date === date);
  const meals = on(records.diet);
  const { taps, otherMl } = listWaterTaps(records.water.find((w) => w.date === date));
  const sessions = new Map<string, StrengthSetEntry[]>();
  for (const s of on(records.strength)) {
    sessions.set(s.sessionId, [...(sessions.get(s.sessionId) ?? []), s]);
  }

  const items: DayItem[] = [
    ...on(records.body).map(
      (entry): DayItem => ({ kind: 'weight', time: normalizeTime(entry.time), entry }),
    ),
    ...meals.map((entry): DayItem => ({ kind: 'meal', time: normalizeTime(entry.time), entry })),
    ...on(records.cardio).map(
      (entry): DayItem => ({ kind: 'cardio', time: normalizeTime(entry.time), entry }),
    ),
    ...[...sessions.values()].map(
      (sets): DayItem => ({ kind: 'strength', time: sessionTime(sets[0]), sets }),
    ),
    ...taps.map((tap): DayItem => ({ kind: 'water', time: tap.time, taps: [tap] })),
    ...usualMeals(records.diet, today)
      .filter((meal) => !meals.some((d) => d.mealType === meal))
      .map((meal) => mealSlot(meal)!)
      .filter((slot) => date < today || now >= slot.missingFrom)
      .map((slot): DayItem => ({ kind: 'missingMeal', time: slot.time, meal: slot.meal })),
  ];
  if (otherMl !== 0) items.push({ kind: 'waterRest', time: '', ml: otherMl });

  const order = (x: DayItem) => x.time || '99:99';
  items.sort((a, b) => order(a).localeCompare(order(b)));

  const merged: DayItem[] = [];
  for (const item of items) {
    const last = merged[merged.length - 1];
    if (item.kind === 'water' && last?.kind === 'water') last.taps.push(...item.taps);
    else merged.push(item);
  }
  return merged;
}

/** Meals to offer as one-tap entries: same kind of meal first, then the most eaten. */
export function frequentMeals(diet: DietEntry[], mealType: MealType, limit = 4): DietEntry[] {
  const groups = new Map<string, { latest: DietEntry; count: number; sameType: boolean }>();
  for (const d of diet) {
    const name = d.foodName.trim();
    if (!name || d.caloriesKcal <= 0) continue;
    const g = groups.get(name);
    groups.set(name, {
      latest: g && g.latest.date >= d.date ? g.latest : d,
      count: (g?.count ?? 0) + 1,
      sameType: (g?.sameType ?? false) || d.mealType === mealType,
    });
  }
  return [...groups.values()]
    .sort(
      (a, b) =>
        Number(b.sameType) - Number(a.sameType) ||
        b.count - a.count ||
        b.latest.date.localeCompare(a.latest.date),
    )
    .slice(0, limit)
    .map((g) => g.latest);
}

/** Types to offer first: the ones done most often, then common ones. */
export function usualCardio(cardio: CardioEntry[], limit: number): CardioActivityType[] {
  const times = new Map<CardioActivityType, number>();
  for (const { activityType: type } of cardio) {
    if (type !== '其他') times.set(type, (times.get(type) ?? 0) + 1);
  }
  const mine = [...times.keys()].sort((a, b) => times.get(b)! - times.get(a)!);
  return [...new Set([...mine, ...COMMON_CARDIO])].slice(0, limit);
}

export function lastCardioOf(
  cardio: CardioEntry[],
  type: CardioActivityType,
): CardioEntry | undefined {
  return cardio
    .filter((c) => c.activityType === type)
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))[0];
}

/** Muscles ready to train again, longest rested first, e.g. "胸、背休息 4 天了". */
export function restedMusclesText(
  strength: StrengthSetEntry[],
  cardio: CardioEntry[],
  today: string,
): string | null {
  const ready = computeTrainingFatigueAndRecovery(strength, cardio, today)
    .recovery.filter((r) => r.status === '建議安排')
    .sort((a, b) => (b.daysSince ?? 0) - (a.daysSince ?? 0))
    .slice(0, 2);
  if (ready.length === 0) return null;
  const days = ready.map((r) => r.daysSince ?? 0);
  const least = Math.min(...days);
  const muscles = ready.map((r) => r.muscle).join('、');
  return `${muscles}休息 ${least} 天${Math.max(...days) > least ? '以上' : '了'}`;
}

export type HintAction =
  | { go: 'weight' | 'water' | 'workout' | 'data' | 'today' }
  | { go: 'meal'; meal?: MainMeal };

export interface Hint {
  text: string;
  button: string;
  action: HintAction;
}

const num = (n: number) => Math.round(n).toLocaleString();

function minutesSince(time: string, now: string): number {
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return min(now) - min(time);
}

/** The one line that says what to do next. What is missing from the records beats the clock. */
export function pickHint(x: {
  isToday: boolean;
  now: string;
  items: DayItem[];
  kcalLeft: number;
  proteinLeft: number;
  waterLeft: number;
  /** Change since the weigh-in before today's. */
  weightChange: { kg: number; sinceYesterday: boolean } | null;
  restedMuscles: string | null;
}): Hint {
  const { now, items } = x;
  const has = (kind: DayItem['kind']) => items.some((i) => i.kind === kind);
  const ate = (meal: MainMeal) => items.some((i) => i.kind === 'meal' && i.entry.mealType === meal);

  if (!x.isToday) {
    const missing = items.flatMap((i) => (i.kind === 'missingMeal' ? [i.meal] : []));
    const recorded = items.length > missing.length;
    return {
      text: !recorded
        ? '這天沒有紀錄，可以補記'
        : missing.length > 0
          ? `${missing.join('、')}還沒記，可以補記`
          : '這天都記好了',
      button: '回到今天',
      action: { go: 'today' },
    };
  }

  if (!has('weight') && now < '12:00') {
    const text = now < '10:30' ? '早安，先記今天的體重' : '今天還沒量體重';
    return { text, button: '記體重', action: { go: 'weight' } };
  }

  const meal: MainMeal | null =
    now >= '17:00' && now < '21:30' ? '晚餐' : now >= '11:00' && now < '14:30' ? '午餐' : null;
  if (meal && !ate(meal)) {
    const text =
      x.kcalLeft >= 0
        ? `${meal}還能吃 ${num(x.kcalLeft)} 大卡`
        : `超過 ${num(-x.kcalLeft)} 大卡，${meal}清淡點`;
    return { text, button: `記${meal}`, action: { go: 'meal', meal } };
  }

  if (now < '11:00' && !ate('早餐')) {
    const change = x.weightChange;
    const kg = change ? Math.abs(change.kg).toFixed(1) : '';
    const since = change?.sinceYesterday ? '昨天' : '上次';
    const text = !change
      ? '體重記好了，接著記早餐'
      : kg === '0.0'
        ? `體重和${since}一樣`
        : change.kg < 0
          ? `比${since}少 ${kg} 公斤`
          : `比${since}多 ${kg} 公斤，多半是水分`;
    return { text, button: '記早餐', action: { go: 'meal', meal: '早餐' } };
  }

  if (x.waterLeft > 0 && now < '21:30') {
    const lastDrink = items
      .flatMap((i) => (i.kind === 'water' ? i.taps.map((t) => t.time) : []))
      .filter(Boolean)
      .pop();
    if (!lastDrink && !has('waterRest')) {
      return { text: '今天還沒喝水', button: '其他份量', action: { go: 'water' } };
    }
    if (lastDrink && minutesSince(lastDrink, now) >= 120) {
      const text = `上次喝水是 ${lastDrink}，該喝水了`;
      return { text, button: '其他份量', action: { go: 'water' } };
    }
  }

  const trained = has('strength') || has('cardio');
  if (x.restedMuscles && !trained && now >= '15:00' && now < '22:00') {
    return { text: `${x.restedMuscles}，可以練`, button: '開始重訓', action: { go: 'workout' } };
  }

  if (x.proteinLeft >= 15 && now >= '19:00') {
    const text = `蛋白質還差 ${num(x.proteinLeft)} g`;
    return { text, button: '記餐點', action: { go: 'meal' } };
  }

  const text = x.waterLeft <= 0 ? '水喝夠了，做得好' : '目前都跟上了';
  return { text, button: '看數據', action: { go: 'data' } };
}

export interface WeekStat {
  label: string;
  value?: string;
  unit?: string;
  /** Shown instead of a value, e.g. how many more days are needed. */
  wait?: string;
}

/** The three figures under the timeline. */
export function weekStats(records: Records, settings: AppSettings): WeekStat[] {
  const recomp = computeRecompSummary(
    records.body,
    settings.targetWeightKg,
    settings.targetBodyFatPct,
    settings.heightCm,
  );
  const tdee = computeTrueTdeeInsight(records.body, records.diet, records.cardio);
  const more = (days: number) => (days > 0 ? `再記 ${days} 天` : '再量幾次');
  const trendWait = recomp.hasMultiDayTrend ? undefined : more(7 - tdee.bodyDaysSpan);
  const rate = recomp.weeklyWeightRateKg;
  return [
    {
      label: '體重',
      wait: trendWait,
      value: `${rate < 0 ? '−' : rate > 0 ? '+' : ''}${Math.abs(rate).toFixed(1)}`,
      unit: '公斤',
    },
    {
      label: '每天消耗',
      wait: tdee.ready
        ? undefined
        : more(
            Math.max(
              tdee.bodyDaysTarget - tdee.bodyDaysSpan,
              tdee.dietDaysTarget - tdee.dietDaysCount,
            ),
          ),
      value: num(Math.round((tdee.trueTdeeKcal ?? 0) / 10) * 10),
      unit: '大卡',
    },
    {
      label: '減的是脂肪',
      wait: trendWait ?? (recomp.fatLossQualityPct === null ? '還看不出來' : undefined),
      value: String(Math.round(recomp.fatLossQualityPct ?? 0)),
      unit: '%',
    },
  ];
}
