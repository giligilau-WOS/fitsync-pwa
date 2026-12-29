import {
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  PendingSyncItem,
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

function overlay<T>(pulled: T[], pending: T[], key: (entry: T) => string): T[] {
  const byKey = new Map(pending.map((entry) => [key(entry), entry]));
  return [...pulled.filter((entry) => !byKey.has(key(entry))), ...byKey.values()];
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
  const pending = [...new Map(queued.map((p) => [p.id, p])).values()].filter(
    (p) => !isAlreadyInSheet(p, pulled),
  );
  const of = <T,>(type: PendingSyncItem['type']) =>
    pending.filter((p) => p.type === type).map((p) => p.payload as unknown as T);
  const byId = (entry: { id: string }) => entry.id;

  return {
    bodyMetrics: overlay(pulled.bodyMetrics, of<BodyMetricEntry>('body'), bodyKey).sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
    cardio: overlay(pulled.cardio, of<CardioEntry>('cardio'), byId).sort((a, b) =>
      b.date.localeCompare(a.date),
    ),
    strength: overlay(pulled.strength, of<StrengthSetEntry>('strength'), byId),
    diet: overlay(pulled.diet, of<DietEntry>('diet'), byId).sort(
      (a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time),
    ),
    water: mergeWater(
      pulled.water,
      pending.filter((p) => p.type === 'water'),
    ),
  };
}

/** True when the sheet already holds this record, e.g. an earlier upload whose reply was lost. */
export function isAlreadyInSheet(item: PendingSyncItem, sheet: SheetData): boolean {
  const { payload } = item;
  switch (item.type) {
    case 'body': {
      const b = payload as BodyMetricEntry;
      return sheet.bodyMetrics.some(
        (x) =>
          bodyKey(x) === bodyKey(b) && x.weightKg === b.weightKg && x.bodyFatPct === b.bodyFatPct,
      );
    }
    case 'water': {
      const day = sheet.water.find((x) => x.date === payload.date);
      return isWaterTap(payload)
        ? Boolean(day?.taps?.some((t) => t.id === payload.id))
        : day?.totalMl === (payload as WaterEntry).totalMl;
    }
    case 'cardio':
      return sheet.cardio.some((x) => x.id === payload.id);
    case 'strength':
      return sheet.strength.some((x) => x.id === payload.id);
    case 'diet':
      return sheet.diet.some((x) => x.id === payload.id);
  }
}
