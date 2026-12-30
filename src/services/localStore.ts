import {
  AppSettings,
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  ExerciseDefinition,
  PendingSyncItem,
  RecordEntry,
  RecordType,
  StrengthSetEntry,
  WaterEntry,
  WorkoutTemplate,
  parseOkokRow,
} from '../types/fitness';
import { SheetData, entryKey, foldChange, settleQueue } from './pendingMerge';
import { DEFAULT_TEMPLATES, PRESET_EXERCISES } from '../data/exercises';
import { WorkoutDraft, readDraft } from '../utils/workout';

const KEYS = {
  body: 'fitsync_body_v1',
  cardio: 'fitsync_cardio_v1',
  strength: 'fitsync_strength_v1',
  diet: 'fitsync_diet_v1',
  water: 'fitsync_water_v1',
  exercises: 'fitsync_custom_exercises_v1',
  templates: 'fitsync_templates_v1',
  settings: 'fitsync_settings_v1',
  pending: 'fitsync_pending_sync_v1',
  workoutDraft: 'fitsync_workout_draft_v1',
  restSec: 'fitsync_rest_sec_v1',
  restEndsAt: 'fitsync_rest_ends_at_v1',
};

export const DEFAULT_SETTINGS: AppSettings = {
  spreadsheetId: '',
  googleClientId: '',
  targetWeightKg: 75.0,
  targetBodyFatPct: 20.0,
  dailyCalorieGoal: 1800,
  dailyProteinGoalG: 140,
  weeklySetGoalMin: 8,
  weeklySetGoalMax: 16,
  theme: 'auto',
  waterCupMl: 1200,
  syncMode: 'local_demo',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error('Failed to persist to localStorage:', key, err);
  }
}

export function loadBodyMetrics(): BodyMetricEntry[] {
  return readJson<BodyMetricEntry[]>(KEYS.body, []);
}

export function saveBodyMetrics(entries: BodyMetricEntry[]): void {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  writeJson(KEYS.body, sorted);
}

export function loadCardioEntries(): CardioEntry[] {
  return readJson<CardioEntry[]>(KEYS.cardio, []);
}

export function saveCardioEntries(entries: CardioEntry[]): void {
  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  writeJson(KEYS.cardio, sorted);
}

export function loadStrengthSets(): StrengthSetEntry[] {
  return readJson<StrengthSetEntry[]>(KEYS.strength, []);
}

export function saveStrengthSets(entries: StrengthSetEntry[]): void {
  writeJson(KEYS.strength, entries);
}

export function loadDietEntries(): DietEntry[] {
  return readJson<DietEntry[]>(KEYS.diet, []);
}

export function saveDietEntries(entries: DietEntry[]): void {
  const sorted = [...entries].sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    return cmp !== 0 ? cmp : b.time.localeCompare(a.time);
  });
  writeJson(KEYS.diet, sorted);
}

export function loadWaterEntries(): WaterEntry[] {
  return readJson<WaterEntry[]>(KEYS.water, []);
}

export function saveWaterEntries(entries: WaterEntry[]): void {
  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  writeJson(KEYS.water, sorted);
}

export function loadCustomExercises(): ExerciseDefinition[] {
  return readJson<ExerciseDefinition[]>(KEYS.exercises, []);
}

export function saveCustomExercises(custom: ExerciseDefinition[]): void {
  writeJson(KEYS.exercises, custom);
}

export function loadAllExercises(): ExerciseDefinition[] {
  return [...PRESET_EXERCISES, ...loadCustomExercises()];
}

export function loadTemplates(): WorkoutTemplate[] {
  const saved = readJson<WorkoutTemplate[] | null>(KEYS.templates, null);
  return saved && saved.length > 0 ? saved : DEFAULT_TEMPLATES;
}

export function saveTemplates(templates: WorkoutTemplate[]): void {
  writeJson(KEYS.templates, templates);
}

