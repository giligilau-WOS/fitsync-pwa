import {
  ALL_MUSCLES,
  AppSettings,
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  ExerciseDefinition,
  RecordEntry,
  RecordType,
  StrengthSetEntry,
  WaterEntry,
  WaterTap,
} from '../types/fitness';
import { SheetData, entryKey, listWaterTaps } from './pendingMerge';

export interface Backup extends SheetData {
  settings: Partial<AppSettings>;
  customExercises: ExerciseDefinition[];
  /** Records left out because required fields were missing or malformed. */
  invalid: number;
}

type Raw = Record<string, unknown>;

const isText = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const hasDate = (r: Raw) => isText(r.id) && isText(r.date) && /^\d{4}-\d{2}-\d{2}$/.test(r.date);

const VALID = {
  bodyMetrics: (r: Raw) => hasDate(r) && isText(r.time) && isNum(r.weightKg) && r.weightKg > 0,
  cardio: (r: Raw) =>
    hasDate(r) && isText(r.time) && isText(r.activityType) && isNum(r.durationMin) && isNum(r.activeKcal),
  strength: (r: Raw) =>
    hasDate(r) &&
    isText(r.exerciseName) &&
    isText(r.primaryMuscle) && // written by hand it can be anything, see readMuscles()
    Array.isArray(r.secondaryMuscles) &&
    [r.setNumber, r.weightKg, r.reps, r.estimated1Rm, r.volumeKg].every(isNum),
  diet: (r: Raw) =>
    hasDate(r) &&
    isText(r.time) &&
    isText(r.foodName) &&
    [r.caloriesKcal, r.proteinG, r.carbsG, r.fatG].every(isNum),
  water: (r: Raw) => hasDate(r) && isNum(r.totalMl),
  customExercises: (r: Raw) =>
    isText(r.id) &&
    isText(r.name) &&
    Array.isArray(r.scene) &&
    Array.isArray(r.secondaryMuscles) &&
    ALL_MUSCLES.some((m) => m === r.primaryMuscle),
};

/** Read a file made by "匯出備份". Throws when it is not one. */
export function parseBackup(text: string): Backup {
  let data: Raw | null = null;
  try {
    data = JSON.parse(text);
  } catch {
    // reported below
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.bodyMetrics)) {
    throw new Error('這不是 FitSync 的備份檔。');
  }
  const source = data;
  let invalid = 0;
  const pick = <T,>(key: keyof typeof VALID): T[] => {
    const list = Array.isArray(source[key]) ? (source[key] as unknown[]) : [];
    const valid = list.filter((r) => r !== null && typeof r === 'object' && VALID[key](r as Raw));
    invalid += list.length - valid.length;
    return valid as T[];
  };
  return {
    bodyMetrics: pick<BodyMetricEntry>('bodyMetrics'),
    cardio: pick<CardioEntry>('cardio'),
    strength: pick<StrengthSetEntry>('strength'),
    diet: pick<DietEntry>('diet'),
    water: pick<WaterEntry>('water'),
    customExercises: pick<ExerciseDefinition>('customExercises'),
    settings: source.settings && typeof source.settings === 'object' ? source.settings : {},
    invalid,
  };
}

/** Records in the backup that this device lacks. Existing records are never overwritten. */
export function missingFromDevice(
  backup: Backup,
  current: SheetData,
): Record<RecordType, RecordEntry[]> & { water: (WaterTap | WaterEntry)[] } {
  const missing = (type: RecordType, theirs: RecordEntry[], ours: RecordEntry[]) => {
    const known = new Set(ours.map((e) => entryKey(type, e)));
    return theirs.filter((e) => !known.has(entryKey(type, e)));
  };
  const knownDays = new Set(current.water.map((w) => w.date));
  return {
    body: missing('body', backup.bodyMetrics, current.bodyMetrics),
    cardio: missing('cardio', backup.cardio, current.cardio),
    strength: missing('strength', backup.strength, current.strength),
    diet: missing('diet', backup.diet, current.diet),
    water: backup.water
      .filter((w) => !knownDays.has(w.date) && w.totalMl > 0)
      .flatMap((w): (WaterTap | WaterEntry)[] => {
        const { taps, otherMl } = listWaterTaps(w);
        // A day with an untimed part can only be restored as a total.
        return otherMl === 0
          ? taps
          : [{ id: w.date, date: w.date, totalMl: w.totalMl, notes: w.notes }];
      }),
  };
}

/** Goals and sheet settings from a backup, keeping only known fields of the right type. */
export function settingsFromBackup(backup: Backup, current: AppSettings): AppSettings {
  const theirs = backup.settings as Raw;
  const ours = current as unknown as Raw;
  const usable = Object.keys(ours).filter(
    (k) => k !== 'lastSyncedAt' && k !== 'syncMode' && typeof theirs[k] === typeof ours[k],
  );
  const heightCm = isNum(theirs.heightCm) ? theirs.heightCm : current.heightCm;
  return { ...current, heightCm, ...Object.fromEntries(usable.map((k) => [k, theirs[k]])) };
}
