import {
  BandLevel,
  ExerciseDefinition,
  StrengthSetEntry,
  WorkoutScene,
  WorkoutTemplate,
  calculateEstimated1RM,
} from '../types/fitness';

export interface DraftSet {
  id: string;
  weightKg: number;
  bandLevel: BandLevel;
  reps: number; // seconds for timed exercises
  completed: boolean;
}

export interface WorkoutItem {
  ex: ExerciseDefinition;
  sets: DraftSet[];
}

/** One exercise, or two done in turns (a superset). */
export interface WorkoutBlock {
  id: string;
  items: WorkoutItem[];
}

export interface Position {
  block: string;
  item: number;
}

/** Workout in progress, kept on the device until it is finished. */
export interface WorkoutDraft {
  date: string;
  /** Epoch ms; 0 when the workout is written down for an earlier day. */
  startedAt: number;
  scene: WorkoutScene;
  restSec: number;
  blocks: WorkoutBlock[];
  /** What to do now; null when everything planned is done. */
  at: Position | null;
}

export type SetValues = Pick<DraftSet, 'weightKg' | 'bandLevel' | 'reps'>;

export const REST_CHOICES = [60, 90, 120];
export const DEFAULT_ROUNDS = 3;
export const MAX_ROUNDS = 10;

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export const usesWeight = (ex: Pick<ExerciseDefinition, 'equipmentType'>) =>
  ex.equipmentType === '機械式' || ex.equipmentType === '自由重量';

/** Name without the English in brackets, for narrow places. */
export const shortName = (name: string) => name.replace(/\s*[(（][^()（）]*[)）]\s*$/, '') || name;

/** `35×10`, `中×15`, `12 下` or `45 秒`. */
export function setText(
  ex: Pick<ExerciseDefinition, 'equipmentType' | 'isTimeBased'>,
  set: { weightKg: number; reps: number; bandLevel?: BandLevel },
): string {
  if (ex.isTimeBased) return `${set.reps} 秒`;
  if (usesWeight(ex)) return `${set.weightKg}×${set.reps}`;
  if (ex.equipmentType === '彈力帶') return `${set.bandLevel ?? '彈力帶'}×${set.reps}`;
  return `${set.reps} 下`;
}

export const doneSets = (item: WorkoutItem) => item.sets.filter((s) => s.completed);
export const doneCount = (item: WorkoutItem) => doneSets(item).length;
export const totalDone = (draft: WorkoutDraft) =>
  draft.blocks.reduce((sum, b) => sum + b.items.reduce((n, i) => n + doneCount(i), 0), 0);
export const roundsOf = (block: WorkoutBlock) =>
  Math.max(...block.items.map((i) => i.sets.length));

/** Whose turn it is in a block: the one with fewer sets done. Null when the block is finished. */
export function dueItem(block: WorkoutBlock): number | null {
  let due: number | null = null;
  block.items.forEach((item, i) => {
    if (doneCount(item) >= item.sets.length) return;
    if (due === null || doneCount(item) < doneCount(block.items[due])) due = i;
  });
  return due;
}

// ---- History -------------------------------------------------------------------------------

/** Two exercises of one workout with the same tag were done in turns: `超級組A`, `超級組B`… */
export const pairTag = (notes?: string) => /超級組([A-Z])/.exec(notes ?? '')?.[1] ?? null;

export interface PastItem {
  exerciseId: string;
  exerciseName: string;
  sets: StrengthSetEntry[];
}

/** The sets of one workout as they were done: single exercises and pairs. */
export function groupSets(sets: StrengthSetEntry[]): PastItem[][] {
  const blocks = new Map<string, Map<string, PastItem>>();
  for (const s of sets) {
    const key = pairTag(s.notes) ?? `single_${s.exerciseId}`;
    const items = blocks.get(key) ?? new Map<string, PastItem>();
    const item = items.get(s.exerciseId) ?? {
      exerciseId: s.exerciseId,
      exerciseName: s.exerciseName,
      sets: [],
    };
    item.sets.push(s);
    items.set(s.exerciseId, item);
    blocks.set(key, items);
  }
  return [...blocks.values()].map((items) =>
    [...items.values()].map((item) => ({
      ...item,
      sets: [...item.sets].sort((a, b) => a.setNumber - b.setNumber),
    })),
  );
}

