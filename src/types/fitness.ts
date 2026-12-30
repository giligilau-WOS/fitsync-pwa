import { CardioActivityType } from '../data/cardio';

export type MuscleGroup = '胸' | '背' | '腿' | '肩' | '手臂' | '核心';

export type EquipmentType = '徒手' | '彈力帶' | '機械式' | '自由重量';

export type WorkoutScene = '居家' | '健身房';

export type BandLevel = '極輕' | '輕' | '中' | '重' | '特重';

export type MealType = '早餐' | '午餐' | '晚餐' | '點心' | '飲料' | '宵夜';

export type DietConfidence = '高' | '中' | '低';

export const DIET_HEADERS = [
  'id',
  'date',
  'time',
  'meal_type',
  'food_name',
  'portion_note',
  'calories_kcal',
  'protein_g',
  'carbs_g',
  'fat_g',
  'fiber_g',
  'sugar_g',
  'sodium_mg',
  'confidence',
  'source',
  'notes',
] as const;

export const MEAL_TYPES: MealType[] = ['早餐', '午餐', '晚餐', '點心', '飲料', '宵夜'];

export const WATER_HEADERS = [
  'date',
  'total_ml',
  'notes',
  'entry_id',
  'time',
  'amount_ml',
  'undo_of',
] as const;

export const OKOK_HEADERS = [
  '日期',
  '時間',
  '體重(公斤)',
  'BMI',
  '脂肪率(%)',
  '脂肪重量(公斤)',
  '骨骼肌率(%)',
  '骨骼肌重量(公斤)',
  '肌肉比例(%)',
  '肌肉重量(公斤)',
  '內臟脂肪率',
  '水分比例(%)',
  '水含量(公斤)',
  '基礎代謝率(千卡/天)',
  '肥胖度(%)',
  '骨量(公斤)',
  '蛋白質(%)',
  '去脂體重(公斤)',
  '身體年齡',
] as const;

export const CARDIO_HEADERS = [
  'id',
  'date',
  'time',
  'activity_type',
  'duration_min',
  'active_kcal',
  'total_kcal',
  'avg_hr',
  'max_hr',
  'distance_km',
  'avg_pace',
  'rpe',
  'source',
  'notes',
] as const;

export const STRENGTH_HEADERS = [
  'id',
  'session_id',
  'date',
  'scene',
  'equipment_type',
  'exercise_id',
  'exercise_name',
  'primary_muscle',
  'secondary_muscles',
  'set_number',
  'weight_kg',
  'band_level',
  'reps',
  'is_time_based',
  'estimated_1rm',
  'volume_kg',
  'rpe',
  'notes',
] as const;

export interface BodyMetricEntry {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  weightKg: number;
  bmi: number;
  bodyFatPct: number;
  fatMassKg: number;
  skeletalMusclePct: number;
  skeletalMuscleKg: number;
  muscleRatioPct: number;
  muscleMassKg: number;
  visceralFat: number;
  waterPct: number;
  waterKg: number;
  bmrKcal: number;
  obesityPct: number;
  boneMassKg: number;
  proteinPct: number;
  leanBodyMassKg: number;
  bodyAge: number;
}

export interface CardioEntry {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  activityType: CardioActivityType;
  durationMin: number;
  activeKcal: number;
  totalKcal?: number;
  avgHr?: number;
  maxHr?: number;
  distanceKm?: number;
  avgPace?: string;
  rpe?: number;
  source: 'gemini_ocr' | 'manual';
  notes?: string;
}

export interface ExerciseDefinition {
  id: string;
  name: string;
  scene: WorkoutScene[];
  equipmentType: EquipmentType;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  isTimeBased?: boolean;
  defaultReps?: number;
  defaultSets?: number;
  isCustom?: boolean;
  note?: string;
}

export interface StrengthSetEntry {
  id: string;
  sessionId: string;
  date: string; // YYYY-MM-DD
  scene: WorkoutScene;
  equipmentType: EquipmentType;
  exerciseId: string;
  exerciseName: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  setNumber: number;
  weightKg: number; // 0 for pure bodyweight
  bandLevel?: BandLevel;
  reps: number; // seconds if isTimeBased
  isTimeBased?: boolean;
  estimated1Rm: number; // only meaningful for weighted/machine exercises
  volumeKg: number;
  rpe?: number;
  notes?: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  scene: WorkoutScene;
  muscleGroups: MuscleGroup[];
  exerciseIds: string[];
  description: string;
}

