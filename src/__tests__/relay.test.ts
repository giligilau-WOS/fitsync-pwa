import { beforeEach, describe, expect, it, vi } from 'vitest';
import script from '../../apps-script/fitsync-upload.gs?raw';
import { exportAllDataAsJson, saveSettings, loadSettings } from '../services/localStore';
import { readRelayUrl, relayAccess, relayHello } from '../services/sheetRelay';
import { DietEntry, PendingSyncItem, parseOkokRow } from '../types/fitness';

const URL_ = 'https://script.google.com/macros/s/abc_-123/exec';

/** Enough of a Google sheet to run the real script: fixed grid, errors outside of it. */
class FakeTab {
  cells: string[][];
  constructor(rows: string[][], public maxRows = rows.length + 1, public maxCols = 5) {
    this.cells = rows.map((r) => [...r]);
    this.maxCols = Math.max(maxCols, ...rows.map((r) => r.length));
  }
  at = (r: number, c: number) => this.cells[r]?.[c] ?? '';
  getLastRow = () => this.cells.reduce((n, r, i) => (r.some((c) => c !== '') ? i + 1 : n), 0);
  getLastColumn = () =>
    this.cells.reduce((n, r) => Math.max(n, r.reduce((m, c, i) => (c !== '' ? i + 1 : m), 0)), 0);
  getMaxRows = () => this.maxRows;
  getMaxColumns = () => this.maxCols;
  insertRowsAfter = (_: number, n: number) => void (this.maxRows += n);
  insertColumnsAfter = (_: number, n: number) => void (this.maxCols += n);
  deleteRow = (row: number) => {
    this.cells.splice(row - 1, 1);
    this.maxRows--;
  };
  getRange = (row: number, col: number, rows = 1, cols = 1) => {
    if (row < 1 || rows < 1 || cols < 1) throw new Error('bad range');
    if (row + rows - 1 > this.maxRows || col + cols - 1 > this.maxCols) throw new Error('outside');
    const write = (values: unknown[][]) => {
      if (values.length !== rows || values.some((v) => v.length !== cols)) throw new Error('size');
      values.forEach((line, i) =>
        line.forEach((v, j) => {
          const r = row - 1 + i;
          while (this.cells.length <= r) this.cells.push([]);
          while (this.cells[r].length < col + j) this.cells[r].push('');
          const text = String(v);
          if (text.startsWith('=')) throw new Error('formula');
          this.cells[r][col - 1 + j] = text.replace(/^'/, '');
        }),
      );
    };
    return {
      getDisplayValues: () =>
        Array.from({ length: rows }, (_, i) =>
          Array.from({ length: cols }, (_, j) => this.at(row - 1 + i, col - 1 + j)),
        ),
      setValues: write,
      setValue: (v: unknown) => write([[v]]),
    };
  };
}

let tabs: Record<string, FakeTab>;
let requests: any[];
/** Runs right before the n-th request is handled, to change the sheet behind the app's back. */
let before: Record<number, () => void>;

beforeEach(() => {
  tabs = { Sheet1: new FakeTab([['說明'], [''], ['日期', '時間', '體重(公斤)']]) };
  requests = [];
  before = {};
  const book = {
    getId: () => 'SID',
    getName: () => '我的減重',
    getNumSheets: () => Object.keys(tabs).length,
    getSheetByName: (n: string) => tabs[n] ?? null,
    insertSheet: (n: string) => (tabs[n] = new FakeTab([], 1000, 26)),
  };
  let locked = false;
  const lock = {
    waitLock: () => {
      if (locked) throw new Error('busy');
      locked = true;
    },
    hasLock: () => locked,
    releaseLock: () => void (locked = false),
  };
  const output = (text: string) => ({ text, setMimeType: () => ({ text }) });
  const doPost = new Function(
    'SpreadsheetApp',
    'LockService',
    'ContentService',
    `${script}\nreturn doPost;`,
  )(
    { getActiveSpreadsheet: () => book, flush: () => {} },
    { getScriptLock: () => lock },
    { createTextOutput: output, MimeType: { JSON: 'json' } },
  );
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    before[requests.length]?.();
    requests.push(JSON.parse(String(init.body)));
    return new Response(doPost({ postData: { contents: init.body } }).text);
  });
});

const access = relayAccess(URL_);
const meal = (id: string, kcal: number, foodName = id): DietEntry => ({
  id, date: '2026-05-07', time: '12:00', mealType: '午餐', foodName,
  caloriesKcal: kcal, proteinG: 1, carbsG: 1, fatG: 1, source: 'manual',
});
const add = (payload: unknown, more: object = {}) => ({ payload, ...more }) as PendingSyncItem;
const mealIds = () => tabs.Diet_Log.cells.map((r) => r[0]);

