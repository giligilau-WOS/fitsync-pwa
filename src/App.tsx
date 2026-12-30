import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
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
  SheetAccess,
  getCachedGoogleToken,
  googleAccess,
  preloadGoogleLogin,
  pullAllFromPublicCsv,
  requestGoogleAccessToken,
} from './services/googleSheets';
import { relayAccess } from './services/sheetRelay';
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
import { errorText } from './utils/errorText';
import { applyTheme } from './utils/theme';
import { SyncStatus, TodayPage } from './pages/TodayPage';
import { StrengthPage } from './pages/StrengthPage';
import { DataPage } from './pages/DataPage';
import { DataTab } from './utils/insights';
import { SessionRef } from './utils/moves';
import { WorkoutDraft, shortName } from './utils/workout';
import { restedMusclesText } from './utils/today';
import { localDateString } from './utils/localDate';
import { SettingsModal } from './components/SettingsModal';

type View = 'day' | 'data' | 'workout';

const DATA_TABS: { key: DataTab; label: string }[] = [
  { key: 'main', label: '重點' },
  { key: 'body', label: '身體' },
  { key: 'food', label: '飲食' },
  { key: 'training', label: '訓練' },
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
const newWaterTapId = () => `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

export function App() {
  const [view, setView] = useState<View>('day');
  const [dataTab, setDataTab] = useState<DataTab>('main');
  /** Session the data pages start with, when opened from one. */
  const [exercise, setExercise] = useState<SessionRef | undefined>();
  /** Day the daily page starts on; null = today. */
  const [firstDay, setFirstDay] = useState<string | null>(null);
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
    setFirstDay(null);
    setExercise(undefined);
    setView(next);
    window.scrollTo({ top: 0 });
  };

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  /** Read and write access that needs nothing from the user right now, if there is any. */
  const readyAccess = (): SheetAccess | null => {
    // Read from storage: the settings dialog saves just before syncing.
    const { relayUrl, spreadsheetId } = loadSettings();
    if (relayUrl) return relayAccess(relayUrl);
    const token = getCachedGoogleToken();
    return token ? googleAccess(spreadsheetId.trim(), token) : null;
  };
  const accessOrSignIn = async (): Promise<SheetAccess> => {
    const ready = readyAccess();
    if (ready) return ready;
    const { googleClientId, spreadsheetId } = loadSettings();
    return googleAccess(spreadsheetId.trim(), await requestGoogleAccessToken(googleClientId));
  };

  // Uploads and refreshes run one at a time: overlapping uploads would write rows twice, and a
  // refresh during an upload could not tell what the sheet is about to contain.
  const lastSyncRef = useRef<Promise<unknown>>(Promise.resolve());
  const runExclusive = <T,>(job: () => Promise<T>): Promise<T> => {
    const run = lastSyncRef.current.catch(() => {}).then(job);
    lastSyncRef.current = run;
    return run;
  };

  /** Whether the sheet could be read by link, without signing in. Once it works it stays so. */
  const linkRef = useRef({ sid: '', works: false });
  const pullByLink = async (sid: string) => {
    try {
      const pulled = await pullAllFromPublicCsv(sid);
      linkRef.current = { sid, works: true };
      return pulled;
    } catch (err) {
      if (linkRef.current.sid !== sid) linkRef.current = { sid, works: false };
      throw err;
    }
  };

  /** Replace local records with the sheet's, keeping what is still waiting to be uploaded. */
  const pullSheet = async (sid: string, access: SheetAccess | null) => {
    const pulled: SheetData & { missingTabs?: string[] } = access
      ? await access.pull()
      : await pullByLink(sid);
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

  /**
   * Refresh asked for by the user. Reading by link needs no sign-in, so the Google window only
   * opens to upload, or when the sheet is not shared by link. With the user's own upload script
   * it never opens.
   */
  const refreshForUser = async (sid: string, upload: boolean) => {
    const { googleClientId } = loadSettings();
    const canSignIn = googleClientId.trim() !== '';
    const refresh = (access: SheetAccess | null) =>
      runExclusive(async () => {
        if (access) await pushPending(access);
        return pullSheet(sid, access);
      });
    const signInAndRefresh = async () => refresh(await accessOrSignIn());

    // Browsers only allow the window right after the tap, so do not try the link first when it
    // is already known to fail.
    const { sid: triedSid, works } = linkRef.current;
    if (canSignIn && (upload || (triedSid === sid && !works))) return signInAndRefresh();
    const access = readyAccess();
    try {
      return await refresh(access);
    } catch (err) {
      if (access || !canSignIn || !navigator.onLine || linkRef.current.works) throw err;
      return signInAndRefresh();
    }
  };

  /** `upload` signs in when needed, to send what is still waiting. */
  const handleSyncNow = async (upload: boolean) => {
    const sid = loadSettings().spreadsheetId.trim();
    if (!sid) {
      setSettingsOpen(true);
      return;
    }
    setIsSyncing(true);
    setSyncError(null);
    try {
      const missing = await refreshForUser(sid, upload);
      notify(
        missing.size > 0
          ? `已更新，但試算表缺少分頁：${[...missing].join('、')}`
          : '已更新到最新',
      );
    } catch (err) {
      setSyncError(errorText(err));
    } finally {
      setIsSyncing(false);
    }
  };

  /** From the settings dialog, which shows the result itself. */
  const handleSyncPull = async () => {
    const sid = loadSettings().spreadsheetId.trim();
    if (!sid) throw new Error('請先填入 Google 試算表 ID。');
    setIsSyncing(true);
    try {
      await refreshForUser(sid, false);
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
      const access = readyAccess();
      await runExclusive(async () => {
        if (access) await pushPending(access);
        await pullSheet(sid, access);
      });
    } catch {
      setStale(true);
    } finally {
      setIsSyncing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const { googleClientId, relayUrl } = loadSettings();
    if (googleClientId.trim() && !relayUrl) preloadGoogleLogin();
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
    if (!loadSettings().spreadsheetId.trim()) throw new Error('請先填入 Google 試算表 ID。');
    const access = await accessOrSignIn();
    await runExclusive(() => pushPending(access));
  };

  const pushPending = async (access: SheetAccess) => {
    if (loadPendingSync().length === 0) return;
    const markUploaded = (items: PendingSyncItem[]) =>
      setPendingSync(removePendingSync(items.map((x) => x.id)));

    const sheet = await access.pull();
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
        await access.applyChanges(type, changes);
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
        await access.appendWater(rows);
        markUploaded(water);
      }
    } finally {
      setUploading([]);
    }
    handleSaveSettings({ ...loadSettings(), lastSyncedAt: new Date().toISOString() });
    setSyncError(null);
  };

  // Upload queued changes 1.5s after the last one, when that needs no sign-in.
  useEffect(() => {
    if (pendingSync.length === 0) return;
    if (isSyncing || !online) return;
    if (!settings.spreadsheetId.trim()) return;
    if (!readyAccess()) return;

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

  /** Leaving the workout goes back to `shownDay`, the day it was opened from. */
  const openWorkout = (date: string, shownDay = date) => {
    const orToday = (d: string) => (d === localDateString() ? null : d);
    setWorkoutDate(orToday(date));
    openView('workout');
    setFirstDay(orToday(shownDay));
  };
  const leaveWorkout = () => {
    openView('day');
    setFirstDay(firstDay);
  };
  /** Brings back a workout that was just saved or thrown away. */
  const reopenWorkout = (draft: WorkoutDraft) => {
    saveWorkoutDraft(draft);
    setWorkoutKey((n) => n + 1);
    openWorkout(draft.date);
  };

  const records = useMemo(
    () => ({
      body: bodyMetrics,
      diet: dietEntries,
      water: waterEntries,
      cardio: cardioEntries,
      strength: strengthSets,
    }),
    [bodyMetrics, dietEntries, waterEntries, cardioEntries, strengthSets],
  );
  const bodyActions = withUndo('body', setBodyMetrics, handleAddBodyMetric, (b) => `體重 ${b.weightKg} 公斤`);
  const dietActions = withUndo('diet', setDietEntries, handleAddDiet, (d) => d.foodName);
  const cardioActions = withUndo(
    'cardio',
    setCardioEntries,
    handleAddCardio,
    (c) => `${c.activityType} ${c.durationMin} 分鐘`,
  );

  const setActions = withUndo(
    'strength',
    setStrengthSets,
    (s) => handleAddStrengthSets([s]),
    (s) => `${shortName(s.exerciseName)}第 ${s.setNumber} 組`,
  );

  const canUpload = Boolean(
    settings.spreadsheetId.trim() && (settings.relayUrl || settings.googleClientId.trim()),
  );
  const sync: SyncStatus = {
    busy: isSyncing,
    online,
    needsLogin: pendingSync.length > 0 && canUpload && !readyAccess(),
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
          onBack={leaveWorkout}
          onSave={(sets, draft) => {
            handleAddStrengthSets(sets);
            leaveWorkout();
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
          <div className={view === 'data' ? 'mx-auto max-w-[560px] px-4 pb-2.5 pt-1' : ''}>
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
                    onChange={setDataTab}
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
            firstDay={firstDay}
            onOpenData={() => {
              setDataTab('main');
              openView('data');
            }}
            onOpenExercise={(session) => {
              setDataTab('training');
              openView('data');
              setExercise(session);
            }}
            onOpenWorkout={openWorkout}
            onSaveSet={setActions.save}
            onDeleteSet={setActions.remove}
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
          <main className="mx-auto max-w-[560px] px-[18px] pb-10 pt-4">
            <DataPage
              tab={dataTab}
              onTab={setDataTab}
              exercise={exercise}
              records={records}
              settings={settings}
              onOpenDay={(date) => {
                openView('day');
                setFirstDay(date === localDateString() ? null : date);
              }}
              onOpenWorkout={() => openWorkout(localDateString())}
              onImportBody={handleImportBodyMetrics}
              onMessage={notify}
            />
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