export interface DietEntry {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  mealType: MealType;
  foodName: string;
  portionNote?: string;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  sugarG?: number;
  sodiumMg?: number;
  confidence?: DietConfidence;
  source: 'gemini_photo' | 'manual';
  notes?: string;
}

export interface AppSettings {
  spreadsheetId: string;
  googleClientId: string;
  /** Address of the user's own upload script. Whoever has it can change the sheet. */
  relayUrl?: string;
  targetWeightKg: number;
  targetBodyFatPct: number;
  heightCm?: number;
  dailyCalorieGoal: number;
  dailyProteinGoalG: number;
  weeklySetGoalMin: number;
  weeklySetGoalMax: number;
  theme: 'auto' | 'light' | 'dark';
  waterCupMl: number; // what one tap on the water button adds
  lastSyncedAt?: string;
  syncMode: 'local_demo' | 'google_sheets';
}

export interface WaterEntry {
  id: string; // same as date for 1 row per day
  date: string; // YYYY-MM-DD
  totalMl: number;
  notes?: string;
  taps?: WaterTap[]; // individual drinks; older days only have a total
}

/** One drink (or correction). Deleting an uploaded one adds a tap that points to it. */
export interface WaterTap {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm, '' when unknown
  deltaMl: number;
  undoOf?: string;
}

export type RecordType = 'body' | 'cardio' | 'strength' | 'diet';
export type RecordEntry = BodyMetricEntry | CardioEntry | StrengthSetEntry | DietEntry;

export interface PendingSyncItem {
  id: string;
  type: 'body' | 'cardio' | 'strength' | 'diet' | 'water';
  // Water is queued per tap; WaterEntry is a day total queued by older versions.
  payload:
    | BodyMetricEntry
    | CardioEntry
    | StrengthSetEntry
    | DietEntry
    | WaterEntry
    | WaterTap;
  /** Missing = new record. Edits and deletes keep the version the sheet still has in `before`. */
  op?: 'update' | 'delete';
  before?: RecordEntry;
  createdAt: string;
}

export const ALL_MUSCLES: MuscleGroup[] = ['胸', '背', '腿', '肩', '手臂', '核心'];
/** Words for muscles as people and other apps write them. The first match counts. */
const MUSCLE_WORDS: [RegExp, MuscleGroup][] = [
  [/腿|臀|股|膕|髖|leg|glute|quad|hamstring|calf|calves|hip/i, '腿'], // before 二頭: 股二頭肌
  [/胸|chest|pec/i, '胸'],
  [/肩|三角|shoulder|delt/i, '肩'], // before "lat": lateral delt
  [/背|斜方|菱形|豎脊|back|lat|trap|rhomboid/i, '背'],
  [/臂|二頭|三頭|肱|arm|bicep|tricep/i, '手臂'],
  [/核心|腹|腰|core|abs|abdom|oblique/i, '核心'],
];

/** The muscle groups named in a cell, e.g. 「二頭、三頭」 → 手臂. Unknown names stay as written. */
export function readMuscles(text: string): MuscleGroup[] {
  const names = text.split(/[,，、/／;；+＋&和與及]/).map((x) => x.trim());
  const groups = names
    .filter(Boolean)
    .map((x) => MUSCLE_WORDS.find(([words]) => words.test(x))?.[1] ?? (x as MuscleGroup));
  return [...new Set(groups)];
}

export const isKnownMuscle = (muscle: string) => ALL_MUSCLES.some((m) => m === muscle);

export const ALL_EQUIPMENTS: EquipmentType[] = ['徒手', '彈力帶', '機械式', '自由重量'];
export const BAND_LEVELS: BandLevel[] = ['極輕', '輕', '中', '重', '特重'];

/**
 * Epley formula for estimated 1RM.
 * Only applicable for weighted/machine exercises (weightKg > 0 and !isTimeBased).
 */
