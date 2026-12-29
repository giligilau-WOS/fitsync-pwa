import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Dumbbell,
  Flame,
  Home,
  Building2,
  Plus,
  Trash2,
  Camera,
} from 'lucide-react';
import {
  ALL_EQUIPMENTS,
  ALL_MUSCLES,
  BAND_LEVELS,
  BandLevel,
  CARDIO_TYPES,
  CardioActivityType,
  CardioEntry,
  EquipmentType,
  ExerciseDefinition,
  MuscleGroup,
  StrengthSetEntry,
  WorkoutScene,
  WorkoutTemplate,
  calculateEffectiveSets,
  calculateEstimated1RM,
} from '../types/fitness';
import { CardioHistory, StrengthHistory } from '../components/WorkoutHistory';
import {
  DraftSet,
  loadRestEndsAt,
  loadWorkoutDraft,
  saveRestEndsAt,
  saveWorkoutDraft,
} from '../services/localStore';
import { useDateFollowingToday } from '../utils/localDate';

interface WorkoutPageProps {
  exercises: ExerciseDefinition[];
  templates: WorkoutTemplate[];
  strengthSets: StrengthSetEntry[];
  initialSubMode?: 'strength' | 'cardio';
  onAddStrengthSets: (newSets: StrengthSetEntry[]) => void;
  cardioEntries: CardioEntry[];
  onAddCardio: (entry: CardioEntry) => void;
  onChangeCardio: (before: CardioEntry, after: CardioEntry | null) => void;
  onChangeStrength: (before: StrengthSetEntry, after: StrengthSetEntry | null) => void;
  onAddCustomExercise: (ex: ExerciseDefinition) => void;
  onJumpToScan: () => void;
}

