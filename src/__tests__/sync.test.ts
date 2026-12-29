import { describe, expect, it, vi } from 'vitest';
import { SheetData, isAlreadyInSheet, listWaterTaps, mergeWater, mergePendingIntoPulled } from '../services/pendingMerge';
import { parseDietRows, parseWaterRows } from '../services/googleSheets';
import {
  BodyMetricEntry,
  PendingSyncItem,
  bodyMetricToOkokRow,
  calculateNextDayDeltas,
  parseOkokRow,
} from '../types/fitness';
import { computeRecompSummary } from '../utils/advancedMetrics';
import { localDateString } from '../utils/localDate';

const empty: SheetData = { bodyMetrics: [], cardio: [], strength: [], diet: [], water: [] };
const pend = (type: PendingSyncItem['type'], payload: unknown): PendingSyncItem => ({
  id: `p_${type}`, // queue ids are unique; merging relies on that
  type,
  payload: payload as PendingSyncItem['payload'],
  createdAt: '',
});
const body = (date: string, time: string, weightKg: number, bodyFatPct = 0): BodyMetricEntry =>
  parseOkokRow([
    date, time, weightKg, 0, bodyFatPct, (weightKg * bodyFatPct) / 100,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    bodyFatPct ? weightKg * (1 - bodyFatPct / 100) : 0,
  ])!;

describe('local dates', () => {
  it('uses the local calendar day before 8am in Taipei', () => {
    vi.stubEnv('TZ', 'Asia/Taipei');
    expect(localDateString(new Date('2026-05-20T06:40:00+08:00'))).toBe('2026-05-20');
    vi.unstubAllEnvs();
  });
});

describe('sheet dates', () => {
  it('pads single-digit months and days', () => {
    expect(parseWaterRows([['2026/5/7', '500']])[0].date).toBe('2026-05-07');
    expect(parseDietRows([['a', '2026/5/7', '8:00', '早餐', 'x', '', '300']])[0].date).toBe(
      '2026-05-07',
    );
  });
});

describe('sheet times', () => {
  it('pads hours so meals sort by time', () => {
    const rows = ['9:19', '18:04', '12:01'].map((t) => [t, '2026-05-20', t, '點心', 'x', '', '1']);
    expect(parseDietRows(rows).map((d) => d.time)).toEqual(['18:04', '12:01', '09:19']);
  });
});

describe('pending records and pulls', () => {
  it('keeps records that are not uploaded yet', () => {
    const water = { id: '2026-05-20', date: '2026-05-20', totalMl: 1700 };
    const merged = mergePendingIntoPulled(
      { ...empty, water: [{ ...water, totalMl: 500 }] },
      [pend('water', water), pend('diet', { id: 'd1', date: '2026-05-20', time: '08:00' })],
    );
    expect(merged.water).toHaveLength(1);
    expect(merged.water[0]).toMatchObject(water);
    expect(merged.diet).toHaveLength(1);
  });

  const tap = (id: string, deltaMl: number, time = '08:00', undoOf?: string): PendingSyncItem => ({
    ...pend('water', { id, date: '2026-05-20', time, deltaMl, undoOf }),
    id: `q_${id}`,
  });

  it('adds water taps to the sheet total instead of overwriting it', () => {
    // This device had not seen the 1500 ml yet, so it believes the total is 300.
    const sheet = parseWaterRows([['2026-05-20', '1500']]);
    expect(mergeWater(sheet, [tap('a', 300)])[0].totalMl).toBe(1800);
    const merged = mergePendingIntoPulled({ ...empty, water: sheet }, [
      tap('a', 300),
      tap('a', 300),
      tap('b', -100),
    ]);
    expect(merged.water[0].totalMl).toBe(1700);
  });

  it('does not count a tap again once the sheet includes it', () => {
    const sheet = {
      ...empty,
      water: parseWaterRows([
        ['2026-05-20', '1500'],
        ['2026-05-20', '1800', '', 'a', '8:05', '300', ''],
        ['2026-05-20', '2000', '', 'b', '9:30', '200', ''],
      ]),
    };
    expect(isAlreadyInSheet(tap('a', 300), sheet)).toBe(true);
    expect(isAlreadyInSheet(tap('d', 300), sheet)).toBe(false);
    expect(mergePendingIntoPulled(sheet, [tap('b', 300), tap('d', 250)]).water[0].totalMl).toBe(
      2250,
    );
  });

  it('lists drinks by time, hides deleted ones and keeps the untimed rest', () => {
    const [day] = mergeWater(
      parseWaterRows([
        ['2026-05-20', '1500'],
        ['2026-05-20', '1800', '', 'a', '14:05', '300', ''],
        ['2026-05-20', '2000', '', 'b', '9:30', '200', ''],
      ]),
      [tap('c', 250, '11:00'), tap('u', -300, '14:05', 'a')],
    );
    const { taps, otherMl } = listWaterTaps(day);
    expect(day.totalMl).toBe(1950);
    expect(taps.map((t) => [t.time, t.deltaMl])).toEqual([['09:30', 200], ['11:00', 250]]);
    expect(otherMl).toBe(1500);
  });

  it('recognises an already uploaded weigh-in but not a corrected one', () => {
    const sheet = { ...empty, bodyMetrics: [body('2026/5/20', '6:30', 80)] };
    expect(isAlreadyInSheet(pend('body', body('2026-05-20', '06:30', 80)), sheet)).toBe(true);
    expect(isAlreadyInSheet(pend('body', body('2026-05-20', '06:30', 79)), sheet)).toBe(false);
  });
});

describe('weight-only entries', () => {
  it('round-trips through a sheet row with trailing blanks trimmed', () => {
    const row = bodyMetricToOkokRow(body('2026-05-20', '06:30', 80));
    expect(row.slice(3).every((c) => c === '')).toBe(true);
    expect(parseOkokRow(row.slice(0, 3))?.weightKg).toBe(80);
  });

  it('does not count missing body fat as lost fat', () => {
    const list = [body('2026-05-01', '06:30', 82, 25), body('2026-05-09', '06:30', 81, 24.5)];
    const before = computeRecompSummary(list, 75, 20);
    const after = computeRecompSummary([...list, body('2026-05-10', '06:30', 80.9)], 75, 20);
    expect(after.fatLossQualityPct).toBe(before.fatLossQualityPct);
    expect(after.projectedWeightAtTargetBf).toBe(before.projectedWeightAtTargetBf);

    const rest = calculateNextDayDeltas([list[1], body('2026-05-10', '06:30', 80.9)], [], []).find(
      (r) => r.category === '休息日隔日',
    )!;
    expect(rest.count).toBe(1);
    expect(rest.avgFatDelta).toBeNull();
  });
});
