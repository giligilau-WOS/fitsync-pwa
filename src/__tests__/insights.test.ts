import { describe, expect, it } from 'vitest';
import {
  AppSettings,
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  StrengthSetEntry,
  parseOkokRow,
} from '../types/fitness';
import {
  bodySeries,
  buildInsights,
  foodDay,
  metricInsight,
  rangeStart,
  strengthInsight,
  weightedExercises,
} from '../utils/insights';
import { shiftDay } from '../utils/localDate';
import { Records } from '../utils/today';
import { axisTicks } from '../components/data/TimeChart';

const TODAY = '2026-05-30';
const ago = (n: number) => shiftDay(TODAY, -n);
const none: Records = { body: [], diet: [], water: [], cardio: [], strength: [] };
const settings = {
  targetWeightKg: 75, targetBodyFatPct: 20, heightCm: 174, dailyProteinGoalG: 140,
  weeklySetGoalMin: 8, weeklySetGoalMax: 16,
} as AppSettings;

const weigh = (n: number, kg: number, fat = 27): BodyMetricEntry =>
  parseOkokRow([ago(n), '06:30', kg, fat, 25, 20])!;
/** One weigh-in a day for `days` days, up to today. */
const weights = (days: number, perDay = -0.07): BodyMetricEntry[] =>
  Array.from({ length: days }, (_, i) => weigh(days - 1 - i, 84 + i * perDay));
const meal = (n: number, time: string, more: Partial<DietEntry> = {}): DietEntry => ({
  id: `${n}_${time}`, date: ago(n), time, mealType: '午餐', foodName: '便當', caloriesKcal: 900,
  proteinG: 50, carbsG: 80, fatG: 20, sodiumMg: 1000, source: 'manual', ...more,
});
const meals = (days: number, more?: Partial<DietEntry>) =>
  Array.from({ length: days }, (_, i) => [meal(i, '8:00', more), meal(i, '19:00', more)]).flat();
const set = (n: number, more: Partial<StrengthSetEntry> = {}): StrengthSetEntry => ({
  id: `${n}_${Math.random()}`, sessionId: `s${n}`, date: ago(n), exerciseId: 'press',
  exerciseName: '坐姿胸推機', equipmentType: '器械', primaryMuscle: '胸', secondaryMuscles: [],
  setNumber: 1, weightKg: 40, reps: 10, isTimeBased: false, estimated1Rm: 53.3, volumeKg: 400,
  ...more,
} as StrengthSetEntry);
const run = (n: number, more: Partial<CardioEntry> = {}): CardioEntry => ({
  id: `run${n}`, date: ago(n), activityType: '慢跑', durationMin: 40, activeKcal: 290,
  avgHr: 150, distanceKm: 5.4, rpe: 6, time: '18:00', source: 'manual', ...more,
});

/** Every text the pages can show. */
function texts(records: Records, on = settings): string {
  const all = buildInsights(records, on, TODAY);
  const lifts = weightedExercises(records).map((e) => strengthInsight(records, e, true, TODAY));
  return JSON.stringify([all, lifts]);
}

describe('body chart', () => {
  it('averages 7 days and keeps the readings of the chosen period only', () => {
    const body = [weigh(40, 90), weigh(3, 80), weigh(1, 82), weigh(0, 84), weigh(-2, 70)];
    const { readings, averages } = bodySeries(body, 'weightKg', rangeStart(body, 30, TODAY), TODAY);
    expect(readings.map((r) => r.value)).toEqual([80, 82, 84]);
    expect(averages.map((r) => r.value)).toEqual([80, 81, 82]);
  });

  it('starts at the first weigh-in when showing everything', () => {
    expect(rangeStart([weigh(200, 90), weigh(0, 84)], 'all', TODAY)).toBe(ago(200));
    expect(rangeStart([weigh(0, 84)], 'all', TODAY)).toBe(ago(29));
  });

  it('treats 0 as not measured', () => {
    const body = weights(10).map((b, i) => (i < 9 ? { ...b, bodyFatPct: 0 } : b));
    expect(bodySeries(body, 'bodyFatPct', ago(29), TODAY).readings).toHaveLength(1);
  });

  it('says how much changed and whether that is the wanted direction', () => {
    const title = (body: BodyMetricEntry[], target = 75) =>
      metricInsight(body, 'weightKg', 30, target, TODAY).title;
    expect(title(weights(29))).toBe('四週少了 2 公斤，方向正確');
    expect(title(weights(29, 0.07))).toBe('四週多了 2 公斤');
    expect(title(weights(29, 0.07), 90)).toBe('四週多了 2 公斤，方向正確');
    expect(title(weights(29, -0.2))).toContain('有點快');
    expect(title(weights(29, 0))).toBe('四週來體重差不多');
    expect(title(weights(3))).toBe('再量 5 天體重，就能看出趨勢');
    expect(title([])).toBe('還沒有體重的紀錄');
    expect(title([weigh(60, 84)])).toBe('這段時間沒有量體重');
  });
});

