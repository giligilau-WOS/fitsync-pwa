import {
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  PendingSyncItem,
  StrengthSetEntry,
  WaterEntry,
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

/** Put records that have not been uploaded yet back on top of freshly pulled sheet data. */
export function mergePendingIntoPulled(pulled: SheetData, pending: PendingSyncItem[]): SheetData {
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
    water: overlay(pulled.water, of<WaterEntry>('water'), (w) => w.date).sort((a, b) =>
      b.date.localeCompare(a.date),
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
      const w = payload as WaterEntry;
      return sheet.water.some((x) => x.date === w.date && x.totalMl === w.totalMl);
    }
    case 'cardio':
      return sheet.cardio.some((x) => x.id === payload.id);
    case 'strength':
      return sheet.strength.some((x) => x.id === payload.id);
    case 'diet':
      return sheet.diet.some((x) => x.id === payload.id);
  }
}