export interface PastWorkout {
  date: string;
  blocks: PastItem[][];
}

/** Workouts, newest first. */
export function pastWorkouts(history: StrengthSetEntry[]): PastWorkout[] {
  const sessions = new Map<string, StrengthSetEntry[]>();
  for (const s of history) {
    const key = `${s.date} ${s.sessionId}`;
    sessions.set(key, [...(sessions.get(key) ?? []), s]);
  }
  return [...sessions.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([, sets]) => ({ date: sets[0].date, blocks: groupSets(sets) }));
}

/** Sets of the last time this exercise was done. */
export function lastSetsOf(past: PastWorkout[], exerciseId: string): StrengthSetEntry[] {
  for (const workout of past) {
    for (const block of workout.blocks) {
      const item = block.find((i) => i.exerciseId === exerciseId);
      if (item) return item.sets;
    }
  }
  return [];
}

export interface PastPair {
  date: string;
  exercises: [ExerciseDefinition, ExerciseDefinition];
  rounds: number;
}

/** Pairs done before, newest first, each once. */
export function recentPairs(
  past: PastWorkout[],
  exercises: ExerciseDefinition[],
  limit = 3,
): PastPair[] {
  const byId = new Map(exercises.map((ex) => [ex.id, ex]));
  const found = new Map<string, PastPair>();
  for (const { date, blocks } of past) {
    for (const block of blocks) {
      if (block.length !== 2) continue;
      const [a, b] = block.map((i) => byId.get(i.exerciseId));
      const key = block.map((i) => i.exerciseId).sort().join(' ');
      if (!a || !b || found.has(key)) continue;
      found.set(key, {
        date,
        exercises: [a, b],
        rounds: Math.max(block[0].sets.length, block[1].sets.length),
      });
    }
  }
  return [...found.values()].slice(0, limit);
}

/** Exercises done lately, newest first, each once. */
export function recentExercises(
  past: PastWorkout[],
  exercises: ExerciseDefinition[],
): ExerciseDefinition[] {
  const byId = new Map(exercises.map((ex) => [ex.id, ex]));
  const ids = new Set(past.flatMap((w) => w.blocks.flatMap((b) => b.map((i) => i.exerciseId))));
  return [...ids].flatMap((id) => byId.get(id) ?? []);
}

// ---- Building a workout --------------------------------------------------------------------

/** Planned sets, filled with what was done last time. */
export function planItem(
  ex: ExerciseDefinition,
  past: PastWorkout[],
  rounds?: number,
): WorkoutItem {
  const last = lastSetsOf(past, ex.id);
  const count = rounds ?? (last.length || ex.defaultSets || DEFAULT_ROUNDS);
  return {
    ex,
    sets: Array.from({ length: Math.min(MAX_ROUNDS, Math.max(1, count)) }, (_, i) => {
      const from = last[Math.min(i, last.length - 1)];
      return {
        id: newId(),
        weightKg: from?.weightKg ?? (usesWeight(ex) ? 20 : 0),
        bandLevel: from?.bandLevel ?? '中',
        reps: from?.reps || ex.defaultReps || 12,
        completed: false,
      };
    }),
  };
}

export const newBlock = (items: WorkoutItem[]): WorkoutBlock => ({ id: newId(), items });

export function pairRounds(
  past: PastWorkout[],
  exercises: ExerciseDefinition[],
  a: string,
  b: string,
): number {
  const same = recentPairs(past, exercises, Infinity).find(
    (p) => p.exercises.some((x) => x.id === a) && p.exercises.some((x) => x.id === b),
  );
  return Math.min(MAX_ROUNDS, same?.rounds ?? DEFAULT_ROUNDS);
}

/** The last workout again, with its pairs. Exercises no longer in the library are left out. */
export function repeatWorkout(
  workout: PastWorkout,
  past: PastWorkout[],
  exercises: ExerciseDefinition[],
): WorkoutBlock[] {
  const byId = new Map(exercises.map((ex) => [ex.id, ex]));
  return workout.blocks.flatMap((block) => {
    const known = block.flatMap((i) => byId.get(i.exerciseId) ?? []);
    const rounds = Math.max(...block.map((i) => i.sets.length));
    return known.length > 0 ? [newBlock(known.map((ex) => planItem(ex, past, rounds)))] : [];
  });
}