export const WorkoutPage: React.FC<WorkoutPageProps> = ({
  exercises,
  templates,
  strengthSets,
  initialSubMode = 'strength',
  onAddStrengthSets,
  cardioEntries,
  onAddCardio,
  onChangeCardio,
  onChangeStrength,
  onAddCustomExercise,
  onJumpToScan,
}) => {
  const [subMode, setSubMode] = useState<'strength' | 'cardio'>(initialSubMode);
  const [sceneFilter, setSceneFilter] = useState<'全部' | WorkoutScene>('全部');
  const [equipFilter, setEquipFilter] = useState<'全部' | EquipmentType>('全部');
  const [muscleFilter, setMuscleFilter] = useState<'全部' | MuscleGroup>('全部');

  const [savedDraft] = useState(loadWorkoutDraft);
  const [activeScene, setActiveScene] = useState<WorkoutScene>(savedDraft?.scene ?? '健身房');
  const [selectedExercises, setSelectedExercises] = useState<ExerciseDefinition[]>(
    savedDraft?.exercises ?? [],
  );
  const [draftDate, setDraftDate] = useState<string | null>(savedDraft?.date ?? null);
  const [draftSetsMap, setDraftSetsMap] = useState<Record<string, DraftSet[]>>(
    savedDraft?.sets ?? {},
  );
  const [workoutSavedMsg, setWorkoutSavedMsg] = useState<string | null>(null);

  // Rest timer
  const [restEndsAt, setRestEndsAt] = useState(loadRestEndsAt);
  const [now, setNow] = useState(() => Date.now());
  const restSeconds = Math.max(0, Math.ceil((restEndsAt - now) / 1000));

  // Custom exercise form
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customEquip, setCustomEquip] = useState<EquipmentType>('彈力帶');
  const [customPrimary, setCustomPrimary] = useState<MuscleGroup>('胸');
  const [customSecondaries, setCustomSecondaries] = useState<MuscleGroup[]>([]);
  const [customScene, setCustomScene] = useState<WorkoutScene>('居家');
  const [customTimeBased, setCustomTimeBased] = useState(false);

  // Cardio form
  const { date: cardioDate, setDate: setCardioDate, today } = useDateFollowingToday();
  const [cardioType, setCardioType] = useState<CardioActivityType>('慢跑');
  const [cardioTime, setCardioTime] = useState('19:30');
  const [cardioDuration, setCardioDuration] = useState('');
  const [cardioActiveKcal, setCardioActiveKcal] = useState('');
  const [cardioAvgHr, setCardioAvgHr] = useState('');
  const [editingCardio, setEditingCardio] = useState<CardioEntry | null>(null);
  const cardioFormRef = useRef<HTMLFormElement>(null);
  const [cardioDistance, setCardioDistance] = useState('');
  const [cardioNotes, setCardioNotes] = useState('');

  // A workout belongs to the day it was started, even if saved after midnight.
  const workoutDate = draftDate ?? today;
  useEffect(() => {
    saveWorkoutDraft(
      selectedExercises.length > 0
        ? { date: workoutDate, scene: activeScene, exercises: selectedExercises, sets: draftSetsMap }
        : null,
    );
  }, [workoutDate, activeScene, selectedExercises, draftSetsMap]);

  useEffect(() => {
    setSubMode(initialSubMode);
  }, [initialSubMode]);

  // Count down to a saved end time, so leaving the page or locking the phone does not stop it.
  useEffect(() => {
    if (restEndsAt <= Date.now()) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= restEndsAt) clearInterval(t);
    }, 500);
    return () => clearInterval(t);
  }, [restEndsAt]);

  const filteredExercises = useMemo(() => {
    return exercises.filter((ex) => {
      if (sceneFilter !== '全部' && !ex.scene.includes(sceneFilter)) return false;
      if (equipFilter !== '全部' && ex.equipmentType !== equipFilter) return false;
      if (muscleFilter !== '全部' && ex.primaryMuscle !== muscleFilter) return false;
      return true;
    });
  }, [exercises, sceneFilter, equipFilter, muscleFilter]);

  // Previous best / last session lookup for ghost prefill & PR detection
  const getLastSetsForExercise = (exerciseId: string): StrengthSetEntry[] => {
    const history = strengthSets.filter((s) => s.exerciseId === exerciseId);
    if (history.length === 0) return [];
    const lastDate = [...history].sort((a, b) => b.date.localeCompare(a.date))[0].date;
    return history
      .filter((s) => s.date === lastDate)
      .sort((a, b) => a.setNumber - b.setNumber);
  };

  const getAllTimeBest1Rm = (exerciseId: string): number => {
    const history = strengthSets.filter((s) => s.exerciseId === exerciseId);
    return history.reduce((max, s) => Math.max(max, s.estimated1Rm), 0);
  };

  const addExerciseToSession = (ex: ExerciseDefinition) => {
    if (selectedExercises.some((e) => e.id === ex.id)) return;
    const prev = getLastSetsForExercise(ex.id);
    const defaultCount = prev.length > 0 ? prev.length : ex.defaultSets || 3;
    const initialDrafts: DraftSet[] = Array.from({ length: defaultCount }).map((_, idx) => ({
      id: `${ex.id}_${Date.now()}_${idx}`,
      weightKg: prev[idx]?.weightKg ?? (ex.equipmentType === '機械式' || ex.equipmentType === '自由重量' ? 20 : 0),
      bandLevel: prev[idx]?.bandLevel ?? '中',
      reps: prev[idx]?.reps ?? ex.defaultReps ?? 12,
      completed: false,
    }));
    if (selectedExercises.length === 0) setDraftDate(today);
    setSelectedExercises((p) => [...p, ex]);
    setDraftSetsMap((m) => ({ ...m, [ex.id]: initialDrafts }));
  };

  const applyTemplate = (tpl: WorkoutTemplate) => {
    setActiveScene(tpl.scene);
    const list: ExerciseDefinition[] = [];
    const map: Record<string, DraftSet[]> = {};
    for (const exId of tpl.exerciseIds) {
      const ex = exercises.find((e) => e.id === exId);
      if (!ex) continue;
      list.push(ex);
      const prev = getLastSetsForExercise(ex.id);
      const defaultCount = prev.length > 0 ? prev.length : ex.defaultSets || 3;
      map[ex.id] = Array.from({ length: defaultCount }).map((_, idx) => ({
        id: `${ex.id}_${Date.now()}_${idx}`,
        weightKg: prev[idx]?.weightKg ?? (ex.equipmentType === '機械式' || ex.equipmentType === '自由重量' ? 20 : 0),
        bandLevel: prev[idx]?.bandLevel ?? '中',
        reps: prev[idx]?.reps ?? ex.defaultReps ?? 12,
        completed: false,
      }));
    }
    setDraftDate(today);
    setSelectedExercises(list);
    setDraftSetsMap(map);
  };

  const updateDraftSet = (exId: string, setId: string, patch: Partial<DraftSet>) => {
    setDraftSetsMap((prev) => ({
      ...prev,
      [exId]: (prev[exId] || []).map((s) => (s.id === setId ? { ...s, ...patch } : s)),
    }));
  };

  const addDraftSetRow = (ex: ExerciseDefinition) => {
    const current = draftSetsMap[ex.id] || [];
    const last = current[current.length - 1];
    setDraftSetsMap((prev) => ({
      ...prev,
      [ex.id]: [
        ...current,
        {
          id: `${ex.id}_${Date.now()}_n`,
          weightKg: last?.weightKg ?? 0,
          bandLevel: last?.bandLevel ?? '中',
          reps: last?.reps ?? ex.defaultReps ?? 12,
          completed: false,
        },
      ],
    }));
  };

  const removeExerciseFromSession = (exId: string) => {
    setSelectedExercises((p) => p.filter((e) => e.id !== exId));
    setDraftSetsMap((prev) => {
      const next = { ...prev };
      delete next[exId];
      return next;
    });
  };

  const startRestTimer = (secs: number) => {
    const endsAt = secs > 0 ? Date.now() + secs * 1000 : 0;
    setNow(Date.now());
    setRestEndsAt(endsAt);
    saveRestEndsAt(endsAt);
  };

  // Live effective sets calculation for completed sets in current workout
  const completedSessionSets: StrengthSetEntry[] = useMemo(() => {
    const out: StrengthSetEntry[] = [];
    for (const ex of selectedExercises) {
      const rows = (draftSetsMap[ex.id] || []).filter((r) => r.completed);
      rows.forEach((r, idx) => {
        out.push({
          id: r.id,
          sessionId: 'draft',
          date: workoutDate,
          scene: activeScene,
          equipmentType: ex.equipmentType,
          exerciseId: ex.id,
          exerciseName: ex.name,
          primaryMuscle: ex.primaryMuscle,
          secondaryMuscles: ex.secondaryMuscles,
          setNumber: idx + 1,
          weightKg: r.weightKg,
          bandLevel: ex.equipmentType === '彈力帶' ? r.bandLevel : undefined,
          reps: r.reps,
          isTimeBased: ex.isTimeBased,
          estimated1Rm: calculateEstimated1RM(r.weightKg, r.reps, ex.isTimeBased),
          volumeKg: ex.isTimeBased ? 0 : Number((r.weightKg * r.reps).toFixed(1)),
        });
      });
    }
    return out;
  }, [selectedExercises, draftSetsMap, activeScene, workoutDate]);

  const liveEffectiveSets = useMemo(
    () => calculateEffectiveSets(completedSessionSets),
    [completedSessionSets],
  );

  const handleSaveWorkout = () => {
    if (completedSessionSets.length === 0) {
      setWorkoutSavedMsg('請至少勾選一組已完成 (✓) 再儲存。');
      return;
    }
    const sessionId = `ses_${Date.now()}`;
    const finalSets = completedSessionSets.map((s, i) => ({
      ...s,
      id: `${sessionId}_${i + 1}`,
      sessionId,
    }));
    onAddStrengthSets(finalSets);
    setSelectedExercises([]);
    setDraftSetsMap({});
    setWorkoutSavedMsg(`已儲存本次訓練共 ${finalSets.length} 組紀錄！`);
    setTimeout(() => setWorkoutSavedMsg(null), 3500);
  };

  const handleCreateCustomExercise = () => {
    if (!customName.trim()) return;
    const newEx: ExerciseDefinition = {
      id: `custom_${Date.now()}`,
      name: customName.trim(),
      scene: [customScene],
      equipmentType: customEquip,
      primaryMuscle: customPrimary,
      secondaryMuscles: customSecondaries.filter((m) => m !== customPrimary),
      isTimeBased: customTimeBased,
      defaultReps: customTimeBased ? 45 : 12,
      defaultSets: 3,
      isCustom: true,
    };
    onAddCustomExercise(newEx);
    addExerciseToSession(newEx);
    setCustomName('');
    setCustomSecondaries([]);
    setShowCustomModal(false);
  };

  const resetCardioForm = () => {
    setEditingCardio(null);
    setCardioDuration('');
    setCardioActiveKcal('');
    setCardioAvgHr('');
    setCardioDistance('');
    setCardioNotes('');
  };

  const startEditCardio = (c: CardioEntry) => {
    setEditingCardio(c);
    setCardioType(c.activityType);
    setCardioDate(c.date);
    setCardioTime(c.time);
    setCardioDuration(String(c.durationMin));
    setCardioActiveKcal(String(c.activeKcal));
    setCardioAvgHr(c.avgHr ? String(c.avgHr) : '');
    setCardioDistance(c.distanceKm ? String(c.distanceKm) : '');
    setCardioNotes(c.notes ?? '');
    cardioFormRef.current?.scrollIntoView({ block: 'start' });
  };

  const handleSaveCardio = (e: React.FormEvent) => {
    e.preventDefault();
    const entry: CardioEntry = {
      ...editingCardio, // keep fields the form does not show
      id: editingCardio?.id ?? `c_${Date.now()}`,
      date: cardioDate,
      time: cardioTime,
      activityType: cardioType,
      durationMin: Number(cardioDuration) || 0,
      activeKcal: Number(cardioActiveKcal) || 0,
      avgHr: cardioAvgHr ? Number(cardioAvgHr) : undefined,
      distanceKm: cardioDistance ? Number(cardioDistance) : undefined,
      source: editingCardio?.source ?? 'manual',
      notes: cardioNotes || undefined,
    };
    if (editingCardio) {
      onChangeCardio(editingCardio, entry);
      setCardioDate(today);
    } else {
      onAddCardio(entry);
    }
    resetCardioForm();
    setWorkoutSavedMsg(`${editingCardio ? '已修改' : '已新增'}「${cardioType}」${entry.durationMin} 分鐘紀錄！`);
    setTimeout(() => setWorkoutSavedMsg(null), 3000);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Sub-mode Toggle */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-borderSubtle bg-surface p-1.5">
        <button
          onClick={() => setSubMode('strength')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
            subMode === 'strength'
              ? 'bg-strength text-canvas shadow'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Dumbbell className="h-4 w-4" />
          重量 / 居家訓練
        </button>
        <button
          onClick={() => setSubMode('cardio')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
            subMode === 'cardio'
              ? 'bg-cardio text-canvas shadow'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Flame className="h-4 w-4" />
          有氧 / Apple Watch
        </button>
      </div>

      {workoutSavedMsg && (
        <div className="rounded-xl border border-fat/30 bg-fat/15 px-4 py-2.5 text-xs font-semibold text-fat">
          {workoutSavedMsg}
        </div>
      )}

      {subMode === 'strength' ? (
        <div className="space-y-4">
          {/* Live Effective Sets Bar */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">
                本次有效組數（主肌群 +1 / 次要 +0.5）
              </span>
              <span className="text-[11px] text-slate-400">
                已完成 {completedSessionSets.length} 組
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {ALL_MUSCLES.map((m) => (
                <div
                  key={m}
                  className={`rounded-xl py-1.5 text-center ${
                    liveEffectiveSets[m] > 0
                      ? 'bg-strength/20 text-strength border border-strength/30'
                      : 'bg-canvas/60 text-slate-500'
                  }`}
                >
                  <p className="text-[10px] font-medium">{m}</p>
                  <p className="text-sm font-bold">{liveEffectiveSets[m]}</p>
                </div>
              ))}
            </div>

            {/* Rest Timer Strip */}
            <div className="mt-3 flex items-center justify-between rounded-xl bg-canvas/70 px-3 py-2">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Clock className="h-4 w-4 text-strength" />
                <span className="font-mono text-sm font-bold text-white">
                  {restSeconds > 0
                    ? `${Math.floor(restSeconds / 60)}:${String(restSeconds % 60).padStart(2, '0')}`
                    : '組間休息'}
                </span>
              </div>
              <div className="flex gap-1.5">
                {[60, 90, 120].map((s) => (
                  <button
                    key={s}
                    onClick={() => startRestTimer(s)}
                    className="rounded-lg bg-elevated px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-strength/20 hover:text-strength"
                  >
                    {s}s
                  </button>
                ))}
                {restSeconds > 0 && (
                  <button
                    onClick={() => startRestTimer(0)}
                    className="rounded-lg bg-alert/20 px-2 py-1 text-[11px] font-semibold text-alert"
                  >
                    歸零
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Starter Templates */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold tracking-wide text-slate-400">快速套用課表模板</h3>
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  onClick={() => applyTemplate(tpl)}
                  className="min-w-[185px] shrink-0 rounded-2xl border border-borderSubtle bg-surface p-3 text-left transition hover:border-strength/50 active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 rounded-md bg-elevated px-2 py-0.5 text-[10px] font-semibold text-strength">
                      {tpl.scene === '居家' ? <Home className="h-3 w-3" /> : <Building2 className="h-3 w-3" />}
                      {tpl.scene}
                    </span>
                    <span className="text-[10px] text-slate-500">{tpl.exerciseIds.length} 動作</span>
                  </div>
                  <p className="mt-2 text-xs font-bold text-white">{tpl.name}</p>
                  <p className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">{tpl.muscleGroups.join(' · ')}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Active Workout Exercises */}
          {selectedExercises.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">進行中訓練（{activeScene}{workoutDate !== today ? ` · ${workoutDate}` : ''}）</h3>
                <button
                  onClick={handleSaveWorkout}
                  className="rounded-xl bg-fat px-4 py-2 text-xs font-bold text-canvas shadow hover:opacity-90"
                >
                  儲存本次紀錄
                </button>
              </div>

              {selectedExercises.map((ex) => {
                const prevSets = getLastSetsForExercise(ex.id);
                const best1Rm = getAllTimeBest1Rm(ex.id);
                const rows = draftSetsMap[ex.id] || [];

                return (
                  <div
                    key={ex.id}
                    className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-white">{ex.name}</span>
                          <span className="rounded bg-elevated px-1.5 py-0.5 text-[10px] text-slate-300">
                            {ex.equipmentType}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">
                          主肌群：<span className="font-semibold text-strength">{ex.primaryMuscle} (+1)</span>
                          {ex.secondaryMuscles.length > 0 && (
                            <>
                              {' '}· 次要：<span className="text-slate-300">{ex.secondaryMuscles.join('、')} (+0.5)</span>
                            </>
                          )}
                        </p>
                      </div>
                      <button
                        onClick={() => removeExerciseFromSession(ex.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-alert/15 hover:text-alert"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Adaptive input rows */}
                    <div className="space-y-2">
                      {rows.map((r, idx) => {
                        const est1Rm = calculateEstimated1RM(r.weightKg, r.reps, ex.isTimeBased);
                        const isPr =
                          (ex.equipmentType === '機械式' || ex.equipmentType === '自由重量') &&
                          best1Rm > 0 &&
                          est1Rm > best1Rm &&
                          r.completed;
                        const prevHint = prevSets[idx];

                        return (
                          <div
                            key={r.id}
                            className={`flex items-center gap-2 rounded-xl px-2.5 py-2 transition ${
                              r.completed ? 'bg-fat/10 border border-fat/30' : 'bg-elevated/70 border border-transparent'
                            }`}
                          >
                            <span className="w-5 text-center text-xs font-bold text-slate-400">
                              {idx + 1}
                            </span>

                            {/* Equipment-specific load input */}
                            {(ex.equipmentType === '機械式' || ex.equipmentType === '自由重量') && (
                              <div className="flex flex-1 items-center gap-1">
                                <input
                                  type="number"
                                  step="2.5"
                                  value={r.weightKg}
                                  onChange={(e) =>
                                    updateDraftSet(ex.id, r.id, { weightKg: Number(e.target.value) || 0 })
                                  }
                                  className="w-16 rounded-lg bg-canvas px-2 py-1.5 text-center text-sm font-bold text-white focus:outline-none focus:ring-1 focus:ring-strength"
                                />
                                <span className="text-[11px] text-slate-400">kg</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDraftSet(ex.id, r.id, { weightKg: Number((r.weightKg + 2.5).toFixed(1)) })
                                  }
                                  className="rounded-md bg-canvas px-1.5 py-1 text-[10px] font-bold text-strength"
                                >
                                  +2.5
                                </button>
                              </div>
                            )}

                            {ex.equipmentType === '彈力帶' && (
                              <select
                                value={r.bandLevel}
                                onChange={(e) =>
                                  updateDraftSet(ex.id, r.id, { bandLevel: e.target.value as BandLevel })
                                }
                                className="flex-1 rounded-lg bg-canvas px-2 py-1.5 text-xs font-bold text-strength focus:outline-none"
                              >
                                {BAND_LEVELS.map((lv) => (
                                  <option key={lv} value={lv}>
                                    阻力：{lv}
                                  </option>
                                ))}
                              </select>
                            )}

                            {ex.equipmentType === '徒手' && (
                              <span className="flex-1 text-xs text-slate-400">
                                徒手{prevHint ? ` (上次 ${prevHint.reps}${ex.isTimeBased ? 's' : '下'})` : ''}
                              </span>
                            )}

                            {/* Reps / Seconds input */}
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                value={r.reps}
                                onChange={(e) =>
                                  updateDraftSet(ex.id, r.id, { reps: Number(e.target.value) || 0 })
                                }
                                className="w-14 rounded-lg bg-canvas px-2 py-1.5 text-center text-sm font-bold text-white focus:outline-none focus:ring-1 focus:ring-strength"
                              />
                              <span className="text-[11px] text-slate-400">
                                {ex.isTimeBased ? '秒' : '下'}
                              </span>
                            </div>

                            {isPr && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">
                                <Award className="h-3 w-3" />
                                PR
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                const nextDone = !r.completed;
                                updateDraftSet(ex.id, r.id, { completed: nextDone });
                                if (nextDone) startRestTimer(90);
                              }}
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition active:scale-95 ${
                                r.completed
                                  ? 'bg-fat text-canvas'
                                  : 'bg-canvas text-slate-400 hover:text-white'
                              }`}
                            >
                              <Check className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      onClick={() => addDraftSetRow(ex)}
                      className="flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-borderSubtle py-1.5 text-xs font-medium text-slate-400 hover:border-strength/50 hover:text-strength"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新增一組
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Preset Exercise Library Browser */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">內建動作庫（{filteredExercises.length}）</h3>
              <button
                onClick={() => setShowCustomModal(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-strength/15 px-3 py-1.5 text-xs font-semibold text-strength hover:bg-strength/25"
              >
                <Plus className="h-3.5 w-3.5" />
                新增自訂動作
              </button>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-1.5">
              {(['全部', '居家', '健身房'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setSceneFilter(s)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    sceneFilter === s ? 'bg-strength text-canvas' : 'bg-elevated text-slate-300'
                  }`}
                >
                  {s}
                </button>
              ))}
              <span className="mx-1 self-center text-slate-600">|</span>
              {(['全部', ...ALL_EQUIPMENTS] as const).map((eq) => (
                <button
                  key={eq}
                  onClick={() => setEquipFilter(eq)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    equipFilter === eq ? 'bg-fat text-canvas' : 'bg-elevated text-slate-300'
                  }`}
                >
                  {eq}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['全部', ...ALL_MUSCLES] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMuscleFilter(m)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    muscleFilter === m ? 'bg-cardio text-canvas font-bold' : 'bg-canvas text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="grid max-h-[340px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {filteredExercises.map((ex) => {
                const alreadyAdded = selectedExercises.some((s) => s.id === ex.id);
                return (
                  <button
                    key={ex.id}
                    onClick={() => addExerciseToSession(ex)}
                    className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                      alreadyAdded
                        ? 'border-strength/40 bg-strength/10'
                        : 'border-borderSubtle bg-elevated/60 hover:border-strength/40'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold text-white">{ex.name}</p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {ex.equipmentType} · 主 {ex.primaryMuscle}
                        {ex.secondaryMuscles.length > 0 ? ` / 次 ${ex.secondaryMuscles.join('、')}` : ''}
                      </p>
                    </div>
                    <Plus className="h-4 w-4 shrink-0 text-strength" />
                  </button>
                );
              })}
            </div>
          </div>

          <StrengthHistory sets={strengthSets} onChange={onChangeStrength} />
        </div>
      ) : (
        /* Cardio Logging Mode */
        <div className="space-y-4">
          <div className="flex w-full items-center justify-between rounded-2xl border border-cardio/30 bg-cardio/10 p-4 text-left">
            <div>
              <p className="text-sm font-bold text-white">有氧紀錄同步說明</p>
              <p className="mt-0.5 text-xs text-slate-300">
                可在此快速新增，或用 Gemini 整理 Apple Watch 數據寫入 Google Sheets「Cardio_Log」後同步。
              </p>
            </div>
          </div>

          <form
            ref={cardioFormRef}
            onSubmit={handleSaveCardio}
            className="scroll-mt-24 rounded-2xl border border-borderSubtle bg-surface p-4 space-y-4">
            <h3 className="text-sm font-bold text-white">{editingCardio ? '修改有氧紀錄' : '手動新增有氧紀錄'}</h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {CARDIO_TYPES.map((type) => (
                <button
                  type="button"
                  key={type}
                  onClick={() => setCardioType(type)}
                  className={`rounded-xl py-2.5 text-xs font-bold transition ${
                    cardioType === type
                      ? 'bg-cardio text-canvas'
                      : 'bg-elevated text-slate-300 hover:bg-borderSubtle'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">日期</label>
                <input
                  type="date"
                  value={cardioDate}
                  onChange={(e) => setCardioDate(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">時間</label>
                <input
                  type="time"
                  value={cardioTime}
                  onChange={(e) => setCardioTime(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">運動時間 (分鐘)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={cardioDuration}
                  onChange={(e) => setCardioDuration(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm font-bold text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">動態消耗 (kcal)</label>
                <input
                  type="number"
                  value={cardioActiveKcal}
                  onChange={(e) => setCardioActiveKcal(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm font-bold text-cardio"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">平均心率 (bpm, 選填)</label>
                <input
                  type="number"
                  value={cardioAvgHr}
                  onChange={(e) => setCardioAvgHr(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">距離 (km, 選填)</label>
                <input
                  type="number"
                  step="0.1"
                  value={cardioDistance}
                  onChange={(e) => setCardioDistance(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">備註（例如：雙打幾場、坡度阻力）</label>
              <input
                type="text"
                value={cardioNotes}
                onChange={(e) => setCardioNotes(e.target.value)}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-cardio py-3 text-sm font-bold text-canvas hover:opacity-90 active:scale-[0.99]"
            >
              {editingCardio ? '儲存修改' : '儲存有氧紀錄'}
            </button>
            {editingCardio && (
              <button
                type="button"
                onClick={() => {
                  resetCardioForm();
                  setCardioDate(today);
                }}
                className="w-full py-1 text-xs font-semibold text-slate-400"
              >
                取消
              </button>
            )}
          </form>

          <CardioHistory
            entries={cardioEntries}
            onEdit={startEditCardio}
            onDelete={(c) => {
              if (editingCardio?.id === c.id) resetCardioForm();
              onChangeCardio(c, null);
            }}
          />
        </div>
      )}

      {/* Custom Exercise Modal */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="sheet-max-h sheet-scroll w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl border border-borderSubtle bg-surface px-5 pt-5 space-y-4 sm:rounded-3xl">
            <h3 className="text-base font-bold text-white">新增自訂訓練動作</h3>
            <div>
              <label className="mb-1 block text-xs text-slate-400">動作名稱</label>
              <input
                type="text"
                placeholder="例如：壺鈴擺盪"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">場景</label>
                <select
                  value={customScene}
                  onChange={(e) => setCustomScene(e.target.value as WorkoutScene)}
                  className="w-full rounded-xl bg-elevated px-3 py-2 text-sm text-white"
                >
                  <option value="居家">居家</option>
                  <option value="健身房">健身房</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">器材</label>
                <select
                  value={customEquip}
                  onChange={(e) => setCustomEquip(e.target.value as EquipmentType)}
                  className="w-full rounded-xl bg-elevated px-3 py-2 text-sm text-white"
                >
                  {ALL_EQUIPMENTS.map((eq) => (
                    <option key={eq} value={eq}>{eq}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">主要肌群 (+1.0 組)</label>
              <div className="grid grid-cols-6 gap-1.5">
                {ALL_MUSCLES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCustomPrimary(m)}
                    className={`rounded-lg py-1.5 text-xs font-bold ${
                      customPrimary === m ? 'bg-strength text-canvas' : 'bg-elevated text-slate-300'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">次要協同肌群 (+0.5 組，可複選)</label>
              <div className="grid grid-cols-6 gap-1.5">
                {ALL_MUSCLES.filter((m) => m !== customPrimary).map((m) => {
                  const active = customSecondaries.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setCustomSecondaries((prev) =>
                          active ? prev.filter((x) => x !== m) : [...prev, m],
                        )
                      }
                      className={`rounded-lg py-1.5 text-xs font-semibold ${
                        active ? 'bg-fat/25 text-fat border border-fat/40' : 'bg-elevated text-slate-400'
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={customTimeBased}
                onChange={(e) => setCustomTimeBased(e.target.checked)}
              />
              以秒數計時（例如棒式）
            </label>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowCustomModal(false)}
                className="rounded-xl bg-elevated px-4 py-2 text-xs font-semibold text-slate-300"
              >
                取消
              </button>
              <button
                onClick={handleCreateCustomExercise}
                className="rounded-xl bg-strength px-4 py-2 text-xs font-bold text-canvas"
              >
                建立並加入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
