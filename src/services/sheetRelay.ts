import {
  CARDIO_HEADERS,
  DIET_HEADERS,
  PendingSyncItem,
  RecordType,
  STRENGTH_HEADERS,
  WATER_HEADERS,
} from '../types/fitness';
import {
  RECORD_TABS,
  SheetAccess,
  SheetTab,
  planRecordChanges,
  sheetDataFromRows,
  waterCells,
} from './googleSheets';

/**
 * Talks to the script in apps-script/fitsync-upload.gs, which the user puts in their own sheet. It
 * runs as the user, so uploading needs no sign-in here.
 */

const TIMEOUT_MS = 45_000;

/** Tabs the script creates when they are missing; Sheet1 has its own layout and must exist. */
const HEADERS: Partial<Record<SheetTab, readonly string[]>> = {
  Cardio_Log: CARDIO_HEADERS,
  Strength_Log: STRENGTH_HEADERS,
  Diet_Log: DIET_HEADERS,
  Water_Log: WATER_HEADERS,
};
const ALL_TABS: SheetTab[] = ['Sheet1', 'Cardio_Log', 'Strength_Log', 'Diet_Log', 'Water_Log'];

/** The address in what was pasted, or an error that says what is wrong with it. */
export function readRelayUrl(text: string): string {
  const url = text.match(/https:\/\/script\.google\.com\/[^\s"'<>]+/)?.[0] ?? '';
  if (/\/exec$/.test(url.split(/[?#]/)[0]) && url.includes('/s/')) return url.split(/[?#]/)[0];
  if (/\/dev\b/.test(url)) {
    throw new Error('這是測試用的網址。請到「部署 → 管理部署作業」，複製結尾是 /exec 的網址。');
  }
  if (url) throw new Error('這是編輯程式的網址。請複製部署後拿到的網址，結尾是 /exec。');
  throw new Error('這不是部署後的網址。網址開頭是 https://script.google.com/，結尾是 /exec。');
}

async function call<T>(url: string, request: object): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let text: string;
  try {
    // Plain text keeps this a simple request: the script cannot answer a CORS preflight.
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(request),
      signal: abort.signal,
    });
    text = await res.text();
  } catch (err) {
    if (abort.signal.aborted) throw new Error('試算表太久沒有回應，請再試一次。');
    throw err;
  } finally {
    clearTimeout(timer);
  }
  let answer: ({ ok: true } & T) | { ok: false; error: string };
  try {
    answer = JSON.parse(text);
  } catch {
    throw new Error(
      '試算表的程式沒有正常回應。如果一直這樣，請檢查部署時「誰可以存取」選的是不是「所有人」。',
    );
  }
  if (!answer.ok) throw new Error(`試算表的程式出錯：${answer.error}`);
  return answer;
}

export const relayHello = (url: string) =>
  call<{ version: number; spreadsheetId: string; name: string }>(url, { action: 'hello' });

async function readTabs<T extends SheetTab>(url: string, tabs: T[]) {
  const answer = await call<{ tabs: Record<T, string[][]> }>(url, {
    action: 'read',
    tabs: tabs.map((name) => ({ name, headers: HEADERS[name] })),
  });
  return answer.tabs;
}

async function applyChanges(url: string, type: RecordType, items: PendingSyncItem[]) {
  const tab = RECORD_TABS[type];
  // Someone may be editing the sheet: when a row is no longer where it was, look again.
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows = (await readTabs(url, [tab]))[tab];
    const { updates, additions, deletions } = planRecordChanges(type, rows, items);
    if (updates.length + additions.length + deletions.length === 0) return;
    const place = (index: number) => ({ row: index + 1, was: rows[index] });
    const { moved } = await call<{ moved?: boolean }>(url, {
      action: 'write',
      tab,
      update: updates.map(({ index, cells }) => ({ ...place(index), cells })),
      add: additions,
      remove: deletions.map(place),
    });
    if (!moved) return;
  }
  throw new Error('試算表正在被修改，請等一下再試。');
}

export const relayAccess = (url: string): SheetAccess => ({
  pull: async () => sheetDataFromRows(await readTabs(url, ALL_TABS)),
  applyChanges: (type, items) => applyChanges(url, type, items),
  appendWater: async (rows) => {
    await call(url, {
      action: 'write',
      tab: 'Water_Log',
      headers: WATER_HEADERS,
      add: rows.map(waterCells),
    });
  },
});