describe('upload script', () => {
  it('says which sheet it belongs to', async () => {
    expect(await relayHello(URL_)).toMatchObject({ spreadsheetId: 'SID', name: '我的減重' });
  });

  it('creates missing tabs with headers and reads them back empty', async () => {
    const data = await access.pull();
    expect(Object.keys(tabs)).toHaveLength(5);
    expect(tabs.Diet_Log.cells[0][0]).toBe('id');
    expect(data).toEqual({ bodyMetrics: [], cardio: [], strength: [], diet: [], water: [] });
  });

  it('adds, edits and deletes the right rows', async () => {
    await access.pull();
    await access.applyChanges('diet', ['a', 'b', 'c', 'd'].map((id) => add(meal(id, 100))));
    await access.applyChanges('diet', [
      add(meal('a', 100), { op: 'delete', before: meal('a', 100) }),
      add(meal('b', 250), { op: 'update', before: meal('b', 100) }),
      add(meal('c', 100), { op: 'delete', before: meal('c', 100) }),
      add(meal('e', 5)),
    ]);
    expect(mealIds()).toEqual(['id', 'b', 'd', 'e']);
    expect((await access.pull()).diet.find((d) => d.id === 'b')?.caloriesKcal).toBe(250);
  });

  it('does not write a record twice when an upload is repeated', async () => {
    await access.pull();
    await access.applyChanges('diet', [add(meal('a', 100))]);
    await access.applyChanges('diet', [add(meal('a', 100))]);
    expect(mealIds()).toEqual(['id', 'a']);
  });

  it('looks again when rows moved between reading and writing', async () => {
    await access.pull();
    await access.applyChanges('diet', ['a', 'b', 'c'].map((id) => add(meal(id, 100))));
    before[requests.length + 1] = () => tabs.Diet_Log.deleteRow(2);
    await access.applyChanges('diet', [
      add(meal('b', 100), { op: 'delete', before: meal('b', 100) }),
    ]);
    expect(mealIds()).toEqual(['id', 'c']);
  });

  it('keeps scale readings a weight-only entry did not measure', async () => {
    tabs.Sheet1 = new FakeTab([['日期'], ['2026-05-07', '6:30', '80', '26', '25']]);
    const typed = parseOkokRow(['2026-05-07', '06:30', 79.5])!;
    await access.applyChanges('body', [add(typed)]);
    expect(tabs.Sheet1.cells).toHaveLength(2);
    expect(tabs.Sheet1.cells[1].slice(2, 5)).toEqual(['79.5', '26', '25']);
  });

  it('adds drinks below the last one, ignoring columns the user added', async () => {
    tabs.Water_Log = new FakeTab([
      ['date', 'total_ml', 'notes', '', '', '', '', '我的欄位'],
      ['2026-05-07', '500'],
      ['', '', '', '', '', '', '', '小計'],
    ]);
    const tap = { id: 'w1', date: '2026-05-07', time: '09:00', deltaMl: 300 };
    await access.appendWater([{ date: '2026-05-07', totalMl: 800, tap }]);
    expect(tabs.Water_Log.cells[2].slice(0, 6)).toEqual(['2026-05-07', '800', '', 'w1', '09:00', '300']);
    expect(tabs.Water_Log.cells[2][7]).toBe('小計');
    expect((await access.pull()).water[0]).toMatchObject({ totalMl: 800, taps: [tap] });
  });

  it('writes text that looks like a formula as text', async () => {
    await access.pull();
    await access.applyChanges('diet', [add(meal('a', 1, '=1+1'))]);
    expect((await access.pull()).diet[0].foodName).toBe('=1+1');
  });

  it('only touches the tabs of the app', async () => {
    tabs.私人 = new FakeTab([['x']]);
    for (const name of ['私人', 'constructor']) {
      const res = await fetch(URL_, {
        body: JSON.stringify({ action: 'write', tab: name, add: [['y']] }),
      });
      expect(await res.json()).toMatchObject({ ok: false });
    }
    expect(tabs.私人.cells).toEqual([['x']]);
  });

  it('reports errors, also when the answer is a web page', async () => {
    delete tabs.Sheet1;
    await expect(access.pull()).rejects.toThrow('Sheet1');
    vi.stubGlobal('fetch', async () => new Response('<html>'));
    await expect(access.pull()).rejects.toThrow('沒有正常回應');
  });
});

describe('upload address', () => {
  it('is found in what was pasted', () => {
    expect(readRelayUrl(`  網址：${URL_}?x=1 `)).toBe(URL_);
    const work = 'https://script.google.com/a/macros/example.com/s/abc/exec';
    expect(readRelayUrl(work)).toBe(work);
  });

  it.each([
    ['https://script.google.com/macros/s/abc/dev', '測試用'],
    ['https://script.google.com/u/0/home/projects/abc/edit', '編輯程式'],
    ['https://docs.google.com/spreadsheets/d/abc/edit', '不是部署後'],
    ['https://script.google.com.example.com/macros/s/abc/exec', '不是部署後'],
    ['', '不是部署後'],
  ])('is refused when it is something else: %s', (text, message) => {
    expect(() => readRelayUrl(text)).toThrow(message);
  });

  it('stays out of backups', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    saveSettings({ ...loadSettings(), relayUrl: URL_ });
    expect(loadSettings().relayUrl).toBe(URL_);
    expect(exportAllDataAsJson()).not.toContain('script.google.com');
  });
});