export function templateBlocks(
  template: WorkoutTemplate,
  past: PastWorkout[],
  exercises: ExerciseDefinition[],
): WorkoutBlock[] {
  return template.exerciseIds.flatMap((id) => {
    const ex = exercises.find((x) => x.id === id);
    return ex ? [newBlock([planItem(ex, past)])] : [];
  });
}

// ---- Changing it ---------------------------------------------------------------------------

/** First unfinished block, looking from `from` onwards and then from the start. */
function nextPosition(blocks: WorkoutBlock[], from: number): Position | null {
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[(Math.max(0, from) + i) % blocks.length];
    const item = dueItem(block);
    if (item !== null) return { block: block.id, item };
  }
  return null;
}

/** Keeps `at` on something that still has to be done, near where it was. */
function withBlocks(draft: WorkoutDraft, blocks: WorkoutBlock[]): WorkoutDraft {
  const { at } = draft;
  const block = blocks.find((b) => b.id === at?.block);
  const item = at && block?.items[at.item];
  if (item && doneCount(item) < item.sets.length) return { ...draft, blocks };
  const from = blocks.findIndex((b) => b.id === at?.block);
  const old = draft.blocks.findIndex((b) => b.id === at?.block);
  return { ...draft, blocks, at: nextPosition(blocks, from >= 0 ? from : old) };
}

export function addBlocks(draft: WorkoutDraft, added: WorkoutBlock[]): WorkoutDraft {
  return withBlocks(draft, [...draft.blocks, ...added]);
}

export function removeBlock(draft: WorkoutDraft, id: string): WorkoutDraft {
  return withBlocks(draft, draft.blocks.filter((b) => b.id !== id));
}

export function goToBlock(draft: WorkoutDraft, id: string): WorkoutDraft {
  const block = draft.blocks.find((b) => b.id === id);
  const item = block ? dueItem(block) : null;
  return item === null ? draft : { ...draft, at: { block: id, item } };
}

/** One round more or less for everything in the block; finished sets always stay. */
export function changeRounds(draft: WorkoutDraft, id: string, delta: 1 | -1): WorkoutDraft {
  const target = draft.blocks.find((b) => b.id === id);
  if (!target) return draft;
  const most = Math.max(...target.items.map(doneCount));
  const rounds = Math.min(MAX_ROUNDS, Math.max(1, most, roundsOf(target) + delta));
  return withBlocks(
    draft,
    draft.blocks.map((b) => (b.id === id ? { ...b, items: b.items.map((i) => resize(i, rounds)) } : b)),
  );
}

function resize(item: WorkoutItem, count: number): WorkoutItem {
  const sets = item.sets.slice(0, Math.max(count, doneCount(item)));
  while (sets.length < count) {
    sets.push({ ...sets[sets.length - 1], id: newId(), completed: false });
  }
  return { ...item, sets };
}

export function splitBlock(draft: WorkoutDraft, id: string): WorkoutDraft {
  let { at } = draft;
  const blocks = draft.blocks.flatMap((b) => {
    if (b.id !== id || b.items.length < 2) return [b];
    const parts = b.items.map((item) => newBlock([item]));
    if (at?.block === id) at = { block: parts[at.item].id, item: 0 };
    return parts;
  });
  return withBlocks({ ...draft, at }, blocks);
}

/** Pairs a single exercise with another one, taking that one out of the plan if it was in it. */
export function pairBlock(
  draft: WorkoutDraft,
  id: string,
  ex: ExerciseDefinition,
  past: PastWorkout[],
): WorkoutDraft {
  const block = draft.blocks.find((b) => b.id === id);
  if (!block || block.items.length !== 1) return draft;
  const planned = draft.blocks.find(
    (b) => b.id !== id && b.items.length === 1 && b.items[0].ex.id === ex.id && doneCount(b.items[0]) === 0,
  );
  const partner = planned?.items[0] ?? planItem(ex, past, roundsOf(block));
  const rounds = Math.max(roundsOf(block), partner.sets.length);
  const items = [block.items[0], partner].map((i) => resize(i, rounds));
  return withBlocks(
    draft,
    draft.blocks.filter((b) => b !== planned).map((b) => (b.id === id ? { ...b, items } : b)),
  );
}

