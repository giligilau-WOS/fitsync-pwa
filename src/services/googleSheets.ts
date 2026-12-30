import { readCardioType } from '../data/cardio';
import {
  BandLevel,
  BodyMetricEntry,
  CARDIO_HEADERS,
  CardioEntry,
  DIET_HEADERS,
  DietConfidence,
  DietEntry,
  EquipmentType,
  MealType,
  MuscleGroup,
  PendingSyncItem,
  RecordEntry,
  RecordType,
  STRENGTH_HEADERS,
  StrengthSetEntry,
  WATER_HEADERS,
  WaterEntry,
  WaterTap,
  WorkoutScene,
  bodyMetricToOkokRow,
  mealTypeAt,
  normalizeDate,
  normalizeTime,
  parseNumber,
  parseOkokRow,
  isKnownMuscle,
  readMuscles,
} from '../types/fitness';
import { SheetData, bodyKey } from './pendingMerge';

export type SheetTab = 'Sheet1' | 'Cardio_Log' | 'Strength_Log' | 'Diet_Log' | 'Water_Log';

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

const TOKEN_KEY = 'fitsync_google_token_v1';

interface Token {
  value: string;
  expiresAt: number;
}

function readToken(): Token | null {
  try {
    const token = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as Token | null;
    return token?.value && Number.isFinite(token.expiresAt) ? token : null;
  } catch {
    return null;
  }
}

/**
 * Kept on the phone until it expires, an hour at most: iOS closes the app in the background, and
 * without this every reopening would need a new sign-in.
 */
let cachedToken: Token | null = readToken();

function rememberToken(token: Token | null): void {
  cachedToken = token;
  try {
    if (token) localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage is full or blocked; the token still works until the app is closed.
  }
}

/** Call before the user taps upload: mobile browsers block the login popup if it opens late. */
export function preloadGoogleLogin(): void {
  loadGisScript().catch(() => {});
}

function loadGisScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as unknown as Record<string, unknown>).google) {
      resolve();
      return;
    }
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('無法載入 Google 登入模組')));
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove(); // let the next attempt load it again
      reject(new Error('無法載入 Google 登入模組，請檢查網路或廣告阻擋設定'));
    };
    document.head.appendChild(script);
  });
}

export async function requestGoogleAccessToken(clientId: string): Promise<string> {
  if (!clientId.trim()) {
    throw new Error('尚未填寫 Google OAuth Client ID，目前只能讀取試算表，無法上傳。');
  }
  await loadGisScript();
  return new Promise((resolve, reject) => {
    const google = (window as unknown as {
      google: {
        accounts: {
          oauth2: {
            initTokenClient: (config: {
              client_id: string;
              scope: string;
              callback: (resp: {
                access_token?: string;
                expires_in?: number | string;
                error?: string;
              }) => void;
              error_callback: (err: { type?: string }) => void;
            }) => { requestAccessToken: () => void };
          };
        };
      };
    }).google;

    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(`Google 授權失敗${resp.error ? `：${resp.error}` : ''}`));
          return;
        }
        // Refresh a minute early so a token never expires mid-upload.
        const lifetimeSec = Number(resp.expires_in) || 3600;
        rememberToken({
          value: resp.access_token,
          expiresAt: Date.now() + (lifetimeSec - 60) * 1000,
        });
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.type === 'popup_failed_to_open'
              ? 'Google 登入視窗沒有打開，請再按一次。還是不行的話，請允許彈出式視窗，或改用 Safari / Chrome 開啟網頁版。'
              : err.type === 'popup_closed'
                ? 'Google 登入視窗已關閉，尚未完成登入。請再按一次。'
                : `Google 登入失敗${err.type ? `：${err.type}` : ''}`,
          ),
        );
      },
    });
    client.requestAccessToken();
  });
}

export function getCachedGoogleToken(): string | null {
  if (cachedToken && Date.now() >= cachedToken.expiresAt) rememberToken(null);
  return cachedToken?.value ?? null;
}