export function loadSettings(): AppSettings {
  return { ...DEFAULT_SETTINGS, ...readJson<Partial<AppSettings>>(KEYS.settings, {}) };
}

export function saveSettings(settings: AppSettings): void {
  writeJson(KEYS.settings, settings);
}

export function loadPendingSync(): PendingSyncItem[] {
  return readJson<PendingSyncItem[]>(KEYS.pending, []);
}

export function savePendingSync(items: PendingSyncItem[]): void {
  writeJson(KEYS.pending, items);
}

export function enqueuePendingSync(
  type: 'body' | 'cardio' | 'strength' | 'diet' | 'water',
  payload: PendingSyncItem['payload'],
): PendingSyncItem[] {
  const current = loadPendingSync();
  // A corrected weigh-in replaces the queued one. Water stays one item per tap.
  const filtered =
    type === 'body'
      ? current.filter((item) => !(item.type === 'body' && item.payload.id === payload.id))
      : current;
  const next: PendingSyncItem[] = [
    ...filtered,
    { id: newQueueId(type, payload), type, payload, createdAt: new Date().toISOString() },
  ];
  savePendingSync(next);
  return next;
}

export function enqueuePendingSyncMany(
  type: PendingSyncItem['type'],
  payloads: PendingSyncItem['payload'][],
): PendingSyncItem[] {
  const now = Date.now();
  const next: PendingSyncItem[] = [
    ...loadPendingSync(),
    ...payloads.map((payload, i) => ({
      id: `${type}_${payload.id}_${now}_${i}`,
      type,
      payload,
      createdAt: new Date(now).toISOString(),
    })),
  ];
  savePendingSync(next);
  return next;
}

/**
 * Items being written to the sheet right now. They may already be there, so a later change must
 * not fold into them (a delete would cancel an addition the sheet is about to receive).
 */
let uploading: ReadonlySet<string> = new Set();

export function setUploading(items: PendingSyncItem[]): void {
  uploading = new Set(items.map((x) => x.id));
}

export function isUploading(id: string): boolean {
  return uploading.has(id);
}

const newQueueId = (type: PendingSyncItem['type'], entry: { id: string }) =>
  `${type}_${entry.id}_${Date.now()}${Math.random().toString(36).slice(2, 6)}`;

/** Newest queued change that leaves this record in place. */
function findQueued(type: RecordType, entry: RecordEntry): PendingSyncItem | undefined {
  return loadPendingSync()
    .reverse()
    .find(
      (item) =>
        item.type === type &&
        item.op !== 'delete' &&
        entryKey(type, item.payload as RecordEntry) === entryKey(type, entry),
    );
}

/** Queue an edit, or a delete when `after` is null, folding it into any change still queued. */
export function enqueueRecordChange(
  type: RecordType,
  before: RecordEntry,
  after: RecordEntry | null,
): PendingSyncItem[] {
  const queued = findQueued(type, before);
  const change: PendingSyncItem = {
    id: newQueueId(type, before),
    type,
    op: after ? 'update' : 'delete',
    payload: after ?? before,
    before: (queued?.payload as RecordEntry) ?? before,
    createdAt: new Date().toISOString(),
  };
  const canFold = queued && !isUploading(queued.id);
  const folded = canFold ? foldChange(queued, change) : change;
  const next = loadPendingSync().filter((item) => !canFold || item.id !== queued.id);
  if (folded) next.push(folded);
  savePendingSync(next);
  return next;
}

/** Queue bringing a deleted record back, cancelling the delete if it is still waiting. */
export function enqueueRestore(type: RecordType, entry: RecordEntry): PendingSyncItem[] {
  const deletion = loadPendingSync().find(
    (item) =>
      item.type === type &&
      item.op === 'delete' &&
      !isUploading(item.id) &&
      entryKey(type, item.payload as RecordEntry) === entryKey(type, entry),
  );
  if (!deletion) return enqueuePendingSync(type, entry);
  const next = removePendingSync([deletion.id]);
  const inSheet = deletion.before as RecordEntry;
  // It had an edit that was not uploaded yet: queue that edit again.
  return JSON.stringify(inSheet) === JSON.stringify(entry)
    ? next
    : enqueueRecordChange(type, inSheet, entry);
}