/**
 * Changes one exercise, for example when a machine is taken. What was already done stays under the
 * old exercise; the rounds left continue with the new one.
 */
export function swapExercise(
  draft: WorkoutDraft,
  pos: Position,
  ex: ExerciseDefinition,
  past: PastWorkout[],
): WorkoutDraft {
  const index = draft.blocks.findIndex((b) => b.id === pos.block);
  const block = draft.blocks[index];
  const old = block?.items[pos.item];
  if (!old) return draft;
  const did = doneCount(old);
  if (did === 0) {
    const items = block.items.map((i) => (i === old ? planItem(ex, past, i.sets.length) : i));
    return withBlocks(draft, draft.blocks.map((b) => (b === block ? { ...b, items } : b)));
  }
  // A set the partner already did in the current round moves along, so the round stays complete.
  const replacement = planItem(ex, past, Math.max(1, old.sets.length - did));
  const hasSets = (i: WorkoutItem) => i.sets.length > 0;
  const earlier = (i: WorkoutItem) => doneSets(i).slice(0, did);
  const finished = {
    ...block,
    items: block.items.map((i) => ({ ...i, sets: earlier(i) })).filter(hasSets),
  };
  const rest = newBlock(
    block.items
      .map((i) => (i === old ? replacement : { ...i, sets: i.sets.filter((s) => !earlier(i).includes(s)) }))
      .filter(hasSets),
  );
  const blocks = [...draft.blocks];
  blocks.splice(index, 1, finished, rest);
  const at = { block: rest.id, item: rest.items.indexOf(replacement) };
  return withBlocks({ ...draft, at }, blocks);
}

// ---- Doing it ------------------------------------------------------------------------------

const nextRow = (item: WorkoutItem) => item.sets.findIndex((s) => !s.completed);

/** Values to show for the set that is up now. */
export function currentSet(item: WorkoutItem): DraftSet {
  return item.sets[nextRow(item)] ?? item.sets[item.sets.length - 1];
}

/** Changes the set that is up now, and the later ones that were planned the same. */
export function editCurrentSet(
  draft: WorkoutDraft,
  pos: Position,
  values: Partial<SetValues>,
): WorkoutDraft {
  return mapItem(draft, pos, (item) => {
    const row = nextRow(item);
    const planned = item.sets[row];
    if (!planned) return item;
    const same = (s: DraftSet) =>
      s.weightKg === planned.weightKg && s.bandLevel === planned.bandLevel && s.reps === planned.reps;
    return {
      ...item,
      sets: item.sets.map((s, i) => (i >= row && !s.completed && same(s) ? { ...s, ...values } : s)),
    };
  });
}

/**
 * Marks the current set as done and moves on. In a superset the partner follows straight away;
 * `rest` is true only when the round is complete.
 */
export function completeSet(
  draft: WorkoutDraft,
  pos: Position,
): { draft: WorkoutDraft; rest: boolean } {
  const done = mapItem(draft, pos, (item) => {
    const row = nextRow(item);
    return { ...item, sets: item.sets.map((s, i) => (i === row ? { ...s, completed: true } : s)) };
  });
  const index = done.blocks.findIndex((b) => b.id === pos.block);
  const block = done.blocks[index];
  const due = dueItem(block);
  const partnerFollows =
    due !== null && due !== pos.item && doneCount(block.items[due]) < doneCount(block.items[pos.item]);
  return {
    draft: {
      ...done,
      at: due !== null ? { block: block.id, item: due } : nextPosition(done.blocks, index + 1),
    },
    rest: !partnerFollows,
  };
}

export function editSet(
  draft: WorkoutDraft,
  pos: Position,
  setId: string,
  values: SetValues,
): WorkoutDraft {
  return mapItem(draft, pos, (item) => ({
    ...item,
    sets: item.sets.map((s) => (s.id === setId ? { ...s, ...values } : s)),
  }));
}

