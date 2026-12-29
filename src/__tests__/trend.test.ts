import { describe, expect, it } from 'vitest';
import { BodyMetricEntry, DietEntry, StrengthSetEntry, parseOkokRow } from '../types/fitness';
import { computeRecompSummary } from '../utils/advancedMetrics';
import {
  computeTrainingFatigueAndRecovery,
  computeTrueTdeeInsight,
} from '../utils/crossDomainInsights';
import { computeTrend } from '../utils/trend';

const day = (i: number) => `2026-05-${String(i + 1).padStart(2, '0')}`;
/** 15 days losing 0.07 kg/day, with the last weigh-in shifted by `lastShift` kg. */
const weights = (lastShift = 0): BodyMetricEntry[] =>
  Array.from({ length: 15 }, (_, i) =>
    parseOkokRow([day(i), '06:30', 80 - i * 0.07 + (i === 14 ? lastShift : 0), 27, 25, 20])!,
  );
const diet = (kcal: (i: number) => number, n = 15) =>
  Array.from({ length: n }, (_, i) => ({ date: day(i), caloriesKcal: kcal(i) }) as DietEntry);

describe('weight trend', () => {
  it('ignores a single water-weight day in TDEE and ETA', () => {
    const tdee = (shift: number) =>
      computeTrueTdeeInsight(weights(shift), diet(() => 1800), []).trueTdeeKcal!;
    const eta = (shift: number) => computeRecompSummary(weights(shift), 75, 20).etaDays!;
    expect(tdee(0)).toBe(2339); // 1800 + 0.07 * 7700
    for (const shift of [1, -1]) {
      expect(Math.abs(tdee(shift) - tdee(0))).toBeLessThan(60);
      expect(Math.abs(eta(shift) - eta(0))).toBeLessThan(8);
    }
  });

  it('leaves out food logged on the day of the last weigh-in', () => {
    const partialToday = diet((i) => (i === 14 ? 200 : 1800));
    expect(computeTrueTdeeInsight(weights(), partialToday, []).avgDailyIntakeKcal).toBe(1800);
  });

  it('waits for enough weigh-ins before estimating TDEE', () => {
    const two = [weights()[0], weights()[14]];
    const insight = computeTrueTdeeInsight(two, diet(() => 1800), []);
    expect(insight.ready).toBe(false);
    expect(insight.explanation).toContain('量體重再 3 天');
  });

  it('averages several readings on one day and needs two days', () => {
    expect(computeTrend([{ date: day(0), value: 80 }, { date: day(0), value: 82 }])).toBeNull();
    const t = computeTrend([
      { date: day(0), value: 80 },
      { date: day(0), value: 82 },
      { date: day(1), value: 80 },
    ])!;
    expect(t.perDay).toBe(-1);
  });
});

describe('recovery', () => {
  it('counts days since training from today', () => {
    const chest = {
      date: '2026-05-10', primaryMuscle: '胸', secondaryMuscles: [], volumeKg: 100,
    } as unknown as StrengthSetEntry;
    const f = computeTrainingFatigueAndRecovery([chest], [], '2026-05-20');
    expect(f.recovery[0]).toMatchObject({ muscle: '胸', daysSince: 10, status: '建議安排' });
    expect(f.pushSets7d).toBe(0);
    const next = computeTrainingFatigueAndRecovery([chest], [], '2026-05-11');
    expect(next.recovery[0]).toMatchObject({ daysSince: 1, status: '剛練完' });
  });
});