async function sheetsFetch(url: string, token: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    if (res.status === 401) {
      rememberToken(null);
      throw new Error('Google 登入已過期，請再按一次重新登入。');
    }
    if (res.status === 403) {
      rememberToken(null); // the next sign-in can then be with another account
      throw new Error('沒有這份試算表的編輯權限，請確認登入的 Google 帳號，且 Google Cloud 已啟用 Sheets API。');
    }
    if (res.status === 404) {
      throw new Error('找不到這份試算表，請檢查試算表 ID。');
    }
    const errText = await res.text();
    throw new Error(`Google Sheets API 錯誤 (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function ensureWorkoutTabsExist(spreadsheetId: string, token: string): Promise<void> {
  const meta = await sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}?fields=sheets.properties.title`, token);
  const existingTitles = new Set<string>(
    (meta.sheets || []).map((s: { properties: { title: string } }) => s.properties.title),
  );

  const requiredTabs = [
    { title: 'Cardio_Log', headers: [...CARDIO_HEADERS] },
    { title: 'Strength_Log', headers: [...STRENGTH_HEADERS] },
    { title: 'Diet_Log', headers: [...DIET_HEADERS] },
    { title: 'Water_Log', headers: [...WATER_HEADERS] },
    { title: 'Workout_Templates', headers: ['template_id', 'template_name', 'scene', 'muscle_groups', 'exercises_json'] },
  ];

  const addRequests = requiredTabs
    .filter((t) => !existingTitles.has(t.title))
    .map((t) => ({ addSheet: { properties: { title: t.title } } }));

  if (addRequests.length > 0) {
    await sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({ requests: addRequests }),
    });
  }

  for (const t of requiredTabs) {
    if (!existingTitles.has(t.title)) {
      await sheetsFetch(
        `${SHEETS_BASE}/${spreadsheetId}/values/${encodeURIComponent(t.title)}!A1?valueInputOption=USER_ENTERED`,
        token,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [t.headers] }),
        },
      );
    }
  }
}

