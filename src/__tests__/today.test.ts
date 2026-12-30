import { describe, expect, it } from 'vitest';
import { DietEntry, MealType, StrengthSetEntry, mealTypeAt } from '../types/fitness';
import { parseDietRows } from '../services/googleSheets';
import {
  DayItem,
  Records,
  dayItems,
  frequentMeals,
  pickHint,
  restedMusclesText,
  usualMeals,
} from '../utils/today';

const TODAY = '2026-05-20';
const none: Records = { body: [], diet: [], water: [], cardio: [], strength: [] };
const meal = (
  date: string, mealType: MealType, foodName: string = mealType, time = '12:00',
): DietEntry => ({
  id: `${date}_${foodName}_${time}`, date, time, mealType, foodName, caloriesKcal: 300,
  proteinG: 10, carbsG: 0, fatG: 0, source: 'manual',
});
const drink = (id: string, time: string, deltaMl = 500) => ({ id, date: TODAY, time, deltaMl });
const kinds = (items: DayItem[]) => items.map((i) => `${i.time} ${i.kind}`);

describe('timeline', () => {
  it('orders by time, joins drinks in a row and marks the missing dinner', () => {
    const records: Records = {
      ...none,
      diet: [meal(TODAY, '午餐', '便當', '12:10'), meal(TODAY, '早餐', '吐司', '7:20')],
      water: [
        {
          id: TODAY, date: TODAY, totalMl: 2000,
          taps: [drink('c', '15:00'), drink('a', '08:10'), drink('b', '11:40')],
        },
      ],
    };
    const items = dayItems(records, TODAY, TODAY, '16:00');
    expect(kinds(items)).toEqual([
      '07:20 meal', '08:10 water', '12:10 meal', '15:00 water', '18:30 missingMeal', ' waterRest',
    ]);
    expect(items[1]).toMatchObject({ taps: [{ id: 'a' }, { id: 'b' }] });
    expect(items[5]).toMatchObject({ ml: 500 });
  });

  it('does not call a meal missing before its time, except on past days', () => {
    expect(kinds(dayItems(none, TODAY, TODAY, '09:00'))).toEqual([]);
    expect(kinds(dayItems(none, '2026-05-19', TODAY, '09:00'))).toEqual([
      '12:30 missingMeal', '18:30 missingMeal',
    ]);
  });

  it('only expects breakfast from people who eat it', () => {
    const days = ['2026-05-16', '2026-05-17', '2026-05-18', '2026-05-19'];
    const lunches = days.map((d) => meal(d, '午餐'));
    expect(usualMeals(lunches, TODAY)).toEqual(['午餐']);
    const breakfasts = days.slice(0, 2).map((d) => meal(d, '早餐'));
    expect(usualMeals([...lunches, ...breakfasts], TODAY)).toEqual(['早餐', '午餐']);
  });
});

describe('hint', () => {
  const base = {
    isToday: true, now: '14:30', items: [] as DayItem[], kcalLeft: 690, proteinLeft: 73,
    waterLeft: 800, weightChange: null, restedMuscles: null,
  };
  const weighed = { kind: 'weight', time: '06:10', entry: {} } as DayItem;
  const ate = (type: MealType): DayItem => ({ kind: 'meal', time: '12:10', entry: meal(TODAY, type) });
  const drank = (time: string): DayItem => ({ kind: 'water', time, taps: [drink('a', time)] });

  it('asks for the weight in the morning and then compares it', () => {
    expect(pickHint({ ...base, now: '06:05' }).action.go).toBe('weight');
    const after = { ...base, now: '06:10', items: [weighed] };
    expect(pickHint({ ...after, weightChange: { kg: -0.5, sinceYesterday: true } }).text).toBe(
      '比昨天少 0.5 公斤',
    );
    expect(pickHint({ ...after, weightChange: { kg: 0.3, sinceYesterday: false } }).text).toBe(
      '比上次多 0.3 公斤，多半是水分',
    );
  });

  it('says what is left for dinner until it is recorded', () => {
    const evening = { ...base, now: '18:00', items: [weighed, ate('午餐'), drank('17:30')] };
    expect(pickHint(evening).text).toBe('晚餐還能吃 690 大卡');
    expect(pickHint({ ...evening, kcalLeft: -120 }).text).toBe('超過 120 大卡，晚餐清淡點');
    const done = { ...evening, items: [...evening.items, ate('晚餐')] };
    expect(pickHint({ ...done, restedMuscles: '胸、背休息 4 天了' }).action.go).toBe('workout');
  });

  it('reminds to drink after two hours', () => {
    const items = [weighed, ate('午餐')];
    expect(pickHint({ ...base, items: [...items, drank('11:40')] }).text).toContain('11:40');
    expect(pickHint({ ...base, items: [...items, drank('13:30')] }).text).toBe('目前都跟上了');
    expect(pickHint({ ...base, items, waterLeft: 0 }).text).toBe('水喝夠了，做得好');
  });
});

it('offers meals eaten at this time of day first, with their latest numbers', () => {
  const list = [
    meal('2026-05-10', '晚餐', '鮭魚'), meal('2026-05-11', '午餐', '便當'),
    { ...meal('2026-05-12', '午餐', '便當'), caloriesKcal: 450 }, meal('2026-05-13', '午餐', '麵'),
  ];
  expect(frequentMeals(list, '午餐').map((d) => [d.foodName, d.caloriesKcal])).toEqual([
    ['便當', 450], ['麵', 300], ['鮭魚', 300],
  ]);
});

it('names the muscles that are ready to train', () => {
  const set = (primaryMuscle: string, date: string) =>
    ({ sessionId: 's', date, primaryMuscle, secondaryMuscles: [] }) as unknown as StrengthSetEntry;
  const sets = [set('胸', '2026-05-16'), set('背', '2026-05-16'), set('腿', '2026-05-19')];
  expect(restedMusclesText(sets, [], TODAY)).toBe('胸、背休息 4 天了');
  expect(restedMusclesText([], [], TODAY)).toBeNull();
});

it('guesses a blank meal type from the time', () => {
  expect(mealTypeAt('07:20')).toBe('早餐');
  const row = (time: string) => ['a', TODAY, time, '', 'x', '', '300'];
  expect(parseDietRows([row('19:00')])[0].mealType).toBe('晚餐');
  expect(parseDietRows([row('')])[0].mealType).toBe('午餐');
});