/** Takes back a set pressed by mistake; it goes behind the finished ones to be done again. */
export function undoSet(draft: WorkoutDraft, pos: Position, setId: string): WorkoutDraft {
  const next = mapItem(draft, pos, (item) => {
    const sets = item.sets.map((s) => (s.id === setId ? { ...s, completed: false } : s));
    return { ...item, sets: [...sets.filter((s) => s.completed), ...sets.filter((s) => !s.completed)] };
  });
  return { ...next, at: pos };
}

function mapItem(
  draft: WorkoutDraft,
  pos: Position,
  change: (item: WorkoutItem) => WorkoutItem,
): WorkoutDraft {
  return {
    ...draft,
    blocks: draft.blocks.map((b) =>
      b.id === pos.block
        ? { ...b, items: b.items.map((item, i) => (i === pos.item ? change(item) : item)) }
        : b,
    ),
  };
}

// ---- Finishing -----------------------------------------------------------------------------

/** Rest a superset saves compared with doing both exercises on their own. */
export function restSavedSec(blocks: WorkoutBlock[], restSec: number, planned = false): number {
  const count = (i: WorkoutItem) => (planned ? i.sets.length : doneCount(i));
  return blocks
    .filter((b) => b.items.length === 2)
    .reduce((sum, b) => sum + Math.min(...b.items.map(count)) * restSec, 0);
}

export const setVolume = (ex: Pick<ExerciseDefinition, 'isTimeBased'>, s: SetValues) =>
  ex.isTimeBased ? 0 : Number((s.weightKg * s.reps).toFixed(1));

/** The finished sets as records. Pairs are marked in the notes, so no new column is needed. */
export function draftEntries(draft: WorkoutDraft): StrengthSetEntry[] {
  // The set ids are new on every save: an undone save may still be on its way out of the sheet.
  const stamp = newId();
  const sessionId = draft.startedAt ? `ses_${draft.startedAt}` : `past_${stamp}`;
  const setNumbers = new Map<string, number>();
  const out: StrengthSetEntry[] = [];
  let pairs = 0;
  for (const block of draft.blocks) {
    const isPair = block.items.length === 2 && block.items.every((i) => doneCount(i) > 0);
    const notes = isPair ? `超級組${String.fromCharCode(65 + (pairs++ % 26))}` : undefined;
    for (const item of block.items) {
      const { ex } = item;
      for (const s of doneSets(item)) {
        const setNumber = (setNumbers.get(ex.id) ?? 0) + 1;
        setNumbers.set(ex.id, setNumber);
        out.push({
          id: `${sessionId}_${stamp}_${out.length + 1}`,
          sessionId,
          date: draft.date,
          scene: ex.scene.includes(draft.scene) ? draft.scene : (ex.scene[0] ?? draft.scene),
          equipmentType: ex.equipmentType,
          exerciseId: ex.id,
          exerciseName: ex.name,
          primaryMuscle: ex.primaryMuscle,
          secondaryMuscles: ex.secondaryMuscles,
          setNumber,
          weightKg: s.weightKg,
          bandLevel: ex.equipmentType === '彈力帶' ? s.bandLevel : undefined,
          reps: s.reps,
          isTimeBased: ex.isTimeBased,
          estimated1Rm: calculateEstimated1RM(s.weightKg, s.reps, ex.isTimeBased),
          volumeKg: setVolume(ex, s),
          ...(notes ? { notes } : {}),
        });
      }
    }
  }
  return out;
}

/** Reads a saved draft, including the shape from before supersets existed. */
export function readDraft(raw: unknown): WorkoutDraft | null {
  const d = raw as Partial<WorkoutDraft> & {
    exercises?: ExerciseDefinition[];
    sets?: Record<string, DraftSet[]>;
  };
  if (!d?.date) return null;
  if (Array.isArray(d.blocks)) return d.blocks.length > 0 ? (d as WorkoutDraft) : null;
  const blocks = (d.exercises ?? []).flatMap((ex) => {
    const sets = d.sets?.[ex.id] ?? [];
    const ordered = [...sets.filter((s) => s.completed), ...sets.filter((s) => !s.completed)];
    return ordered.length > 0 ? [newBlock([{ ex, sets: ordered }])] : [];
  });
  if (blocks.length === 0) return null;
  return {
    date: d.date,
    startedAt: Date.now(),
    scene: d.scene ?? '健身房',
    restSec: 90,
    blocks,
    at: nextPosition(blocks, 0),
  };
}