export function parseWaterRows(rows: string[][]): WaterEntry[] {
  const byDate = new Map<string, WaterEntry>();
  for (const r of rows) {
    const rawDate = (r[0] || '').trim();
    if (!/^\d{4}[/-]\d{1,2}[/-]\d{1,2}/.test(rawDate)) continue;
    const date = normalizeDate(rawDate);
    const taps = byDate.get(date)?.taps ?? [];
    if (r[3]) {
      taps.push({
        id: r[3],
        date,
        time: normalizeTime(r[4] || ''),
        deltaMl: Math.round(parseNumber(r[5])),
        undoOf: r[6] || undefined,
      });
    }
    byDate.set(date, {
      id: date,
      date,
      totalMl: Math.max(0, Math.round(parseNumber(r[1]))),
      notes: r[2] || undefined,
      taps: taps.length > 0 ? taps : undefined,
    });
  }
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function parseDietRows(rows: string[][]): DietEntry[] {
  return rows
    .filter((r) => r.length >= 7 && r[0] && r[0] !== 'id')
    .map((r) => ({
      id: r[0] || `d_${r[1]}_${r[2]}`,
      date: normalizeDate(r[1] || ''),
      time: normalizeTime(r[2] || '') || '12:00',
      mealType: (r[3] as MealType) || mealTypeAt(normalizeTime(r[2] || '') || '12:00'),
      foodName: r[4] || '',
      portionNote: r[5] || undefined,
      caloriesKcal: parseNumber(r[6]),
      proteinG: parseNumber(r[7]),
      carbsG: parseNumber(r[8]),
      fatG: parseNumber(r[9]),
      fiberG: r[10] ? parseNumber(r[10]) : undefined,
      sugarG: r[11] ? parseNumber(r[11]) : undefined,
      sodiumMg: r[12] ? parseNumber(r[12]) : undefined,
      confidence: (r[13] as DietConfidence) || undefined,
      source: (r[14] === 'gemini_photo' ? 'gemini_photo' : 'manual') as 'gemini_photo' | 'manual',
      notes: r[15] || undefined,
    }))
    .sort((a, b) => {
      const cmp = b.date.localeCompare(a.date);
      return cmp !== 0 ? cmp : b.time.localeCompare(a.time);
    });
}

function parseCardioRows(rows: string[][]): CardioEntry[] {
  return rows
    .filter((r) => r.length >= 5 && r[0] && r[0] !== 'id')
    .map((r) => ({
      id: r[0] || `c_${r[1]}_${r[2]}`,
      date: normalizeDate(r[1] || ''),
      time: normalizeTime(r[2] || '') || '00:00',
      activityType: readCardioType(r[3] || '', r[13]),
      durationMin: parseNumber(r[4]),
      activeKcal: parseNumber(r[5]),
      totalKcal: r[6] ? parseNumber(r[6]) : undefined,
      avgHr: r[7] ? parseNumber(r[7]) : undefined,
      maxHr: r[8] ? parseNumber(r[8]) : undefined,
      distanceKm: r[9] ? parseNumber(r[9]) : undefined,
      avgPace: r[10] || undefined,
      rpe: r[11] ? parseNumber(r[11]) : undefined,
      source: (r[12] as 'gemini_ocr' | 'manual') || 'manual',
      notes: r[13] || undefined,
    }));
}

function parseStrengthRows(rows: string[][]): StrengthSetEntry[] {
  return rows
    .filter((r) => r.length >= 13 && r[0] && r[0] !== 'id')
    .map((r) => ({ r, primary: readMuscles(r[7] || '') }))
    .map(({ r, primary }) => ({
      id: r[0],
      sessionId: r[1],
      date: normalizeDate(r[2] || ''),
      scene: (r[3] as WorkoutScene) || '健身房',
      equipmentType: (r[4] as EquipmentType) || '機械式',
      exerciseId: r[5],
      exerciseName: r[6],
      primaryMuscle: primary.find(isKnownMuscle) ?? primary[0] ?? '胸',
      secondaryMuscles: readMuscles(r[8] || ''),
      setNumber: parseNumber(r[9]),
      weightKg: parseNumber(r[10]),
      bandLevel: (r[11] as BandLevel) || undefined,
      reps: parseNumber(r[12]),
      isTimeBased: r[13] === 'true' || r[13] === 'TRUE',
      estimated1Rm: parseNumber(r[14]),
      volumeKg: parseNumber(r[15]),
      rpe: r[16] ? parseNumber(r[16]) : undefined,
      notes: r[17] || undefined,
    }));
}

/** Records from the rows of the five tabs. Header rows are recognised and skipped. */
export function sheetDataFromRows(tabs: Record<SheetTab, string[][]>): SheetData {
  const records = (tab: SheetTab, header: string) =>
    tabs[tab].filter((r, i) => i > 0 || r[0]?.trim().toLowerCase() !== header);
  return {
    bodyMetrics: tabs.Sheet1.flatMap((r) => parseOkokRow(r) ?? []).sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
    cardio: parseCardioRows(records('Cardio_Log', 'id')).sort((a, b) =>
      b.date.localeCompare(a.date),
    ),
    strength: parseStrengthRows(records('Strength_Log', 'id')),
    diet: parseDietRows(records('Diet_Log', 'id')),
    water: parseWaterRows(records('Water_Log', 'date')),
  };
}

export async function pullAllFromGoogleSheets(
  spreadsheetId: string,
  token: string,
): Promise<SheetData> {
  await ensureWorkoutTabsExist(spreadsheetId, token);
  const read = async (range: string): Promise<string[][]> =>
    (await sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}/values/${range}`, token)).values || [];
  const [Sheet1, Cardio_Log, Strength_Log, Diet_Log, Water_Log] = await Promise.all([
    read('Sheet1!A4:S'),
    read('Cardio_Log!A2:N'),
    read('Strength_Log!A2:R'),
    read('Diet_Log!A2:P'),
    read('Water_Log!A2:G'),
  ]);
  return sheetDataFromRows({ Sheet1, Cardio_Log, Strength_Log, Diet_Log, Water_Log });
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
}

class SheetTabError extends Error {}

async function fetchSheetCsv(
  spreadsheetId: string,
  sheetName: string,
  query = '',
): Promise<string[][]> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId.trim(),
  )}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}${query}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new SheetTabError(`無法讀取「${sheetName}」(${res.status})，請確認試算表權限或設定 OAuth Client ID。`);
  }
  const text = await res.text();
  if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
    throw new Error('試算表目前為私人狀態，無法免登入讀取。請填入 Google OAuth Client ID，或將試算表設為「知道連結的任何人皆可檢視」。');
  }
  return parseCsvRows(text);
}

/**
 * Rows of a log tab without its header, or null when the tab is missing. Google may answer a
 * request for a missing tab with the first tab instead, so the header has to match.
 */
async function fetchLogTab(
  spreadsheetId: string,
  sheetName: string,
  headers: readonly string[],
): Promise<string[][] | null> {
  let rows: string[][];
  try {
    rows = await fetchSheetCsv(spreadsheetId, sheetName, '&headers=1');
  } catch (err) {
    if (err instanceof SheetTabError) return null;
    throw err;
  }
  const matches = headers.slice(0, 2).every((h, i) => rows[0]?.[i]?.trim().toLowerCase() === h);
  return matches ? rows.slice(1) : null;
}

/**
 * Read-only fallback sync using Google Sheets gviz CSV endpoint.
 * Works without OAuth Client ID if the sheet is shared as "Anyone with the link can view".
 */
export async function pullAllFromPublicCsv(spreadsheetId: string): Promise<SheetData & { missingTabs: string[] }> {
  const [bodyRows, cardioRows, strengthRows, dietRows, waterRows] = await Promise.all([
    fetchSheetCsv(spreadsheetId, 'Sheet1'),
    fetchLogTab(spreadsheetId, 'Cardio_Log', CARDIO_HEADERS),
    fetchLogTab(spreadsheetId, 'Strength_Log', STRENGTH_HEADERS),
    fetchLogTab(spreadsheetId, 'Diet_Log', DIET_HEADERS),
    fetchLogTab(spreadsheetId, 'Water_Log', WATER_HEADERS),
  ]);

  const missingTabs = Object.entries({
    Cardio_Log: cardioRows,
    Strength_Log: strengthRows,
    Diet_Log: dietRows,
    Water_Log: waterRows,
  })
    .filter(([, rows]) => rows === null)
    .map(([name]) => name);

  return {
    ...sheetDataFromRows({
      Sheet1: bodyRows,
      Cardio_Log: cardioRows ?? [],
      Strength_Log: strengthRows ?? [],
      Diet_Log: dietRows ?? [],
      Water_Log: waterRows ?? [],
    }),
    missingTabs,
  };
}

export type Cell = string | number | null;

function cardioRow(entry: CardioEntry): Cell[] {
  return [
    entry.id,
    entry.date,
    entry.time,
    entry.activityType,
    entry.durationMin,
    entry.activeKcal,
    entry.totalKcal ?? '',
    entry.avgHr ?? '',
    entry.maxHr ?? '',
    entry.distanceKm ?? '',
    entry.avgPace ?? '',
    entry.rpe ?? '',
    entry.source,
    entry.notes ?? '',
  ];
}

function dietRow(entry: DietEntry): Cell[] {
  return [
    entry.id,
    entry.date,
    entry.time,
    entry.mealType,
    entry.foodName,
    entry.portionNote ?? '',
    entry.caloriesKcal,
    entry.proteinG,
    entry.carbsG,
    entry.fatG,
    entry.fiberG ?? '',
    entry.sugarG ?? '',
    entry.sodiumMg ?? '',
    entry.confidence ?? '',
    entry.source,
    entry.notes ?? '',
  ];
}

function strengthRow(e: StrengthSetEntry): Cell[] {
  return [
    e.id,
    e.sessionId,
    e.date,
    e.scene,
    e.equipmentType,
    e.exerciseId,
    e.exerciseName,
    e.primaryMuscle,
    e.secondaryMuscles.join(','),
    e.setNumber,
    e.weightKg,
    e.bandLevel ?? '',
    e.reps,
    e.isTimeBased ? 'true' : 'false',
    e.estimated1Rm,
    e.volumeKg,
    e.rpe ?? '',
    e.notes ?? '',
  ];
}

export const RECORD_TABS: Record<RecordType, SheetTab> = {
  body: 'Sheet1',
  cardio: 'Cardio_Log',
  strength: 'Strength_Log',
  diet: 'Diet_Log',
};

function recordRow(type: RecordType, entry: RecordEntry): Cell[] {
  switch (type) {
    case 'body':
      return bodyMetricToOkokRow(entry as BodyMetricEntry);
    case 'cardio':
      return cardioRow(entry as CardioEntry);
    case 'strength':
      return strengthRow(entry as StrengthSetEntry);
    case 'diet':
      return dietRow(entry as DietEntry);
  }
}

/** Index of the row holding `entry`, or -1. Prefers an exact match when a key is repeated. */
function findRecordRow(type: RecordType, rows: string[][], entry: RecordEntry): number {
  if (type !== 'body') {
    const dateCol = type === 'strength' ? 2 : 1;
    const exact = rows.findIndex(
      (r) => r[0] === entry.id && normalizeDate(r[dateCol] || '') === entry.date,
    );
    return exact >= 0 ? exact : rows.findIndex((r) => r[0] === entry.id);
  }
  const target = entry as BodyMetricEntry;
  const parsed = rows.map((r) => parseOkokRow(r));
  const sameKey = (x: BodyMetricEntry | null) => x !== null && bodyKey(x) === bodyKey(target);
  const exact = parsed.findIndex((x) => sameKey(x) && x?.weightKg === target.weightKg);
  return exact >= 0 ? exact : parsed.findIndex(sameKey);
}

/** What has to be written for the queued changes, given the rows of the tab. Indexes count from 0. */
export function planRecordChanges(type: RecordType, rows: string[][], items: PendingSyncItem[]) {
  const updates: { index: number; cells: Cell[] }[] = [];
  const additions: Cell[][] = [];
  const deletions = new Set<number>();

  for (const { op, payload, before } of items) {
    const entry = payload as RecordEntry;
    let index = before ? findRecordRow(type, rows, before) : -1;
    if (op === 'delete') {
      if (index >= 0) deletions.add(index);
      continue;
    }
    if (index < 0) index = findRecordRow(type, rows, entry);
    const cells = recordRow(type, entry);
    if (index < 0) {
      additions.push(cells);
    } else {
      updates.push({
        index,
        // A new weigh-in at an existing time only replaces what was measured (null = keep).
        cells: type === 'body' && !op ? cells.map((c) => (c === '' ? null : c)) : cells,
      });
    }
  }
  return { updates, additions, deletions: [...deletions] };
}

/**
 * Write queued additions, edits and deletes of one record type. Rows are looked up right before
 * writing, and records already present are updated in place, so repeating a call is harmless.
 */
export async function applyRecordChanges(
  spreadsheetId: string,
  token: string,
  type: RecordType,
  items: PendingSyncItem[],
): Promise<void> {
  const tab = RECORD_TABS[type];
  const res = await sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}/values/${tab}!A1:S`, token);
  const { updates, additions, deletions } = planRecordChanges(type, res.values || [], items);

  if (updates.length > 0) {
    await sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}/values:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: updates.map(({ index, cells }) => ({
          range: `${tab}!A${index + 1}:${String.fromCharCode(64 + cells.length)}${index + 1}`,
          values: [cells],
        })),
      }),
    });
  }
  if (additions.length > 0) {
    const lastCol = String.fromCharCode(64 + additions[0].length);
    await sheetsFetch(
      `${SHEETS_BASE}/${spreadsheetId}/values/${tab}!A:${lastCol}:append?valueInputOption=USER_ENTERED`,
      token,
      { method: 'POST', body: JSON.stringify({ values: additions }) },
    );
  }
  if (deletions.length > 0) {
    const meta = await sheetsFetch(
      `${SHEETS_BASE}/${spreadsheetId}?fields=sheets.properties(title,sheetId)`,
      token,
    );
    const sheet = (meta.sheets || []).find(
      (x: { properties: { title: string } }) => x.properties.title === tab,
    );
    if (!sheet) throw new Error(`找不到「${tab}」分頁`);
    // Bottom up, so earlier deletions do not shift the rows still to be deleted.
    const requests = deletions
      .sort((a, b) => b - a)
      .map((index) => ({
        deleteDimension: {
          range: {
            sheetId: sheet.properties.sheetId,
            dimension: 'ROWS',
            startIndex: index,
            endIndex: index + 1,
          },
        },
      }));
    await sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({ requests }),
    });
  }
}

