import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATES, PRESET_EXERCISES, isOpposite } from '../data/exercises';
import { StrengthSetEntry } from '../types/fitness';
import {
  WorkoutDraft,
  addBlocks,
  changeRounds,
  completeSet,
  currentSet,
  doneCount,
  draftEntries,
  editCurrentSet,
  newBlock,
  pairBlock,
  pastWorkouts,
  planItem,
  readDraft,
  recentPairs,
  repeatWorkout,
  restSavedSec,
  setText,
  shortName,
  splitBlock,
  swapExercise,
  templateBlocks,
  undoSet,
} from '../utils/workout';

const ex = (id: string) => PRESET_EXERCISES.find((x) => x.id === id)!;
const [press, row, curl, pushdown, bandRow] = [
  'mac_chest_press', 'mac_seated_row', 'mac_cable_curl', 'mac_tricep_pushdown', 'band_row',
].map(ex);

const empty: WorkoutDraft = {
  date: '2026-05-20', startedAt: 1779235200000, scene: '健身房', restSec: 90, blocks: [], at: null,
};
const pair = (a = press, b = row, rounds = 3) => newBlock([planItem(a, [], rounds), planItem(b, [], rounds)]);
const start = (...blocks: ReturnType<typeof pair>[]) => addBlocks(empty, blocks);
const nowDoing = (d: WorkoutDraft) => {
  const item = d.blocks.find((b) => b.id === d.at?.block)?.items[d.at!.item];
  return item ? `${item.ex.id} ${doneCount(item) + 1}` : null;
};
/** Does `n` sets in the order the app asks for them; `|` marks a rest. */
const doSets = (d: WorkoutDraft, n: number) => {
  const log: string[] = [];
  for (let i = 0; i < n && d.at; i++) {
    log.push(nowDoing(d)!);
    const next = completeSet(d, d.at);
    d = next.draft;
    if (next.rest) log.push('|');
  }
  return { draft: d, log };
};

describe('supersets', () => {
  it('alternates two exercises and rests only after both', () => {
    const { draft, log } = doSets(start(pair(press, row, 2)), 10);
    expect(log).toEqual([
      'mac_chest_press 1', 'mac_seated_row 1', '|', 'mac_chest_press 2', 'mac_seated_row 2', '|',
    ]);
    expect(draft.at).toBeNull();
  });

  it('lets the partner go first', () => {
    const d = start(pair(press, row, 2));
    const { log } = doSets({ ...d, at: { ...d.at!, item: 1 } }, 3);
    expect(log).toEqual(['mac_seated_row 1', 'mac_chest_press 1', '|', 'mac_chest_press 2']);
  });

  it('rests after every set of a single exercise and goes on to the next block', () => {
    const { log } = doSets(start(newBlock([planItem(curl, [], 2)]), pair()), 3);
    expect(log).toEqual(['mac_cable_curl 1', '|', 'mac_cable_curl 2', '|', 'mac_chest_press 1']);
  });

  it('marks each pair in the notes and leaves single exercises alone', () => {
    const single = newBlock([planItem(ex('mac_leg_press'), [], 1)]);
    const { draft } = doSets(start(pair(press, row, 1), single, pair(curl, pushdown, 1)), 5);
    const saved = draftEntries(draft);
    expect(saved.map((s) => [s.exerciseId, s.setNumber, s.notes])).toEqual([
      ['mac_chest_press', 1, '超級組A'], ['mac_seated_row', 1, '超級組A'],
      ['mac_leg_press', 1, undefined],
      ['mac_cable_curl', 1, '超級組B'], ['mac_tricep_pushdown', 1, '超級組B'],
    ]);
    expect(new Set(saved.map((s) => s.id)).size).toBe(5);
    expect(draftEntries(draft)[0].id).not.toBe(saved[0].id);
  });

  it('does not call it a superset when only one side was done', () => {
    const { draft } = doSets(start(pair()), 1);
    expect(draftEntries(draft)).toMatchObject([{ exerciseId: 'mac_chest_press' }]);
    expect(draftEntries(draft)[0].notes).toBeUndefined();
  });

  it('counts sets on when an exercise comes back later in the workout', () => {
    const { draft } = doSets(start(pair(press, row, 1), pair(press, curl, 1)), 4);
    const chest = draftEntries(draft).filter((s) => s.exerciseId === 'mac_chest_press');
    expect(chest.map((s) => [s.setNumber, s.notes])).toEqual([[1, '超級組A'], [2, '超級組B']]);
  });
});

