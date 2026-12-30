import {
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  PendingSyncItem,
  RecordEntry,
  RecordType,
  StrengthSetEntry,
  WaterEntry,
  WaterTap,
} from '../types/fitness';

export interface SheetData {
  bodyMetrics: BodyMetricEntry[];
  cardio: CardioEntry[];
  strength: StrengthSetEntry[];
  diet: DietEntry[];
  water: WaterEntry[];
}

/** Sheets may return 06:30 as 6:30 or 06:30:00, so compare on date + HH:mm. */
export function bodyKey(b: { date: string; time: string }): string {
  const m = b.time.match(/^(\d{1,2}):(\d{2})/);
  return `${b.date}_${m ? `${m[1].padStart(2, '0')}:${m[2]}` : b.time}`;
}

/** Identifies a record in the sheet. Weigh-ins have no id column, so date + time is used. */
export function entryKey(type: RecordType, entry: RecordEntry): string {
  return type === 'body' ? bodyKey(entry as BodyMetricEntry) : entry.id;
}

/** Fill readings the newer weigh-in lacks (0) from the older one taken at the same time. */
export function mergeBody(older: BodyMetricEntry, newer: BodyMetricEntry): BodyMetricEntry {
  const measured = Object.entries(newer).filter(([, value]) => value !== 0);
  return { ...older, ...Object.fromEntries(measured) };
}

function sameRecord(a: RecordEntry, b: RecordEntry): boolean {
  const norm = (v: unknown) => (Array.isArray(v) ? v.join(',') : v || '');
  const left = a as unknown as Record<string, unknown>;
  const right = b as unknown as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])]
    .filter((key) => key !== 'id')
    .every((key) => norm(left[key]) === norm(right[key]));
}

/** Apply queued additions, edits and deletes of one type to the sheet's records. */
function overlay<T extends RecordEntry>(
  type: RecordType,
  pulled: T[],
  pending: PendingSyncItem[],
): T[] {
  // Keep a list: sheets filled in by hand may repeat an id, and both rows should stay visible.
  let result = [...pulled];
  for (const item of pending.filter((p) => p.type === type)) {
    const { before, op } = item;
    if (before) result = result.filter((x) => entryKey(type, x) !== entryKey(type, before));
    if (op === 'delete') continue;
    const entry = item.payload as T;
    const isSame = (x: T) => entryKey(type, x) === entryKey(type, entry);
    const existing = result.find(isSame);
    result = result.filter((x) => !isSame(x));
    result.push(
      type === 'body' && !op && existing
        ? (mergeBody(existing as BodyMetricEntry, entry as BodyMetricEntry) as T)
        : entry,
    );
  }
  return result;
}

/**
 * Water is queued as one item per tap and added to whatever total the sheet holds, so a
 * device that has not seen the latest total cannot overwrite it.
 */
export function addPendingWater(baseMl: number, pending: (WaterEntry | WaterTap)[]): number {
  return pending.reduce(
    (total, w) =>
      isWaterTap(w)
        ? Math.max(0, total + w.deltaMl)
        : Math.max(total, w.totalMl), // queued by an older version as a day total
    baseMl,
  );
}

export function isWaterTap(w: PendingSyncItem['payload']): w is WaterTap {
  return 'deltaMl' in w;
}

