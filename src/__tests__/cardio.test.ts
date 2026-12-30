import { expect, it } from 'vitest';
import { CARDIO_GROUPS, readCardioType } from '../data/cardio';
import { CardioEntry, calculateNextDayDeltas, parseOkokRow, readMuscles } from '../types/fitness';
import { sheetDataFromRows } from '../services/googleSheets';
import { computeFuelingVsPerformance } from '../utils/crossDomainInsights';
import { usualCardio } from '../utils/today';

const session = (date: string, activityType: string, more: Partial<CardioEntry> = {}) =>
  ({
    id: `${date}_${activityType}`, date, time: '19:00', activityType, durationMin: 30,
    activeKcal: 200, source: 'manual', ...more,
  }) as CardioEntry;

it('lists every type once', () => {
  const all = CARDIO_GROUPS.flatMap((g) => [...g.types]);
  expect(new Set(all).size).toBe(all.length);
  expect(all).toEqual(expect.arrayContaining(['慢跑', '羽球', '室內健身車', '橢圓機', '其他']));
  for (const type of all) expect(readCardioType(type)).toBe(type);
});

it('understands the names other people use', () => {
  const read = (names: string) => names.split(' ').map((n) => readCardioType(n));
  expect(read('戶外腳踏車 戶外單車 室外自行車 騎車')).toEqual(Array(4).fill('室外自行車'));
  expect(read('室內單車 飛輪')).toEqual(['室內健身車', '室內健身車']);
  expect(read('羽毛球 登山 瑜伽 HIIT 室外跑步')).toEqual(['羽球', '健行', '瑜珈', '間歇訓練', '慢跑']);
  expect(readCardioType('高強度間歇訓練 (HIIT)')).toBe('間歇訓練');
  expect(readCardioType('空中瑜珈')).toBe('空中瑜珈');
});

it('takes the type from the notes when the sheet only says 其他', () => {
  expect(readCardioType('其他', '室外自行車｜某市｜均速 14 km/h')).toBe('室外自行車');
  expect(readCardioType('', '籃球')).toBe('籃球');
  expect(readCardioType('其他', '搬家，室外自行車')).toBe('其他');
  expect(readCardioType('其他')).toBe('其他');
  // A type that was picked is never replaced.
  expect(readCardioType('慢跑', '室外自行車｜回程')).toBe('慢跑');

  const { cardio } = sheetDataFromRows({
    Sheet1: [], Strength_Log: [], Diet_Log: [], Water_Log: [],
    Cardio_Log: [
      ['id', 'date', 'time', 'activity_type', 'duration_min'],
      ['c1', '2026-05-20', '19:50', '其他', '33', '156', '', '110', '', '7.8', '', '3', 'gemini_ocr', '室外自行車｜某市'],
      ['c2', '2026-05-19', '19:50', '其他', '33'],
    ],
  });
  expect(cardio.map((c) => c.activityType)).toEqual(['室外自行車', '其他']);
});

it('offers the types done most often first', () => {
  const done = ['慢跑', '籃球', '籃球', '其他'].map((t, i) => session(`2026-05-1${i}`, t));
  expect(usualCardio(done, 4)).toEqual(['籃球', '慢跑', '室外自行車', '健走']);
  expect(usualCardio([], 2)).toEqual(['慢跑', '室外自行車']);
});

it('does not count a day with another sport as a rest day', () => {
  const body = [1, 2, 3, 4].map((d) => parseOkokRow([`2026-05-0${d}`, '06:30', 84 - d / 10])!);
  const days = (cardio: CardioEntry[]) =>
    Object.fromEntries(
      calculateNextDayDeltas(body, cardio, []).flatMap((r) => (r.count ? [[r.category, r.count]] : [])),
    );
  const cardio = [session('2026-05-01', '籃球'), session('2026-05-02', '室外自行車')];
  expect(days(cardio)).toEqual({ 其他有氧隔日: 1, 單車橢圓隔日: 1, 休息日隔日: 1 });
});

it('keeps a bike ride out of the running efficiency', () => {
  const diet = [1, 2, 3, 4].map((d) => ({
    id: `m${d}`, date: `2026-05-0${d}`, time: '12:00', mealType: '午餐' as const, foodName: '飯',
    caloriesKcal: 900, proteinG: 40, carbsG: 200, fatG: 20, sodiumMg: 0, source: 'manual' as const,
  }));
  const run = { distanceKm: 4.5, avgHr: 150 };
  const { highCarb } = computeFuelingVsPerformance(
    diet,
    [
      ...[1, 2, 3].map((d) => session(`2026-05-0${d}`, '慢跑', run)),
      session('2026-05-04', '室外自行車', { distanceKm: 12, avgHr: 110 }),
    ],
    [], [],
  );
  expect(highCarb).toMatchObject({ count: 4, avgMetersPerBeat: 1 });
});

it('reads muscles written in other words', () => {
  expect(readMuscles('二頭、三頭')).toEqual(['手臂']);
  expect(readMuscles('股二頭肌')).toEqual(['腿']);
  expect(readMuscles('臀/大腿/小腿')).toEqual(['腿']);
  expect(readMuscles('腹肌')).toEqual(['核心']);
  expect(readMuscles('上背,後三角')).toEqual(['背', '肩']);
  expect(readMuscles('Lateral Delt')).toEqual(['肩']);
  expect(readMuscles('胸,背,腿,肩,手臂,核心')).toEqual(['胸', '背', '腿', '肩', '手臂', '核心']);
  expect(readMuscles('全身')).toEqual(['全身']);
  expect(readMuscles('')).toEqual([]);
});

it('counts sets whose muscle was written by hand', () => {
  const row = (id: string, primary: string, secondary: string) => [
    id, 's1', '2026-05-20', '19:00', 'x', '彎舉', '自由重量', primary, secondary, '1', '10', '', '10', '', '13', '100',
  ];
  const { strength } = sheetDataFromRows({
    Sheet1: [], Cardio_Log: [], Diet_Log: [], Water_Log: [],
    Strength_Log: [row('a', '二頭', ''), row('b', '全身、大腿', '臀,腹肌'), row('c', '', '')],
  });
  expect(strength.map((s) => [s.primaryMuscle, s.secondaryMuscles])).toEqual([
    ['手臂', []],
    ['腿', ['腿', '核心']],
    ['胸', []],
  ]);
});
