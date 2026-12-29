import {
  BandLevel,
  BodyMetricEntry,
  CARDIO_HEADERS,
  CardioActivityType,
  CardioEntry,
  DIET_HEADERS,
  DietConfidence,
  DietEntry,
  EquipmentType,
  MealType,
  MuscleGroup,
  STRENGTH_HEADERS,
  StrengthSetEntry,
  WATER_HEADERS,
  WaterEntry,
  WaterTap,
  WorkoutScene,
  bodyMetricToOkokRow,
  normalizeDate,
  normalizeTime,
  parseNumber,
  parseOkokRow,
} from '../types/fitness';

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

let cachedToken: { value: string; expiresAt: number } | null = null;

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
        cachedToken = {
          value: resp.access_token,
          expiresAt: Date.now() + (lifetimeSec - 60) * 1000,
        };
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.type === 'popup_failed_to_open'
              ? 'Google 登入視窗被瀏覽器擋住。請允許彈出式視窗，或改用 Safari / Chrome 開啟網頁版再上傳。'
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
  if (cachedToken && Date.now() >= cachedToken.expiresAt) cachedToken = null;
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
      cachedToken = null;
      throw new Error('Google 登入已過期，請再按一次重新登入。');
    }
    if (res.status === 403) {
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
      mealType: (r[3] as MealType) || '午餐',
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

export async function pullAllFromGoogleSheets(
  spreadsheetId: string,
  token: string,
): Promise<{
  bodyMetrics: BodyMetricEntry[];
  cardio: CardioEntry[];
  strength: StrengthSetEntry[];
  diet: DietEntry[];
  water: WaterEntry[];
}> {
  await ensureWorkoutTabsExist(spreadsheetId, token);

  const [bodyRes, cardioRes, strengthRes, dietRes, waterRes] = await Promise.all([
    sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}/values/Sheet1!A4:S`, token),
    sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}/values/Cardio_Log!A2:N`, token),
    sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}/values/Strength_Log!A2:R`, token),
    sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}/values/Diet_Log!A2:P`, token),
    sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}/values/Water_Log!A2:G`, token),
  ]);

  const bodyMetrics: BodyMetricEntry[] = [];
  for (const row of bodyRes.values || []) {
    const parsed = parseOkokRow(row);
    if (parsed) bodyMetrics.push(parsed);
  }

  const cardio: CardioEntry[] = (cardioRes.values || [])
    .filter((r: string[]) => r.length >= 5 && r[0] && r[0] !== 'id')
    .map((r: string[]) => ({
      id: r[0] || `c_${r[1]}_${r[2]}`,
      date: normalizeDate(r[1] || ''),
      time: normalizeTime(r[2] || '') || '00:00',
      activityType: (r[3] as CardioActivityType) || '其他',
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

  const strength: StrengthSetEntry[] = (strengthRes.values || [])
    .filter((r: string[]) => r.length >= 13 && r[0] && r[0] !== 'id')
    .map((r: string[]) => ({
      id: r[0],
      sessionId: r[1],
      date: normalizeDate(r[2] || ''),
      scene: (r[3] as WorkoutScene) || '健身房',
      equipmentType: (r[4] as EquipmentType) || '機械式',
      exerciseId: r[5],
      exerciseName: r[6],
      primaryMuscle: (r[7] as MuscleGroup) || '胸',
      secondaryMuscles: r[8] ? (r[8].split(',').filter(Boolean) as MuscleGroup[]) : [],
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

  const diet = parseDietRows(dietRes.values || []);
  const water = parseWaterRows(waterRes.values || []);

  return {
    bodyMetrics: bodyMetrics.sort((a, b) => a.date.localeCompare(b.date)),
    cardio: cardio.sort((a, b) => b.date.localeCompare(a.date)),
    strength,
    diet,
    water,
  };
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

async function fetchSheetCsv(spreadsheetId: string, sheetName: string): Promise<string[][]> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId.trim(),
  )}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`無法讀取「${sheetName}」(${res.status})，請確認試算表權限或設定 OAuth Client ID。`);
  }
  const text = await res.text();
  if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
    throw new Error('試算表目前為私人狀態，無法免登入讀取。請填入 Google OAuth Client ID，或將試算表設為「知道連結的任何人皆可檢視」。');
  }
  return parseCsvRows(text);
}

/**
 * Read-only fallback sync using Google Sheets gviz CSV endpoint.
 * Works without OAuth Client ID if the sheet is shared as "Anyone with the link can view".
 */
export async function pullAllFromPublicCsv(spreadsheetId: string): Promise<{
  bodyMetrics: BodyMetricEntry[];
  cardio: CardioEntry[];
  strength: StrengthSetEntry[];
  diet: DietEntry[];
  water: WaterEntry[];
}> {
  const [bodyRows, cardioRows, strengthRows, dietRows, waterRows] = await Promise.all([
    fetchSheetCsv(spreadsheetId, 'Sheet1'),
    fetchSheetCsv(spreadsheetId, 'Cardio_Log'),
    fetchSheetCsv(spreadsheetId, 'Strength_Log'),
    fetchSheetCsv(spreadsheetId, 'Diet_Log').catch(() => [] as string[][]),
    fetchSheetCsv(spreadsheetId, 'Water_Log').catch(() => [] as string[][]),
  ]);

  const bodyMetrics: BodyMetricEntry[] = [];
  for (const row of bodyRows) {
    const parsed = parseOkokRow(row);
    if (parsed) bodyMetrics.push(parsed);
  }

  const cardio: CardioEntry[] = cardioRows
    .slice(1)
    .filter((r) => r.length >= 5 && r[0] && r[0] !== 'id')
    .map((r) => ({
      id: r[0] || `c_${r[1]}_${r[2]}`,
      date: normalizeDate(r[1] || ''),
      time: normalizeTime(r[2] || '') || '00:00',
      activityType: (r[3] as CardioActivityType) || '其他',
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

  const strength: StrengthSetEntry[] = strengthRows
    .slice(1)
    .filter((r) => r.length >= 13 && r[0] && r[0] !== 'id')
    .map((r) => ({
      id: r[0],
      sessionId: r[1],
      date: normalizeDate(r[2] || ''),
      scene: (r[3] as WorkoutScene) || '健身房',
      equipmentType: (r[4] as EquipmentType) || '機械式',
      exerciseId: r[5],
      exerciseName: r[6],
      primaryMuscle: (r[7] as MuscleGroup) || '胸',
      secondaryMuscles: r[8] ? (r[8].split(',').filter(Boolean) as MuscleGroup[]) : [],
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

  const diet = parseDietRows(dietRows.slice(1));
  const water = parseWaterRows(waterRows.slice(1));

  return {
    bodyMetrics: bodyMetrics.sort((a, b) => a.date.localeCompare(b.date)),
    cardio: cardio.sort((a, b) => b.date.localeCompare(a.date)),
    strength,
    diet,
    water,
  };
}

export async function appendBodyMetricRows(
  spreadsheetId: string,
  token: string,
  entries: BodyMetricEntry[],
): Promise<void> {
  await sheetsFetch(
    `${SHEETS_BASE}/${spreadsheetId}/values/Sheet1!A:S:append?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: entries.map(bodyMetricToOkokRow) }),
    },
  );
}