/** One entry per date: the sheet's total plus every pending tap for that date. */
export function mergeWater(sheet: WaterEntry[], pending: PendingSyncItem[]): WaterEntry[] {
  const byDate = new Map(sheet.map((w) => [w.date, w]));
  for (const date of new Set(pending.map((p) => p.payload.date))) {
    const items = pending
      .filter((p) => p.payload.date === date)
      .map((p) => p.payload as WaterEntry | WaterTap);
    const base = byDate.get(date);
    byDate.set(date, {
      id: date,
      date,
      totalMl: addPendingWater(base?.totalMl ?? 0, items),
      notes: base?.notes,
      taps: [...(base?.taps ?? []), ...items.filter(isWaterTap)],
    });
  }
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Drinks to list for a day, without deleted ones, ordered by time. `otherMl` is the part of
 * the total no listed drink explains, e.g. day totals from before drinks had a time.
 */
export function listWaterTaps(day: WaterEntry | undefined): { taps: WaterTap[]; otherMl: number } {
  const all = day?.taps ?? [];
  const undone = new Set(all.map((t) => t.undoOf).filter(Boolean));
  const taps = all
    .filter((t) => !t.undoOf && !undone.has(t.id))
    .sort((a, b) => a.time.localeCompare(b.time));
  return { taps, otherMl: (day?.totalMl ?? 0) - taps.reduce((sum, t) => sum + t.deltaMl, 0) };
}

/** Put records that have not been uploaded yet back on top of freshly pulled sheet data. */
export function mergePendingIntoPulled(pulled: SheetData, queued: PendingSyncItem[]): SheetData {
  // The same item may be listed twice, or be in the sheet already; count it once.
  const pending = settleQueue([...new Map(queued.map((p) => [p.id, p])).values()], pulled);

  return {
    bodyMetrics: overlay('body', pulled.bodyMetrics, pending).sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
    cardio: overlay('cardio', pulled.cardio, pending).sort((a, b) => b.date.localeCompare(a.date)),
    strength: overlay('strength', pulled.strength, pending),
    diet: overlay('diet', pulled.diet, pending).sort(
      (a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time),
    ),
    water: mergeWater(
      pulled.water,
      pending.filter((p) => p.type === 'water'),
    ),
  };
}

/** True when the sheet already reflects this item, e.g. an earlier upload whose reply was lost. */
export function isAlreadyInSheet(item: PendingSyncItem, sheet: SheetData): boolean {
  const { type, payload, op, before } = item;
  if (type === 'water') {
    const day = sheet.water.find((x) => x.date === payload.date);
    return isWaterTap(payload)
      ? Boolean(day?.taps?.some((t) => t.id === payload.id))
      : day?.totalMl === (payload as WaterEntry).totalMl;
  }

  const entry = payload as RecordEntry;
  const records: Record<RecordType, RecordEntry[]> = {
    body: sheet.bodyMetrics,
    cardio: sheet.cardio,
    strength: sheet.strength,
    diet: sheet.diet,
  };
  const find = (e: RecordEntry) =>
    records[type].filter((x) => entryKey(type, x) === entryKey(type, e));

  if (op === 'delete') return find(before ?? entry).length === 0;
  if (op === 'update') {
    const moved = before && entryKey(type, before) !== entryKey(type, entry);
    if (moved && find(before).length > 0) return false;
    return find(entry).some((x) => sameRecord(x, entry));
  }
  if (type === 'body') {
    const b = entry as BodyMetricEntry;
    return (find(b) as BodyMetricEntry[]).some(
      (x) => x.weightKg === b.weightKg && x.bodyFatPct === b.bodyFatPct,
    );
  }
  return find(entry).length > 0;
}

/**
 * Combine an edit or delete with the queued change it follows, when that one never reached the
 * sheet. Null when nothing is left to write (added, then deleted).
 */
export function foldChange(earlier: PendingSyncItem, later: PendingSyncItem): PendingSyncItem | null {
  if (earlier.op) return { ...later, before: earlier.before };
  if (later.op === 'delete') return null;
  const { op: _op, before: _before, ...added } = later;
  return added;
}

/** What still has to be written, given what the sheet holds now. */
export function settleQueue(items: PendingSyncItem[], sheet: SheetData): PendingSyncItem[] {
  const todo: PendingSyncItem[] = [];
  for (const item of items) {
    const { type, before } = item;
    const i = before
      ? todo.findIndex(
          (x) =>
            x.type === type &&
            x.op !== 'delete' &&
            entryKey(type as RecordType, x.payload as RecordEntry) ===
              entryKey(type as RecordType, before),
        )
      : -1;
    const change = i >= 0 ? foldChange(todo.splice(i, 1)[0], item) : item;
    if (change && !isAlreadyInSheet(change, sheet)) todo.push(change);
  }
  return todo;
}