export function calculateEstimated1RM(weightKg: number, reps: number, isTimeBased = false): number {
  if (isTimeBased || weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Number(weightKg.toFixed(1));
  return Number((weightKg * (1 + reps / 30)).toFixed(1));
}

export function normalizeDate(raw: string): string {
  const cleaned = raw.trim().replace(/\//g, '-');
  const m = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return cleaned;
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

/** Pad H:mm / HH:mm:ss to HH:mm; '' when it is not a time. */
export function normalizeTime(raw: string): string {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
}

/** Which meal a time most likely belongs to. */
export function mealTypeAt(time: string): MealType {
  if (time < '05:00') return '宵夜';
  if (time < '10:30') return '早餐';
  if (time < '15:00') return '午餐';
  if (time < '17:00') return '點心';
  if (time < '21:30') return '晚餐';
  return '宵夜';
}

/** Suggested daily water: 30 ml per kg, rounded to 100. */
export function waterGoalMl(weightKg: number): number {
  return weightKg > 0 ? Math.round((weightKg * 30) / 100) * 100 : 2500;
}

export function toDisplayDate(iso: string): string {
  return iso.replace(/-/g, '/');
}

export function parseNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[^\d.-]/g, '');
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/**
 * Parse a single row matching OKOK38604394 19-column export format.
 */
export function parseOkokRow(row: unknown[]): BodyMetricEntry | null {
  // The Sheets API trims trailing blanks, so a weight-only row can be just 3 cells.
  if (!row || row.length < 3) return null;
  const rawDate = String(row[0] ?? '').trim();
  if (!/^\d{4}[/-]\d{1,2}[/-]\d{1,2}/.test(rawDate)) return null;

  const date = normalizeDate(rawDate);
  const time = String(row[1] ?? '00:00').trim() || '00:00';
  const weightKg = parseNumber(row[2]);
  if (weightKg <= 0) return null;

  return {
    id: `body_${date}_${time.replace(':', '')}`,
    date,
    time,
    weightKg,
    bmi: parseNumber(row[3]),
    bodyFatPct: parseNumber(row[4]),
    fatMassKg: parseNumber(row[5]),
    skeletalMusclePct: parseNumber(row[6]),
    skeletalMuscleKg: parseNumber(row[7]),
    muscleRatioPct: parseNumber(row[8]),
    muscleMassKg: parseNumber(row[9]),
    visceralFat: parseNumber(row[10]),
    waterPct: parseNumber(row[11]),
    waterKg: parseNumber(row[12]),
    bmrKcal: parseNumber(row[13]),
    obesityPct: parseNumber(row[14]),
    boneMassKg: parseNumber(row[15]),
    proteinPct: parseNumber(row[16]),
    leanBodyMassKg: parseNumber(row[17]),
    bodyAge: Math.round(parseNumber(row[18])),
  };
}

/**
 * Compute weighted effective sets per muscle group:
 * Primary muscle = +1.0 set, Secondary muscle = +0.5 set.
 */
export function calculateEffectiveSets(sets: StrengthSetEntry[]): Record<MuscleGroup, number> {
  const totals: Record<MuscleGroup, number> = {
    胸: 0,
    背: 0,
    腿: 0,
    肩: 0,
    手臂: 0,
    核心: 0,
  };

  // The sheet can be edited by hand, so a muscle may be one the app does not know.
  const add = (muscle: MuscleGroup, count: number) => {
    if (muscle in totals) totals[muscle] = Number((totals[muscle] + count).toFixed(1));
  };
  for (const s of sets) {
    add(s.primaryMuscle, 1);
    for (const sec of s.secondaryMuscles) if (sec !== s.primaryMuscle) add(sec, 0.5);
  }
  return totals;
}

type BodyNumberKey = Exclude<keyof BodyMetricEntry, 'id' | 'date' | 'time'>;

/** Body metrics use 0 for "not measured". Latest entry (list sorted by date) that has the reading. */
export function latestMeasured(
  sorted: BodyMetricEntry[],
  key: BodyNumberKey,
): BodyMetricEntry | undefined {
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i][key] > 0) return sorted[i];
  }
  return undefined;
}

/** curr - prev, or null when either day lacks the reading. */
export function measuredDelta(
  curr: BodyMetricEntry,
  prev: BodyMetricEntry,
  key: BodyNumberKey,
): number | null {
  return curr[key] > 0 && prev[key] > 0 ? curr[key] - prev[key] : null;
}

