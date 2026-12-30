import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { missingFromDevice, parseBackup } from '../services/backup';
import { applyRecordChanges, pullAllFromPublicCsv } from '../services/googleSheets';
import {
  enqueuePendingSync,
  enqueueRecordChange,
  enqueueRestore,
  loadPendingSync,
  setUploading,
  settlePendingSync,
} from '../services/localStore';
import { SheetData, isAlreadyInSheet, mergePendingIntoPulled } from '../services/pendingMerge';
import { BodyMetricEntry, DietEntry, PendingSyncItem, parseOkokRow } from '../types/fitness';
import { buildBodyEntry } from '../utils/bodyEntry';
import { computeEatingWindowAnalysis } from '../utils/crossDomainInsights';

const empty: SheetData = { bodyMetrics: [], cardio: [], strength: [], diet: [], water: [] };
const meal = (id: string, kcal: number, date = '2026-05-07', time = '12:00'): DietEntry => ({
  id, date, time, mealType: '午餐', foodName: id, caloriesKcal: kcal,
  proteinG: 1, carbsG: 1, fatG: 1, source: 'manual',
});
const weigh = (weightKg: number, fat = 0): BodyMetricEntry =>
  parseOkokRow(['2026-05-07', '06:30', weightKg, 0, fat])!;

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('queued edits and deletes', () => {
  it('folds changes to a record that was never uploaded into one addition', () => {
    enqueuePendingSync('diet', meal('a', 100));
    enqueueRecordChange('diet', meal('a', 100), meal('a', 200));
    expect(loadPendingSync()).toHaveLength(1);
    expect(loadPendingSync()[0].op).toBeUndefined();
    enqueueRecordChange('diet', meal('a', 200), null);
    expect(loadPendingSync()).toEqual([]);
  });

  it('remembers the uploaded version across an edit followed by a delete', () => {
    enqueueRecordChange('diet', meal('a', 100), meal('a', 200));
    enqueueRecordChange('diet', meal('a', 200), null);
    const [item] = loadPendingSync();
    expect(item).toMatchObject({ op: 'delete', before: { caloriesKcal: 100 } });
    const sheet = { ...empty, diet: [meal('a', 100), meal('b', 5)] };
    expect(mergePendingIntoPulled(sheet, [item]).diet.map((d) => d.id)).toEqual(['b']);
    expect(isAlreadyInSheet(item, sheet)).toBe(false);
    expect(isAlreadyInSheet(item, empty)).toBe(true);
  });
});

describe('changes made while an upload is running', () => {
  afterEach(() => setUploading([]));

  it('deletes a record that reached the sheet after the user undid it', () => {
    setUploading(enqueuePendingSync('diet', meal('a', 100)));
    const [added, deletion] = enqueueRecordChange('diet', meal('a', 100), null);
    expect(added.op).toBeUndefined();
    expect(deletion).toMatchObject({ op: 'delete', before: { id: 'a' } });
    const written = { ...empty, diet: [meal('a', 100)] };
    expect(settlePendingSync(written).map((x) => x.op)).toEqual(['delete']);
  });

  it('writes nothing when that upload failed', () => {
    setUploading(enqueuePendingSync('diet', meal('a', 100)));
    enqueueRecordChange('diet', meal('a', 100), null);
    expect(mergePendingIntoPulled(empty, loadPendingSync()).diet).toEqual([]);
    expect(settlePendingSync(empty)).toEqual([]);
    expect(loadPendingSync()).toEqual([]);
  });

  it('turns a failed addition and its edits into one addition', () => {
    setUploading(enqueuePendingSync('diet', meal('a', 100)));
    enqueueRecordChange('diet', meal('a', 100), meal('a', 200));
    enqueueRecordChange('diet', meal('a', 200), meal('a', 300));
    expect(loadPendingSync()).toHaveLength(2);
    const [item, ...rest] = settlePendingSync(empty);
    expect(rest).toEqual([]);
    expect(item.op).toBeUndefined();
    expect(item.payload).toMatchObject({ caloriesKcal: 300 });
  });
});

describe('restoring a deleted record', () => {
  it('cancels a delete that is still queued', () => {
    enqueueRecordChange('diet', meal('a', 100), null);
    enqueueRestore('diet', meal('a', 100));
    expect(loadPendingSync()).toEqual([]);
  });

  it('keeps an edit that was made before the delete', () => {
    enqueueRecordChange('diet', meal('a', 100), meal('a', 200));
    enqueueRecordChange('diet', meal('a', 200), null);
    const [item] = enqueueRestore('diet', meal('a', 200));
    expect(item).toMatchObject({
      op: 'update',
      before: { caloriesKcal: 100 },
      payload: { caloriesKcal: 200 },
    });
  });

  it('adds it again once the delete was uploaded', () => {
    const [item] = enqueueRestore('diet', meal('a', 100));
    expect(item.op).toBeUndefined();
    expect(item.payload).toMatchObject({ id: 'a' });
  });
});