/** One drink. Each row carries the day's running total; older versions wrote only that. */
export interface WaterRow {
  date: string;
  totalMl: number;
  notes?: string;
  tap?: WaterTap;
}

export const waterCells = ({ date, totalMl, notes, tap }: WaterRow): Cell[] => [
  date,
  totalMl,
  notes ?? '',
  tap?.id ?? '',
  tap?.time ?? '',
  tap?.deltaMl ?? '',
  tap?.undoOf ?? '',
];

export async function appendWaterRows(
  spreadsheetId: string,
  token: string,
  rows: WaterRow[],
): Promise<void> {
  // Sheets created by older versions only have the first three headers.
  await sheetsFetch(
    `${SHEETS_BASE}/${spreadsheetId}/values/Water_Log!A1:G1?valueInputOption=USER_ENTERED`,
    token,
    { method: 'PUT', body: JSON.stringify({ values: [WATER_HEADERS] }) },
  );
  await sheetsFetch(
    `${SHEETS_BASE}/${spreadsheetId}/values/Water_Log!A:G:append?valueInputOption=USER_ENTERED`,
    token,
    { method: 'POST', body: JSON.stringify({ values: rows.map(waterCells) }) },
  );
}

/** Reads and writes the sheet: with a Google sign-in, or through the user's own script. */
export interface SheetAccess {
  pull: () => Promise<SheetData>;
  applyChanges: (type: RecordType, items: PendingSyncItem[]) => Promise<void>;
  appendWater: (rows: WaterRow[]) => Promise<void>;
}

export const googleAccess = (spreadsheetId: string, token: string): SheetAccess => ({
  pull: () => pullAllFromGoogleSheets(spreadsheetId, token),
  applyChanges: (type, items) => applyRecordChanges(spreadsheetId, token, type, items),
  appendWater: (rows) => appendWaterRows(spreadsheetId, token, rows),
});