export interface NextDayDeltaRow {
  category: string;
  count: number;
  avgWeightDelta: number;
  avgWaterPctDelta: number | null; // null when no pair of days has the reading
  avgFatDelta: number | null;
}

const CARDIO_BUCKETS: Partial<Record<CardioActivityType, string>> = {
  羽球: '羽球隔日',
  慢跑: '慢跑隔日',
  室外自行車: '單車橢圓隔日',
  室內健身車: '單車橢圓隔日',
  橢圓機: '單車橢圓隔日',
};
const cardioBucket = (type: CardioActivityType) => CARDIO_BUCKETS[type] ?? '其他有氧隔日';

/**
 * Analyze next-day body metric changes grouped by previous day's activity type.
 */
export function calculateNextDayDeltas(
  bodyEntries: BodyMetricEntry[],
  cardioEntries: CardioEntry[],
  strengthSets: StrengthSetEntry[],
): NextDayDeltaRow[] {
  const byDate = new Map<string, BodyMetricEntry>();
  for (const b of bodyEntries) {
    byDate.set(b.date, b);
  }
  const cardioDates = new Map<string, Set<CardioActivityType>>();
  for (const c of cardioEntries) {
    if (!cardioDates.has(c.date)) cardioDates.set(c.date, new Set());
    cardioDates.get(c.date)!.add(c.activityType);
  }
  const strengthDates = new Set(strengthSets.map((s) => s.date));

  const buckets: Record<string, { w: number[]; water: (number | null)[]; fat: (number | null)[] }> = {
    羽球隔日: { w: [], water: [], fat: [] },
    慢跑隔日: { w: [], water: [], fat: [] },
    重訓隔日: { w: [], water: [], fat: [] },
    單車橢圓隔日: { w: [], water: [], fat: [] },
    其他有氧隔日: { w: [], water: [], fat: [] },
    休息日隔日: { w: [], water: [], fat: [] },
  };

  const sorted = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const diffDays = Math.round(
      (new Date(curr.date).getTime() - new Date(prev.date).getTime()) / (1000 * 60 * 60 * 24),
    );
    if (diffDays !== 1) continue;

    const dw = curr.weightKg - prev.weightKg;
    const dWater = measuredDelta(curr, prev, 'waterPct');
    const dFat = measuredDelta(curr, prev, 'fatMassKg');

    const prevCardio = cardioDates.get(prev.date);
    const didStrength = strengthDates.has(prev.date);
    const add = (bucket: string) => {
      buckets[bucket].w.push(dw);
      buckets[bucket].water.push(dWater);
      buckets[bucket].fat.push(dFat);
    };
    const kinds = new Set([...(prevCardio ?? [])].map(cardioBucket));
    if (didStrength) kinds.add('重訓隔日');
    if (kinds.size === 0) kinds.add('休息日隔日');
    kinds.forEach(add);
  }

  const avg = (arr: number[]) =>
    arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)) : 0;

  const avgMeasured = (arr: (number | null)[]) => {
    const vals = arr.filter((v): v is number => v !== null);
    return vals.length ? avg(vals) : null;
  };

  return Object.entries(buckets).map(([category, vals]) => ({
    category,
    count: vals.w.length,
    avgWeightDelta: avg(vals.w),
    avgWaterPctDelta: avgMeasured(vals.water),
    avgFatDelta: avgMeasured(vals.fat),
  }));
}

export function bodyMetricToOkokRow(entry: BodyMetricEntry): (string | number)[] {
  return [
    toDisplayDate(entry.date),
    entry.time,
    entry.weightKg,
    entry.bmi || '',
    entry.bodyFatPct || '',
    entry.fatMassKg || '',
    entry.skeletalMusclePct || '',
    entry.skeletalMuscleKg || '',
    entry.muscleRatioPct || '',
    entry.muscleMassKg || '',
    entry.visceralFat || '',
    entry.waterPct || '',
    entry.waterKg || '',
    entry.bmrKcal || '',
    entry.obesityPct || '',
    entry.boneMassKg || '',
    entry.proteinPct || '',
    entry.leanBodyMassKg || '',
    entry.bodyAge || '',
  ];
}
