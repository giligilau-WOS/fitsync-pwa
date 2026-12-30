import { beforeEach, expect, it, vi } from 'vitest';
import { PRESET_EXERCISES } from '../data/exercises';
import { loadWorkoutDrafts, removeWorkoutDraft, saveWorkoutDraft } from '../services/localStore';
import { WorkoutDraft } from '../utils/workout';

const KEY = 'fitsync_workout_draft_v1';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

const draft = (date: string, restSec = 90): WorkoutDraft => ({
  date, startedAt: 0, scene: '健身房', restSec, at: null,
  blocks: [{ id: 'b', items: [{ ex: PRESET_EXERCISES[0], sets: [] }] }],
});
const dates = () => loadWorkoutDrafts().map((d) => d.date);

it('keeps an unfinished workout for every day', () => {
  saveWorkoutDraft(draft('2026-05-19'));
  saveWorkoutDraft(draft('2026-05-20'));
  saveWorkoutDraft(draft('2026-05-19', 60));
  expect(dates()).toEqual(['2026-05-20', '2026-05-19']);
  expect(loadWorkoutDrafts()[1].restSec).toBe(60);
  removeWorkoutDraft('2026-05-20');
  expect(dates()).toEqual(['2026-05-19']);
  removeWorkoutDraft('2026-05-19');
  expect(dates()).toEqual([]);
});

it('takes over the single workout of earlier versions', () => {
  store.set(KEY, JSON.stringify(draft('2026-05-19')));
  expect(dates()).toEqual(['2026-05-19']);
  saveWorkoutDraft(draft('2026-05-20'));
  expect(dates()).toEqual(['2026-05-19', '2026-05-20']);
});