describe('writing changes to the sheet', () => {
  const run = async (type: 'diet' | 'body', rows: unknown[][], items: Partial<PendingSyncItem>[]) => {
    const calls: { url: string; body: any }[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (body) calls.push({ url, body });
      const json = url.includes('fields=')
        ? { sheets: [{ properties: { title: 'Diet_Log', sheetId: 7 } }] }
        : { values: rows };
      return new Response(JSON.stringify(json));
    });
    await applyRecordChanges('sid', 'tok', type, items as PendingSyncItem[]);
    return calls;
  };
  const row = (id: string) => [id, '2026/5/7', '12:00', '午餐', id, '', '100'];

  it('edits in place, appends new rows and deletes from the bottom up', async () => {
    const calls = await run('diet', [['id', 'date'], row('a'), row('b'), row('c')], [
      { payload: meal('a', 100), op: 'delete', before: meal('a', 100) },
      { payload: meal('b', 9), op: 'update', before: meal('b', 100) },
      { payload: meal('c', 100), op: 'delete', before: meal('c', 100) },
      { payload: meal('n', 1) },
    ]);
    expect(calls[0].body.data).toHaveLength(1);
    expect(calls[0].body.data[0].range).toMatch(/^Diet_Log!A3:/);
    expect(calls[1].body.values[0][0]).toBe('n');
    expect(
      calls[2].body.requests.map((r: any) => r.deleteDimension.range.startIndex),
    ).toEqual([3, 1]);
  });

  it('corrects a weigh-in instead of adding a second row', async () => {
    const calls = await run('body', [['日期'], ['2026/5/7', '6:30', '80']], [{ payload: weigh(79) }]);
    expect(calls).toHaveLength(1);
    expect(calls[0].body.data[0].range).toMatch(/^Sheet1!A2:/);
    expect(calls[0].body.data[0].values[0][2]).toBe(79);
  });
});

it('does not read weigh-ins as meals when a tab is missing', async () => {
  vi.stubGlobal('fetch', async () => new Response('"日期","時間","體重(公斤)"\n"2026-05-07","06:30","80"'));
  const pulled = await pullAllFromPublicCsv('sid');
  expect(pulled.bodyMetrics).toHaveLength(1);
  expect(pulled.diet).toEqual([]);
  expect(pulled.water).toEqual([]);
  expect(pulled.missingTabs).toHaveLength(4);
});

it('ignores single-meal days and today in the eating window', () => {
  const diet = [
    meal('a', 1, '2026-05-05', '08:00'), meal('b', 1, '2026-05-05', '18:00'),
    meal('c', 1, '2026-05-06'),
    meal('d', 1, '2026-05-07', '08:00'), meal('e', 1, '2026-05-07', '09:00'),
  ];
  const r = computeEatingWindowAnalysis(diet, [], '2026-05-07');
  expect(r.daysAnalyzed).toBe(1);
  expect(r.avgWindowHours).toBe(10);
});

it('keeps scale readings that an edit did not touch', () => {
  const base = { ...weigh(80, 25), bmi: 26, fatMassKg: 20.1, visceralFat: 9 };
  const typed = { date: base.date, time: base.time, weightKg: 80, bodyFatPct: 25, skeletalMuscleKg: 0, waterPct: 0, bmrKcal: 1700 };
  expect(buildBodyEntry(typed, 1.75, base)).toMatchObject({ bmi: 26, fatMassKg: 20.1, visceralFat: 9 });
  expect(buildBodyEntry({ ...typed, weightKg: 78 }, 1.75, base).fatMassKg).toBe(19.5);
});

describe('backup import', () => {
  it('adds only what the device lacks and skips malformed records', () => {
    const backup = parseBackup(
      JSON.stringify({ ...empty, bodyMetrics: [], diet: [meal('a', 1), meal('b', 2), { id: 'x' }] }),
    );
    expect(backup.invalid).toBe(1);
    const missing = missingFromDevice(backup, { ...empty, diet: [meal('a', 1)] });
    expect(missing.diet.map((d) => d.id)).toEqual(['b']);
  });
  it('rejects other files', () => {
    expect(() => parseBackup('[]')).toThrow('備份檔');
    expect(() => parseBackup('hello')).toThrow('備份檔');
  });
});
