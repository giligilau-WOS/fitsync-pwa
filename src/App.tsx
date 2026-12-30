import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, SlidersHorizontal } from 'lucide-react';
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
  WaterTap,
  WorkoutTemplate,
} from './types/fitness';
import {
  enqueuePendingSync,
  enqueuePendingSyncMany,
  enqueueRecordChange,
  enqueueRestore,
  isUploading,
  loadAllExercises,
  loadBodyMetrics,
  loadCardioEntries,
  loadCustomExercises,
  loadDietEntries,
  loadPendingSync,
  loadSettings,
  loadStrengthSets,
  loadTemplates,
  loadWaterEntries,
  removePendingSync,
  resetToDemoData,
  saveBodyMetrics,
  saveCardioEntries,
  saveCustomExercises,
  saveDietEntries,
  saveSettings,
  saveStrengthSets,
  saveWorkoutDraft,
  saveWaterEntries,
  setUploading,
  settlePendingSync,
} from './services/localStore';
import {
  applyRecordChanges,
  appendWaterRows,
  getCachedGoogleToken,
  preloadGoogleLogin,
  pullAllFromGoogleSheets,
  pullAllFromPublicCsv,
  requestGoogleAccessToken,
} from './services/googleSheets';
import {
  addPendingWater,
  bodyKey,
  isWaterTap,
  mergePendingIntoPulled,
  mergeBody,
  mergeWater,
  entryKey,
  SheetData,
} from './services/pendingMerge';
import { missingFromDevice, parseBackup, settingsFromBackup } from './services/backup';
import { UpdateBanner } from './components/UpdateBanner';
import { Toast, ToastMessage } from './components/Toast';
import { applyTheme } from './utils/theme';
import { SyncStatus, TodayPage } from './pages/TodayPage';
import { WorkoutPage } from './pages/WorkoutPage';
import { StrengthPage } from './pages/StrengthPage';
import { WorkoutDraft } from './utils/workout';
import { restedMusclesText } from './utils/today';
import { localDateString } from './utils/localDate';
import { ScaleAndScanPage } from './pages/ScaleAndScanPage';
import { DietPage } from './pages/DietPage';
import { CrossAnalysisPage } from './pages/CrossAnalysisPage';
import { SettingsModal } from './components/SettingsModal';

type View = 'day' | 'data' | 'workout';
type DataTab = 'analysis' | 'body' | 'diet' | 'move';

const DATA_TABS: { key: DataTab; label: string }[] = [
  { key: 'analysis', label: '分析' },
  { key: 'body', label: '體重' },
  { key: 'diet', label: '飲食' },
  { key: 'move', label: '運動' },
];

const TAB_OF: Record<PendingSyncItem['type'], string> = {
  body: 'Sheet1',
  cardio: 'Cardio_Log',
  strength: 'Strength_Log',
  diet: 'Diet_Log',
  water: 'Water_Log',
};
const RECORD_TYPES: RecordType[] = ['body', 'cardio', 'strength', 'diet'];

const AUTO_SYNC_EVERY_MS = 60_000;

/** fetch() reports a lost connection as a TypeError with an English message. */
const errorText = (err: unknown) =>
  err instanceof TypeError || !(err instanceof Error)
    ? '連不上 Google，請確認網路後再試。'
    : err.message;