describe('changing a workout on the way', () => {
  it('splits a pair and keeps what was done', () => {
    const { draft } = doSets(start(pair()), 3);
    const split = splitBlock(draft, draft.blocks[0].id);
    expect(split.blocks.map((b) => b.items.map((i) => doneCount(i)))).toEqual([[2], [1]]);
    expect(nowDoing(split)).toBe('mac_seated_row 2');
  });

  it('pairs with an exercise from the plan instead of adding it twice', () => {
    const d = start(newBlock([planItem(press, [], 4)]), newBlock([planItem(row, [], 3)]));
    const joined = pairBlock(d, d.blocks[0].id, row, []);
    expect(joined.blocks.map((b) => b.items.map((i) => [i.ex.id, i.sets.length]))).toEqual([
      [['mac_chest_press', 4], ['mac_seated_row', 4]],
    ]);
  });

  it('swaps a taken machine: done sets stay, the round is still completed', () => {
    const { draft } = doSets(start(pair()), 3); // press 2, row 1: row is up
    const swapped = swapExercise(draft, draft.at!, bandRow, []);
    expect(nowDoing(swapped)).toBe('band_row 1');
    const { draft: end, log } = doSets(swapped, 10);
    expect(log).toEqual(['band_row 1', '|', 'mac_chest_press 2', 'band_row 2', '|']);
    expect(draftEntries(end).map((s) => `${s.exerciseId} ${s.setNumber} ${s.notes}`)).toEqual([
      'mac_chest_press 1 超級組A', 'mac_seated_row 1 超級組A',
      'mac_chest_press 2 超級組B', 'mac_chest_press 3 超級組B',
      'band_row 1 超級組B', 'band_row 2 超級組B',
    ]);
  });

  it('swaps in place when nothing was done with it yet', () => {
    const { draft } = doSets(start(pair()), 1);
    const swapped = swapExercise(draft, draft.at!, bandRow, []);
    expect(swapped.blocks).toHaveLength(1);
    expect(doSets(swapped, 2).log).toEqual(['band_row 1', '|', 'mac_chest_press 2']);
  });

  it('changes the rounds but never drops finished sets', () => {
    const { draft } = doSets(start(pair()), 3);
    const id = draft.blocks[0].id;
    expect(changeRounds(draft, id, 1).blocks[0].items[0].sets).toHaveLength(4);
    const less = changeRounds(changeRounds(draft, id, -1), id, -1);
    expect(less.blocks[0].items.map((i) => i.sets.length)).toEqual([2, 2]);
    expect(nowDoing(less)).toBe('mac_seated_row 2');
  });

  it('one more round after the end continues there', () => {
    const { draft } = doSets(start(pair(press, row, 1)), 2);
    expect(nowDoing(changeRounds(draft, draft.blocks[0].id, 1))).toBe('mac_chest_press 2');
  });

  it('carries a changed weight to the later sets and takes back a wrong set', () => {
    let d = start(newBlock([planItem(press, [], 3)]));
    d = editCurrentSet(d, d.at!, { weightKg: 35 });
    d = completeSet(d, d.at!).draft;
    const item = d.blocks[0].items[0];
    expect(currentSet(item).weightKg).toBe(35);
    const back = undoSet(d, { block: d.blocks[0].id, item: 0 }, item.sets[0].id);
    expect(doneCount(back.blocks[0].items[0])).toBe(0);
    expect(back.blocks[0].items[0].sets).toHaveLength(3);
  });
});

describe('from earlier workouts', () => {
  const history: StrengthSetEntry[] = (() => {
    const old = doSets({ ...start(pair(curl, pushdown, 2)), date: '2026-05-10' }, 4).draft;
    const d = start(pair(press, row, 2), newBlock([planItem(ex('mac_leg_press'), [], 1)]));
    const heavier = editCurrentSet(d, d.at!, { weightKg: 42.5, reps: 8 });
    return [...draftEntries(old), ...draftEntries(doSets({ ...heavier, date: '2026-05-16' }, 5).draft)];
  })();
  const past = pastWorkouts(history);

  it('offers the pairs done before, newest first', () => {
    expect(recentPairs(past, PRESET_EXERCISES).map((p) => [p.date, p.rounds, ...p.exercises.map((x) => x.id)])).toEqual([
      ['2026-05-16', 2, 'mac_chest_press', 'mac_seated_row'],
      ['2026-05-10', 2, 'mac_cable_curl', 'mac_tricep_pushdown'],
    ]);
  });

  it('repeats the last workout with its pairs and weights', () => {
    const blocks = repeatWorkout(past[0], past, PRESET_EXERCISES);
    expect(blocks.map((b) => b.items.map((i) => setText(i.ex, i.sets[0])))).toEqual([
      ['42.5×8', '20×12'], ['20×12'],
    ]);
  });

  it('says how much rest a superset saves', () => {
    expect(restSavedSec([pair()], 90, true)).toBe(270);
    expect(restSavedSec([pair()], 90)).toBe(0);
  });
});

it('knows opposite muscles, not just muscle groups', () => {
  expect(isOpposite(press, row)).toBe(true);
  expect(isOpposite(curl, pushdown)).toBe(true);
  expect(isOpposite(curl, ex('fw_hammer_curl'))).toBe(false);
  expect(isOpposite(ex('mac_leg_extension'), ex('mac_leg_curl'))).toBe(true);
  expect(isOpposite(press, press)).toBe(false);
  const withoutPartner = PRESET_EXERCISES.filter((a) => !PRESET_EXERCISES.some((b) => isOpposite(a, b)));
  expect(withoutPartner.map((x) => x.id)).toEqual(['bw_calf_raise', 'band_monster_walk', 'mac_hip_abduction']);
});

it('opens a workout saved by the version before supersets', () => {
  const set = (id: string, completed: boolean) => ({ id, weightKg: 30, bandLevel: '中', reps: 10, completed });
  const draft = readDraft({
    date: '2026-05-20', scene: '健身房', exercises: [press, row],
    sets: { mac_chest_press: [set('a', false), set('b', true)], mac_seated_row: [set('c', false)] },
  })!;
  expect(nowDoing(draft)).toBe('mac_chest_press 2');
  expect(draftEntries(draft)).toHaveLength(1);
  expect(readDraft(null)).toBeNull();
});

it('shortens names and fills the ready-made plans', () => {
  expect(shortName('坐姿胸推機 (Chest Press)')).toBe('坐姿胸推機');
  expect(shortName('Cable 二頭彎舉')).toBe('Cable 二頭彎舉');
  for (const t of DEFAULT_TEMPLATES) {
    expect(templateBlocks(t, [], PRESET_EXERCISES)).toHaveLength(t.exerciseIds.length);
  }
});