/**
 * Drop queued changes the sheet already has or that cancel out. Returns what is left to write.
 * Items `isReadable` rejects are kept as they are: the sheet's part about them was not read.
 */
export function settlePendingSync(
  sheet: SheetData,
  isReadable: (item: PendingSyncItem) => boolean = () => true,
): PendingSyncItem[] {
  const items = loadPendingSync();
  const next = [
    ...items.filter((item) => !isReadable(item)),
    ...settleQueue(items.filter(isReadable), sheet),
  ];
  savePendingSync(next);
  return next;
}

/** When the current rest between sets ends (epoch ms); kept outside the page so it survives tabs. */
export function loadRestEndsAt(): number {
  return readJson<number>(KEYS.restEndsAt, 0);
}

export function saveRestEndsAt(endsAt: number): void {
  writeJson(KEYS.restEndsAt, endsAt);
}

/** Rest between rounds chosen last time, in seconds. */
export function loadRestSec(): number {
  return readJson<number>(KEYS.restSec, 90);
}

export function saveRestSec(seconds: number): void {
  writeJson(KEYS.restSec, seconds);
}

export function removePendingSync(ids: string[]): PendingSyncItem[] {
  const drop = new Set(ids);
  const next = loadPendingSync().filter((item) => !drop.has(item.id));
  savePendingSync(next);
  return next;
}

/** Unfinished workouts, one per day at most. Earlier versions kept a single one. */
export function loadWorkoutDrafts(): WorkoutDraft[] {
  const raw = readJson<unknown>(KEYS.workoutDraft, []);
  return (Array.isArray(raw) ? raw : [raw]).flatMap((d) => readDraft(d) ?? []);
}

const otherDrafts = (date: string) => loadWorkoutDrafts().filter((d) => d.date !== date);

export function saveWorkoutDraft(draft: WorkoutDraft): void {
  writeJson(KEYS.workoutDraft, [...otherDrafts(draft.date), draft]);
}

export function removeWorkoutDraft(date: string): void {
  writeJson(KEYS.workoutDraft, otherDrafts(date));
}

/**
 * Parse OKOK CSV / TSV text (skipping top 3 summary rows if present).
 */
export function parseOkokCsvText(text: string): BodyMetricEntry[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const entries: BodyMetricEntry[] = [];
  for (const line of lines) {
    const delimiter = line.includes('\t') ? '\t' : ',';
    const cols = line.split(delimiter).map((c) => c.replace(/^"|"$/g, '').trim());
    const parsed = parseOkokRow(cols);
    if (parsed) entries.push(parsed);
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export function exportAllDataAsJson(): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      // The address works like a password, so it stays out of a file that may be passed on.
      settings: { ...loadSettings(), relayUrl: undefined },
      bodyMetrics: loadBodyMetrics(),
      cardio: loadCardioEntries(),
      strength: loadStrengthSets(),
      diet: loadDietEntries(),
      water: loadWaterEntries(),
      customExercises: loadCustomExercises(),
      templates: loadTemplates(),
    },
    null,
    2,
  );
}

export function resetToDemoData(): void {
  localStorage.removeItem(KEYS.body);
  localStorage.removeItem(KEYS.cardio);
  localStorage.removeItem(KEYS.strength);
  localStorage.removeItem(KEYS.diet);
  localStorage.removeItem(KEYS.water);
  localStorage.removeItem(KEYS.pending);
  localStorage.removeItem(KEYS.workoutDraft);
  localStorage.removeItem(KEYS.restEndsAt);
}