const newWaterTapId = () => `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

export function App() {
  const [view, setView] = useState<View>('day');
  const [dataTab, setDataTab] = useState<DataTab>('analysis');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [bodyMetrics, setBodyMetrics] = useState<BodyMetricEntry[]>(() => loadBodyMetrics());
  const [cardioEntries, setCardioEntries] = useState<CardioEntry[]>(() => loadCardioEntries());
  const [strengthSets, setStrengthSets] = useState<StrengthSetEntry[]>(() => loadStrengthSets());
  const [dietEntries, setDietEntries] = useState<DietEntry[]>(() => loadDietEntries());
  const [waterEntries, setWaterEntries] = useState<WaterEntry[]>(() => loadWaterEntries());
  const [exercises, setExercises] = useState<ExerciseDefinition[]>(() => loadAllExercises());
  const [templates] = useState<WorkoutTemplate[]>(() => loadTemplates());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [pendingSync, setPendingSync] = useState<PendingSyncItem[]>(() => loadPendingSync());
  /** Day the workout screen was opened for; null = today. */
  const [workoutDate, setWorkoutDate] = useState<string | null>(null);
  const [workoutKey, setWorkoutKey] = useState(0);
  const [resetCount, setResetCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const notify = (text: string, undo?: () => void) => setToast({ id: Date.now(), text, undo });

  useEffect(() => {
    saveBodyMetrics(bodyMetrics);
  }, [bodyMetrics]);

  useEffect(() => {
    saveCardioEntries(cardioEntries);
  }, [cardioEntries]);

  useEffect(() => {
    saveStrengthSets(strengthSets);
  }, [strengthSets]);

  useEffect(() => {
    saveDietEntries(dietEntries);
  }, [dietEntries]);

  useEffect(() => {
    saveWaterEntries(waterEntries);
  }, [waterEntries]);

  useEffect(() => applyTheme(settings.theme), [settings.theme]);

  const openView = (next: View) => {
    setView(next);
    window.scrollTo({ top: 0 });
  };

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const ensureToken = async (clientId: string) => {
    const existing = getCachedGoogleToken();
    if (existing) return existing;
    return requestGoogleAccessToken(clientId);
  };

  // Uploads and refreshes run one at a time: overlapping uploads would write rows twice, and a
  // refresh during an upload could not tell what the sheet is about to contain.
  const lastSyncRef = useRef<Promise<unknown>>(Promise.resolve());
  const runExclusive = (job: () => Promise<void>): Promise<void> => {
    const run = lastSyncRef.current.catch(() => {}).then(job);
    lastSyncRef.current = run;
    return run;
  };

  /** Replace local records with the sheet's, keeping what is still waiting to be uploaded. */
  const pullSheet = async (sid: string, token: string | null) => {
    const pulled: SheetData & { missingTabs?: string[] } = token
      ? await pullAllFromGoogleSheets(sid, token)
      : await pullAllFromPublicCsv(sid);
    // A missing tab says nothing about its records, so leave those alone.
    const missing = new Set(pulled.missingTabs ?? []);
    const pending = settlePendingSync(pulled, (x) => !missing.has(TAB_OF[x.type]));
    setPendingSync(pending);
    const merged = mergePendingIntoPulled(pulled, pending);
    setBodyMetrics(merged.bodyMetrics);
    if (!missing.has('Cardio_Log')) setCardioEntries(merged.cardio);
    if (!missing.has('Strength_Log')) setStrengthSets(merged.strength);
    if (!missing.has('Diet_Log')) setDietEntries(merged.diet);
    if (!missing.has('Water_Log')) setWaterEntries(merged.water);
    handleSaveSettings({
      ...loadSettings(),
      syncMode: 'google_sheets',
      lastSyncedAt: new Date().toISOString(),
    });
    setStale(false);
    setSyncError(null);
    return missing;
  };

  /** Asked for by the user: may open the Google sign-in window. Uploads first, then refreshes. */
  const handleSyncNow = async () => {
    const { spreadsheetId, googleClientId } = loadSettings();
    const sid = spreadsheetId.trim();
    if (!sid) {
      setSettingsOpen(true);
      return;
    }
    setIsSyncing(true);
    setSyncError(null);
    try {
      const token = googleClientId.trim() ? await ensureToken(googleClientId) : null;
      await runExclusive(async () => {
        if (token) await pushPending(sid, token);
        const missing = await pullSheet(sid, token);
        notify(
          missing.size > 0
            ? `已更新，但試算表缺少分頁：${[...missing].join('、')}`
            : '已更新到最新',
        );
      });
    } catch (err) {
      setSyncError(errorText(err));
    } finally {
      setIsSyncing(false);
    }
  };

  /** From the settings dialog, which shows the result itself. */
  const handleSyncPull = async () => {
    const { spreadsheetId, googleClientId } = loadSettings();
    const sid = spreadsheetId.trim();
    if (!sid) throw new Error('請先填入 Google 試算表 ID。');
    setIsSyncing(true);
    try {
      const token = googleClientId.trim() ? await ensureToken(googleClientId) : null;
      await runExclusive(async () => {
        await pullSheet(sid, token);
      });
    } finally {
      setIsSyncing(false);
    }
  };

  // Refresh when the app is opened or comes back to the front. Never opens the sign-in window:
  // browsers block it without a tap. Signed out, only a sheet shared by link can be read.
  const lastAutoSyncRef = useRef(0);
  const busyRef = useRef(false);
  busyRef.current = isSyncing;
  const autoSync = useCallback(async () => {
    const sid = loadSettings().spreadsheetId.trim();
    if (!sid || busyRef.current || !navigator.onLine) return;
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastAutoSyncRef.current < AUTO_SYNC_EVERY_MS) return;
    lastAutoSyncRef.current = Date.now();
    setIsSyncing(true);
    try {
      const token = getCachedGoogleToken();
      await runExclusive(async () => {
        if (token) await pushPending(sid, token);
        await pullSheet(sid, token);
      });
    } catch {
      setStale(true);
    } finally {
      setIsSyncing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (loadSettings().googleClientId.trim()) preloadGoogleLogin();
    const onConnection = () => {
      setOnline(navigator.onLine);
      autoSync();
    };
    autoSync();
    document.addEventListener('visibilitychange', autoSync);
    window.addEventListener('online', onConnection);
    window.addEventListener('offline', onConnection);
    return () => {
      document.removeEventListener('visibilitychange', autoSync);
      window.removeEventListener('online', onConnection);
      window.removeEventListener('offline', onConnection);
    };
  }, [autoSync]);

  const handleSyncPushPending = async () => {
    // Read from storage: the settings dialog saves just before calling this.
    const { spreadsheetId, googleClientId } = loadSettings();
    const sid = spreadsheetId.trim();
    if (!sid) throw new Error('請先填入 Google 試算表 ID。');
    const token = await ensureToken(googleClientId);
    await runExclusive(() => pushPending(sid, token));
  };

  const pushPending = async (sid: string, token: string) => {
    if (loadPendingSync().length === 0) return;
    const markUploaded = (items: PendingSyncItem[]) =>
      setPendingSync(removePendingSync(items.map((x) => x.id)));

    const sheet = await pullAllFromGoogleSheets(sid, token);
    const todo = settlePendingSync(sheet);
    setPendingSync(todo);
    setUploading(todo);
    try {
      // Show the sheet's water totals, which may include other devices, plus what is still queued.
      setWaterEntries(
        mergeWater(
          sheet.water,
          todo.filter((x) => x.type === 'water'),
        ),
      );

      // Drop each item from the queue as soon as it is written, so a retry never repeats it.
      for (const type of RECORD_TYPES) {
        const changes = todo.filter((x) => x.type === type);
        if (changes.length === 0) continue;
        await applyRecordChanges(sid, token, type, changes);
        markUploaded(changes);
      }
      const water = todo.filter((x) => x.type === 'water');
      if (water.length > 0) {
        const totals = new Map(sheet.water.map((w) => [w.date, w]));
        const rows = water.map(({ payload }) => {
          const item = payload as WaterEntry | WaterTap;
          const day = totals.get(item.date);
          const totalMl = addPendingWater(day?.totalMl ?? 0, [item]);
          totals.set(item.date, { id: item.date, date: item.date, totalMl, notes: day?.notes });
          return {
            date: item.date,
            totalMl,
            notes: day?.notes,
            tap: isWaterTap(item) ? item : undefined,
          };
        });
        await appendWaterRows(sid, token, rows);
        markUploaded(water);
      }
    } finally {
      setUploading([]);
    }
    handleSaveSettings({ ...loadSettings(), lastSyncedAt: new Date().toISOString() });
    setSyncError(null);
  };

  // Upload queued changes 1.5s after the last one, when already signed in with Google.
  useEffect(() => {
    if (pendingSync.length === 0) return;
    if (isSyncing || !online) return;
    if (!settings.spreadsheetId.trim()) return;
    if (!getCachedGoogleToken()) return;

    const timer = setTimeout(async () => {
      if (loadPendingSync().length === 0) return;
      try {
        await handleSyncPushPending();
      } catch (err) {
        setSyncError(errorText(err));
      }
    }, 1500);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSync, isSyncing, online, settings.spreadsheetId]);

  const handleDiscardPending = (id: string) => setPendingSync(removePendingSync([id]));

  /** Edit a record, or delete it when `after` is null. */
  const changeRecord = <T extends RecordEntry>(
    type: RecordType,
    setRecords: React.Dispatch<React.SetStateAction<T[]>>,
    before: T,
    after: T | null,
  ) => {
    const isBefore = (x: T) => entryKey(type, x) === entryKey(type, before);
    setRecords((prev) => {
      if (!after) return prev.filter((x) => !isBefore(x));
      const next = prev.map((x) => (isBefore(x) ? after : x));
      if (type === 'strength') return next;
      const order = type === 'body' ? 1 : -1;
      return next.sort((a, b) => order * a.date.localeCompare(b.date));
    });
    setPendingSync(enqueueRecordChange(type, before, after));
  };

  const restoreRecord = <T extends RecordEntry>(
    type: RecordType,
    setRecords: React.Dispatch<React.SetStateAction<T[]>>,
    entry: T,
  ) => {
    setRecords((prev) => {
      const rest = prev.filter((x) => entryKey(type, x) !== entryKey(type, entry));
      const order = type === 'body' ? 1 : -1;
      return [...rest, entry].sort((a, b) => order * a.date.localeCompare(b.date));
    });
    setPendingSync(enqueueRestore(type, entry));
  };

  /** The daily page's ways to save and delete a record, each with an undo. */
  const withUndo = <T extends RecordEntry>(
    type: RecordType,
    setRecords: React.Dispatch<React.SetStateAction<T[]>>,
    onAdd: (entry: T) => void,
    name: (entry: T) => string,
  ) => ({
    save: (entry: T, before?: T) => {
      if (before) changeRecord(type, setRecords, before, entry);
      else onAdd(entry);
      notify(`${before ? '已改成' : '記好了：'}${name(entry)}`, () =>
        changeRecord(type, setRecords, entry, before ?? null),
      );
    },
    remove: (entry: T) => {
      changeRecord(type, setRecords, entry, null);
      notify(`已刪除：${name(entry)}`, () => restoreRecord(type, setRecords, entry));
    },
  });

  const handleImportBackup = (text: string): string => {
    const backup = parseBackup(text);
    const missing = missingFromDevice(backup, {
      bodyMetrics,
      cardio: cardioEntries,
      strength: strengthSets,
      diet: dietEntries,
      water: waterEntries,
    });
    // Queue them too: records already in the sheet are recognised and skipped on upload.
    for (const type of RECORD_TYPES) enqueuePendingSyncMany(type, missing[type]);
    const queue = enqueuePendingSyncMany('water', missing.water);
    setPendingSync(queue);
    const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
    setBodyMetrics([...bodyMetrics, ...(missing.body as BodyMetricEntry[])].sort(byDate));
    setCardioEntries(
      [...cardioEntries, ...(missing.cardio as CardioEntry[])].sort((a, b) => byDate(b, a)),
    );
    setStrengthSets([...strengthSets, ...(missing.strength as StrengthSetEntry[])]);
    setDietEntries([...dietEntries, ...(missing.diet as DietEntry[])].sort((a, b) => byDate(b, a)));
    if (missing.water.length > 0) {
      setWaterEntries(mergeWater(waterEntries, queue.slice(-missing.water.length)));
    }

    const custom = loadCustomExercises();
    const known = new Set(custom.map((x) => x.id));
    saveCustomExercises([...custom, ...backup.customExercises.filter((x) => !known.has(x.id))]);
    setExercises(loadAllExercises());
    // On a fresh device, bring back goals and the sheet connection as well.
    const freshDevice = !loadSettings().spreadsheetId.trim();
    if (freshDevice) handleSaveSettings(settingsFromBackup(backup, loadSettings()));

    const added = Object.values(missing).reduce((sum, list) => sum + list.length, 0);
    return (
      (added > 0 ? `已匯入 ${added} 筆這台裝置沒有的紀錄。` : '備份裡的紀錄這台裝置都有了。') +
      (freshDevice ? '目標與試算表設定也已還原。' : '') +
      (backup.invalid > 0 ? `有 ${backup.invalid} 筆格式不完整，已略過。` : '')
    );
  };

  const handleAddBodyMetric = (entry: BodyMetricEntry) => {
    setBodyMetrics((prev) =>
      [...prev.filter((p) => bodyKey(p) !== bodyKey(entry)), entry].sort((a, b) => a.date.localeCompare(b.date)),
    );
    setPendingSync(enqueuePendingSync('body', entry));
  };

  const handleImportBodyMetrics = (entries: BodyMetricEntry[]) => {
    // Queue new rows for upload; otherwise the next pull would drop them.
    const known = new Map(bodyMetrics.map((x) => [bodyKey(x), x]));
    const fresh = entries.filter((e) => {
      const old = known.get(bodyKey(e));
      return !old || old.weightKg !== e.weightKg || old.bodyFatPct !== e.bodyFatPct;
    });
    if (fresh.length > 0) setPendingSync(enqueuePendingSyncMany('body', fresh));
    setBodyMetrics((prev) => {
      const map = new Map(prev.map((x) => [bodyKey(x), x]));
      for (const e of entries) {
        const old = map.get(bodyKey(e));
        map.set(bodyKey(e), old ? mergeBody(old, e) : e);
      }
      return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
    });
  };

  const handleAddCardio = (entry: CardioEntry) => {
    setCardioEntries((prev) => [entry, ...prev]);
    setPendingSync(enqueuePendingSync('cardio', entry));
  };

  const handleAddDiet = (entry: DietEntry) => {
    setDietEntries((prev) => [entry, ...prev]);
    setPendingSync(enqueuePendingSync('diet', entry));
  };

  const applyWaterTap = (tap: WaterTap) => {
    const pending = enqueuePendingSync('water', tap);
    setPendingSync(pending);
    setWaterEntries((prev) => mergeWater(prev, [pending[pending.length - 1]]));
  };

  /** Returns the entry to undo, or null when there was nothing to take away. */
  const handleAddWater = (date: string, time: string, ml: number): WaterTap | null => {
    const currentMl = waterEntries.find((w) => w.date === date)?.totalMl ?? 0;
    const deltaMl = Math.max(-currentMl, ml);
    if (deltaMl === 0) return null;
    const tap = { id: newWaterTapId(), date, time, deltaMl };
    applyWaterTap(tap);
    return tap;
  };

  const handleRemoveWater = (tap: WaterTap) => {
    const queued = loadPendingSync().find((x) => x.type === 'water' && x.payload.id === tap.id);
    if (!queued || isUploading(queued.id)) {
      // Already in the sheet, or about to be: cancel it with an opposite entry.
      applyWaterTap({ ...tap, id: newWaterTapId(), deltaMl: -tap.deltaMl, undoOf: tap.id });
      return;
    }
    setPendingSync(removePendingSync([queued.id]));
    setWaterEntries((prev) =>
      prev.map((w) =>
        w.date === tap.date
          ? {
              ...w,
              totalMl: Math.max(0, w.totalMl - tap.deltaMl),
              taps: w.taps?.filter((t) => t.id !== tap.id),
            }
          : w,
      ),
    );
  };

  // A drink that was taken away comes back as a new entry: the old id may be cancelled in the sheet.
  const readdWater = (tap: WaterTap) => {
    const again = { ...tap, id: newWaterTapId() };
    applyWaterTap(again);
    return again;
  };
  const waterName = (tap: WaterTap) => `喝水 ${tap.deltaMl.toLocaleString()} ml`;

  const handleAddStrengthSets = (newSets: StrengthSetEntry[]) => {
    setStrengthSets((prev) => [...prev, ...newSets]);
    let latestPending = pendingSync;
    for (const s of newSets) {
      latestPending = enqueuePendingSync('strength', s);
    }
    setPendingSync(latestPending);
  };

  const handleAddCustomExercise = (ex: ExerciseDefinition) => {
    const custom = [...loadCustomExercises(), ex];
    saveCustomExercises(custom);
    setExercises(loadAllExercises());
  };

  const handleResetDemo = () => {
    resetToDemoData();
    setBodyMetrics(loadBodyMetrics());
    setCardioEntries(loadCardioEntries());
    setStrengthSets(loadStrengthSets());
    setDietEntries(loadDietEntries());
    setWaterEntries(loadWaterEntries());
    setPendingSync([]);
    setResetCount((n) => n + 1);
  };

  const openWorkout = (date: string) => {
    setWorkoutDate(date === localDateString() ? null : date);
    openView('workout');
  };
  /** Brings back a workout that was just saved or thrown away. */
  const reopenWorkout = (draft: WorkoutDraft) => {
    saveWorkoutDraft(draft);
    setWorkoutKey((n) => n + 1);
    openWorkout(draft.date);
  };

  const latestWeightKg =
    bodyMetrics.length > 0
      ? [...bodyMetrics].sort((a, b) => b.date.localeCompare(a.date))[0].weightKg
      : 0;

  const records = {
    body: bodyMetrics,
    diet: dietEntries,
    water: waterEntries,
    cardio: cardioEntries,
    strength: strengthSets,
  };
  const bodyActions = withUndo('body', setBodyMetrics, handleAddBodyMetric, (b) => `體重 ${b.weightKg} 公斤`);
  const dietActions = withUndo('diet', setDietEntries, handleAddDiet, (d) => d.foodName);
  const cardioActions = withUndo(
    'cardio',
    setCardioEntries,
    handleAddCardio,
    (c) => `${c.activityType} ${c.durationMin} 分鐘`,
  );

  const canUpload = Boolean(settings.spreadsheetId.trim() && settings.googleClientId.trim());
  const sync: SyncStatus = {
    busy: isSyncing,
    online,
    needsLogin: pendingSync.length > 0 && canUpload && !getCachedGoogleToken(),
    needsSetup: pendingSync.length > 0 && !canUpload,
    pending: pendingSync.length,
    stale,
    error: syncError,
  };

  return (
    <>
      <div className="status-bar" />

      {view === 'workout' && (
        <StrengthPage
          key={`${resetCount} ${workoutKey}`}
          date={workoutDate ?? localDateString()}
          isToday={workoutDate === null}
          exercises={exercises}
          templates={templates}
          strengthSets={strengthSets}
          restedMuscles={restedMusclesText(strengthSets, cardioEntries, localDateString())}
          onBack={() => openView('day')}
          onSave={(sets, draft) => {
            handleAddStrengthSets(sets);
            openView('day');
            notify(`記好了：重訓 ${sets.length} 組`, () => {
              for (const s of sets) changeRecord('strength', setStrengthSets, s, null);
              reopenWorkout(draft);
            });
          }}
          onDiscard={(draft) => notify('這次重訓沒有存', () => reopenWorkout(draft))}
          onAddCustomExercise={handleAddCustomExercise}
        />
      )}

      {/* The daily page fills the screen and only its timeline scrolls; the others scroll as a page. */}
      {view !== 'workout' && (
      <div
        className={
          view === 'day'
            ? 'safe-pt fixed inset-0 mx-auto flex max-w-[560px] flex-col'
            : 'min-h-screen'
        }
      >
        <header
          className={
            view === 'day'
              ? 'shrink-0 px-4 pt-1'
              : 'safe-pt sticky top-0 z-30 border-b border-borderSubtle bg-canvas'
          }
        >
          <div className={view === 'data' ? 'mx-auto max-w-4xl px-4 pb-2.5 pt-1' : ''}>
              <div className="flex items-center gap-1.5">
                <Segments
                  label="頁面"
                  options={[
                    { key: 'day', label: '每日紀錄' },
                    { key: 'data', label: '進階數據' },
                  ]}
                  value={view}
                  onChange={openView}
                />
                <button
                  onClick={() => setSettingsOpen(true)}
                  aria-label="設定"
                  className="grid h-12 w-11 shrink-0 place-items-center rounded-[14px]"
                >
                  <SlidersHorizontal className="h-[22px] w-[22px]" />
                </button>
              </div>
              {view === 'data' && (
                <div className="mt-2">
                  <Segments
                    label="進階數據的分類"
                    options={DATA_TABS}
                    value={dataTab}
                    onChange={(tab) => {
                      setDataTab(tab);
                      window.scrollTo({ top: 0 });
                    }}
                  />
                </div>
              )}
            </div>
        </header>

        {view === 'day' && (
          <TodayPage
            key={resetCount}
            records={records}
            settings={settings}
            sync={sync}
            onSync={handleSyncNow}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenData={() => openView('data')}
            onOpenWorkout={openWorkout}
            onOpenWorkoutHistory={() => {
              setDataTab('move');
              openView('data');
            }}
            onAddWater={(date, time, ml) => {
              const tap = handleAddWater(date, time, ml);
              if (tap) notify(`記好了：${waterName(tap)}`, () => handleRemoveWater(tap));
            }}
            onEditWater={(old, time, ml) => {
              handleRemoveWater(old);
              const tap = readdWater({ ...old, time, deltaMl: ml });
              notify(`已改成${waterName(tap)}`, () => {
                handleRemoveWater(tap);
                readdWater(old);
              });
            }}
            onDeleteWater={(tap) => {
              handleRemoveWater(tap);
              notify(`已刪除：${waterName(tap)}`, () => readdWater(tap));
            }}
            onSaveBody={bodyActions.save}
            onDeleteBody={bodyActions.remove}
            onSaveDiet={dietActions.save}
            onDeleteDiet={dietActions.remove}
            onSaveCardio={cardioActions.save}
            onDeleteCardio={cardioActions.remove}
          />
        )}

        {view !== 'day' && (
          <main className="mx-auto max-w-4xl px-4 pb-10 pt-4">
            {dataTab === 'move' && (
              <WorkoutPage
                key={resetCount}
                strengthSets={strengthSets}
                onOpenWorkout={() => openWorkout(localDateString())}
                onChangeStrength={(before, after) =>
                  changeRecord('strength', setStrengthSets, before, after)
                }
                cardioEntries={cardioEntries}
                onAddCardio={handleAddCardio}
                onChangeCardio={(before, after) =>
                  changeRecord('cardio', setCardioEntries, before, after)
                }
              />
            )}

            {view === 'data' && dataTab === 'diet' && (
              <DietPage
                dietEntries={dietEntries}
                waterEntries={waterEntries}
                dailyCalorieGoal={settings.dailyCalorieGoal}
                dailyProteinGoalG={settings.dailyProteinGoalG}
                latestWeightKg={latestWeightKg}
                onAddDiet={handleAddDiet}
                onChangeDiet={(before, after) => changeRecord('diet', setDietEntries, before, after)}
                onAddWater={handleAddWater}
                onRemoveWater={handleRemoveWater}
                onRefresh={handleSyncNow}
                isSyncing={isSyncing}
              />
            )}

            {view === 'data' && dataTab === 'body' && (
              <ScaleAndScanPage
                bodyMetrics={bodyMetrics}
                heightCm={settings.heightCm}
                onAddBodyMetric={handleAddBodyMetric}
                onChangeBodyMetric={(before, after) =>
                  changeRecord('body', setBodyMetrics, before, after)
                }
                onImportBodyMetrics={handleImportBodyMetrics}
                onOpenSettings={() => setSettingsOpen(true)}
              />
            )}

            {view === 'data' && dataTab === 'analysis' && (
              <CrossAnalysisPage
                bodyMetrics={bodyMetrics}
                cardioEntries={cardioEntries}
                strengthSets={strengthSets}
                dietEntries={dietEntries}
                targetWeightKg={settings.targetWeightKg}
                targetBodyFatPct={settings.targetBodyFatPct}
                heightCm={settings.heightCm}
                weeklySetGoalMin={settings.weeklySetGoalMin}
                weeklySetGoalMax={settings.weeklySetGoalMax}
              />
            )}
          </main>
        )}
      </div>
      )}

      <Toast
        message={toast}
        onClose={() => setToast(null)}
        place={view === 'day' ? 'aboveDock' : view === 'workout' ? 'top' : 'bottom'}
      />
      <UpdateBanner />

      <SettingsModal
        onImportBackup={handleImportBackup}
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        pendingItems={pendingSync}
        onDiscardPending={handleDiscardPending}
        onSaveSettings={handleSaveSettings}
        onSyncPull={handleSyncPull}
        onSyncPushPending={handleSyncPushPending}
        onResetDemo={handleResetDemo}
      />
    </>
  );
}

const Segments = <T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { key: T; label: string }[];
  value: string;
  onChange: (key: T) => void;
  label: string;
}) => (
  <div role="group" aria-label={label} className="flex flex-1 gap-1 rounded-2xl bg-elevated p-1">
    {options.map((o) => (
      <button
        key={o.key}
        aria-pressed={o.key === value}
        onClick={() => onChange(o.key)}
        className={`min-h-[46px] flex-1 whitespace-nowrap rounded-xl text-lg font-bold ${
          o.key === value ? 'seg-on' : ''
        }`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

export default App;