export async function appendCardioRow(
  spreadsheetId: string,
  token: string,
  entry: CardioEntry,
): Promise<void> {
  const row = [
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
  await sheetsFetch(
    `${SHEETS_BASE}/${spreadsheetId}/values/Cardio_Log!A:N:append?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    },
  );
}

export async function appendDietRow(
  spreadsheetId: string,
  token: string,
  entry: DietEntry,
): Promise<void> {
  const row = [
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
  await sheetsFetch(
    `${SHEETS_BASE}/${spreadsheetId}/values/Diet_Log!A:P:append?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    },
  );
}

/** Each row carries the day's running total; `tap` is missing for day totals from older versions. */
export async function appendWaterRows(
  spreadsheetId: string,
  token: string,
  rows: { date: string; totalMl: number; notes?: string; tap?: WaterTap }[],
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
    {
      method: 'POST',
      body: JSON.stringify({
        values: rows.map(({ date, totalMl, notes, tap }) => [
          date,
          totalMl,
          notes ?? '',
          tap?.id ?? '',
          tap?.time ?? '',
          tap?.deltaMl ?? '',
          tap?.undoOf ?? '',
        ]),
      }),
    },
  );
}

export async function appendStrengthRows(
  spreadsheetId: string,
  token: string,
  entries: StrengthSetEntry[],
): Promise<void> {
  if (entries.length === 0) return;
  const rows = entries.map((e) => [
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
  ]);
  await sheetsFetch(
    `${SHEETS_BASE}/${spreadsheetId}/values/Strength_Log!A:R:append?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: rows }),
    },
  );
}