describe('axis', () => {
  it('fits the data instead of starting at zero', () => {
    expect(axisTicks(83.4, 85.4)).toEqual([83, 84, 85, 86]);
    for (const [min, max] of [[47, 47], [0.55, 0.57], [1700, 1704], [27.2, 27.4], [60, 95]]) {
      const ticks = axisTicks(min, max);
      expect(ticks[0]).toBeLessThanOrEqual(min);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeGreaterThan(1);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });

  it('puts a value that never changed in the middle', () => {
    const ticks = axisTicks(47, 47);
    expect((ticks[0] + ticks[ticks.length - 1]) / 2).toBe(47);
  });
});

describe('conclusions', () => {
  it('has no conclusions without records', () => {
    const { ready, pending, advice } = buildInsights(none, settings, TODAY);
    expect(ready).toEqual([]);
    expect(advice).toBeNull();
    expect(pending.length).toBeGreaterThan(4);
    for (const { insight } of pending) expect(insight.waiting!.pct).toBe(0);
  });

  it('never shows broken numbers', () => {
    const sets = [1, 3, 8].flatMap((n) => [set(n), set(n, { exerciseId: 'row', primaryMuscle: '背' })]);
    const cases: Records[] = [
      none,
      { ...none, body: weights(1) },
      { ...none, strength: [set(0)] },
      { ...none, strength: [set(200)] },
      { ...none, cardio: [run(0, { distanceKm: 0, avgHr: 0 }), run(2)] },
      { ...none, cardio: [run(0, { activeKcal: 0, durationMin: 0 })] },
      { ...none, diet: meals(1) },
      { ...none, diet: meals(20, { caloriesKcal: 0, proteinG: 0, carbsG: 0, sodiumMg: undefined }) },
      { ...none, body: weights(30).map((b) => ({ ...b, bodyFatPct: 0, fatMassKg: 0, bmrKcal: 0 })), diet: meals(30) },
      { ...none, body: weights(30), diet: meals(30), cardio: [run(1), run(9), run(20)], strength: sets },
      { ...none, strength: [set(1, { primaryMuscle: '小腿' as never, secondaryMuscles: ['臀' as never] })] },
    ];
    for (const records of cases) {
      for (const heightCm of [0, 174]) {
        const text = texts(records, { ...settings, heightCm });
        expect(text).not.toMatch(/NaN|Infinity|undefined|"value":""|null 天/);
      }
    }
  });

  it('adds up: used = eaten + deficit, and basal + cardio + daily movement', () => {
    const { burn } = buildInsights(
      { ...none, body: weights(30).map((b) => ({ ...b, bmrKcal: 1700 })), diet: meals(30), cardio: [run(3)] },
      settings,
      TODAY,
    );
    const number = (text: string) => Number(text.replace(/,/g, ''));
    const row = (label: string) => number(burn.rows!.find((r) => r.label === label)!.value);
    const used = number(burn.hero!.value);
    expect(burn.title).toBe('吃得比消耗少，方向正確');
    expect(row('平均吃') + row('每天少')).toBe(used);
    expect(row('基礎代謝＋有氧') + row('日常活動 NEAT')).toBe(used);
  });

  it('leaves out today and half-logged days when averaging protein', () => {
    const diet = [
      ...meals(6),
      meal(6, '12:00', { proteinG: 5, caloriesKcal: 200 }),
    ].map((d) => (d.date === TODAY ? { ...d, proteinG: 0 } : d));
    const { foodDays, advice } = buildInsights({ ...none, diet }, settings, TODAY);
    expect(foodDays.hero!.value).toBe('100');
    expect(foodDays.title).toBe('蛋白質平均每天少 40 g');
    expect(advice!.title).toBe('蛋白質每天再多 40 g');
  });

  it('counts pushing against pulling and says how many sets are missing', () => {
    const strength = [
      ...Array.from({ length: 6 }, () => set(1)),
      ...Array.from({ length: 3 }, () => set(1, { exerciseId: 'row', primaryMuscle: '背' })),
    ];
    const { balance, advice } = buildInsights({ ...none, strength }, settings, TODAY);
    expect(balance.title).toBe('推的動作比拉的多');
    expect(balance.hero!.value).toBe('2.00');
    expect(balance.brief).toContain('拉多做 2 組'); // 6 / (3 + 2) = 1.2
    expect(advice!.title).toBe('多做幾組划船或下拉');
  });

  it('names the muscles that can be trained', () => {
    const title = (strength: StrengthSetEntry[]) =>
      buildInsights({ ...none, strength }, settings, TODAY).recovery.title;
    expect(title([set(5), set(1, { primaryMuscle: '背' })])).toBe('今天適合練胸');
    expect(title([set(1)])).toBe('練過的還在恢復，可以練背、腿、肩');
    const all = (['胸', '背', '腿', '肩', '手臂', '核心'] as const).map((m) => set(1, { primaryMuscle: m }));
    expect(title(all)).toBe('肌群都還在恢復，今天可以休息');
  });

  it('gives the likely reason of a jump in weight', () => {
    const records: Records = {
      ...none,
      body: [weigh(1, 83), weigh(0, 83.8)],
      diet: [meal(1, '19:00', { sodiumMg: 3500 })],
    };
    const { water } = buildInsights(records, settings, TODAY);
    expect(water.title).toBe('今天多的 0.8 公斤，多半是水分');
    expect(water.table!.rows[0].cells).toEqual(['5/30', '+0.8', '前一天吃得鹹']);
  });

  it('follows the strength of one exercise', () => {
    const records: Records = {
      ...none,
      body: weights(30),
      strength: [set(28, { estimated1Rm: 50 }), set(1, { estimated1Rm: 54 }), set(1, { estimated1Rm: 52 })],
    };
    const [exercise] = weightedExercises(records);
    const kg = strengthInsight(records, exercise, false, TODAY);
    expect(kg.title).toMatch(/比 5\/2 進步 4 公斤$/);
    expect(kg.points.map((p) => p.value)).toEqual([50, 54]);
    const times = strengthInsight(records, exercise, true, TODAY);
    expect(times.points[0].value).toBeCloseTo(0.6, 1);
  });
});

describe('one day of food', () => {
  it('adds up the day and compares the weight of the next morning', () => {
    const records: Records = {
      ...none,
      body: [weigh(3, 83), weigh(2, 83.4)],
      diet: [meal(3, '19:00', { foodName: '麵' }), meal(3, '8:00'), meal(4, '8:00')],
      water: [{ id: 'w', date: ago(3), totalMl: 1500, taps: [] }],
    };
    const { figures, meals: list } = foodDay(records, ago(3));
    const value = (label: string) => figures.find((f) => f.label === label)?.value;
    expect(value('熱量')).toBe('1,800');
    expect(value('喝水')).toBe('1,500');
    expect(value('隔天體重')).toBe('+0.4');
    expect(value('纖維')).toBeUndefined();
    expect(list.map((m) => m.name)).toEqual(['便當', '麵']);
  });
});

describe('drinking', () => {
  const drinks = (...ml: number[]) =>
    ml.map((totalMl, i) => ({ id: ago(i + 1), date: ago(i + 1), totalMl }));
  const drinking = (water: Records['water'], body = [weigh(0, 80)]) =>
    buildInsights({ ...none, water, body }, settings, TODAY).drinking;

  it('waits for three days, without counting today', () => {
    const { title, waiting } = drinking([{ id: TODAY, date: TODAY, totalMl: 3000 }, ...drinks(2400)]);
    expect(title).toBe('再記 2 天喝水，就能看平均');
    expect(waiting).toEqual({ pct: 33 });
  });
  it('compares the recorded days of two weeks with the goal of 30 ml per kg', () => {
    const old = { id: ago(15), date: ago(15), totalMl: 9000 };
    const { title, hero, advice, table } = drinking([...drinks(2400, 1400, 2500, 0, 1500), old]);
    expect(title).toBe('有記的 4 天裡，2 天喝夠了');
    expect(hero).toMatchObject({ value: '1,950', note: '目標 2,400 ml，每公斤體重 30 ml' });
    expect(advice).toBe('平均每天再多喝 500 ml 就夠了。');
    expect(table!.rows.map((r) => r.cells[2])).toEqual(['喝夠了', '少 1,000', '喝夠了', '少 900']);
  });
  it('says so when every day was enough, or none', () => {
    expect(drinking(drinks(2400, 2500, 3000)).title).toBe('有記的 3 天都喝夠了');
    expect(drinking(drinks(2400, 2500, 3000)).advice).toBeUndefined();
    const low = drinking(drinks(1000, 1000, 1000), []);
    expect(low.title).toBe('有記的 3 天都沒喝夠');
    expect(low.hero!.note).toBe('目標 2,500 ml');
  });
});

it('names the muscles that could not be counted', () => {
  const sets = (more: Partial<StrengthSetEntry>) =>
    buildInsights({ ...none, strength: [set(1), set(1, more)] }, settings, TODAY).sets.advice;
  expect(sets({})).toBeUndefined();
  expect(sets({ primaryMuscle: '全身' as never })).toContain('「全身」');
});
