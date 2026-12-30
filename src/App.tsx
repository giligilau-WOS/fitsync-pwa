import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Cloud,
  Dumbbell,
  Home,
  RefreshCw,
  Scale,
  Settings,
  Utensils,
} from 'lucide-react';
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
  saveWaterEntries,
} from './services/localStore';
import {
  applyRecordChanges,
  appendWaterRows,
  getCachedGoogleToken,
  pullAllFromGoogleSheets,
  pullAllFromPublicCsv,
  requestGoogleAccessToken,
} from './services/googleSheets';
import {
  addPendingWater,
  bodyKey,
  isAlreadyInSheet,
  isWaterTap,
  mergePendingIntoPulled,
  mergeBody,
  mergeWater,
  entryKey,
  SheetData,
} from './services/pendingMerge';
import { missingFromDevice, parseBackup, settingsFromBackup } from './services/backup';
import { UpdateBanner } from './components/UpdateBanner';
import { DashboardPage } from './pages/DashboardPage';
import { WorkoutPage } from './pages/WorkoutPage';
import { ScaleAndScanPage } from './pages/ScaleAndScanPage';
import { DietPage } from './pages/DietPage';
import { CrossAnalysisPage } from './pages/CrossAnalysisPage';
import { SettingsModal } from './components/SettingsModal';

type TabKey = 'home' | 'workout' | 'diet' | 'scale' | 'analysis';

const NAV_ITEMS: { key: TabKey; label: string; icon: React.FC<{ className?: string }> }[] = [
  { key: 'home', label: '今日總覽', icon: Home },
  { key: 'workout', label: '記錄運動', icon: Dumbbell },
  { key: 'diet', label: '飲食紀錄', icon: Utensils },
  { key: 'scale', label: '體重數據', icon: Scale },
  { key: 'analysis', label: '交叉分析', icon: BarChart3 },
];

const TAB_OF: Record<PendingSyncItem['type'], string> = {
  body: 'Sheet1',
  cardio: 'Cardio_Log',
  strength: 'Strength_Log',
  diet: 'Diet_Log',
  water: 'Water_Log',
};
const RECORD_TYPES: RecordType[] = ['body', 'cardio', 'strength', 'diet'];

const newWaterTapId = () => `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [workoutSubMode, setWorkoutSubMode] = useState<'strength' | 'cardio'>('strength');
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
  const [resetCount, setResetCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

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

  const handleNavigate = (tab: TabKey, subMode?: 'strength' | 'cardio' | 'scan') => {
    setActiveTab(tab);
    if (subMode === 'strength' || subMode === 'cardio') {
      setWorkoutSubMode(subMode);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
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

  const handleSyncPull = async () => {
    const currentSettings = loadSettings();
    const sid = currentSettings.spreadsheetId.trim();
    if (!sid) {
      setSyncNotice({ kind: 'err', text: '請先點「設定」填入 Google 試算表 ID。' });
      setSettingsOpen(true);
      return;
    }
    setIsSyncing(true);
    setSyncNotice(null);
    try {
      const pendingBefore = loadPendingSync();
      let pulled: SheetData & { missingTabs?: string[] };
      if (currentSettings.googleClientId.trim()) {
        const token = await ensureToken(currentSettings.googleClientId);
        pulled = await pullAllFromGoogleSheets(sid, token);
      } else {
        pulled = await pullAllFromPublicCsv(sid);
      }
      // Already in the sheet (typed there directly, or an upload whose reply was lost).
      // A missing tab says nothing about its records, so leave those alone.
      const missing = new Set(pulled.missingTabs ?? []);
      const alreadyThere = loadPendingSync().filter(
        (x) => !missing.has(TAB_OF[x.type]) && isAlreadyInSheet(x, pulled),
      );
      setPendingSync(removePendingSync(alreadyThere.map((x) => x.id)));
      // Include items uploaded or added while the pull was in flight; later entries win.
      const pending = [...pendingBefore, ...loadPendingSync()];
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
      const waiting = loadPendingSync().length;
      setSyncNotice({
        kind: 'ok',
        text:
          `已更新：體重 ${pulled.bodyMetrics.length}、有氧 ${pulled.cardio.length}、重訓 ${pulled.strength.length} 組、飲食 ${pulled.diet.length} 餐、飲水 ${pulled.water.length} 天` +
          (waiting > 0 ? `。另有 ${waiting} 筆尚未上傳，已保留在本機` : '') +
          (missing.size > 0 ? `。試算表缺少分頁：${[...missing].join('、')}` : ''),
      });
      setTimeout(() => setSyncNotice(null), 4500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '同步失敗，請檢查試算表設定';
      setSyncNotice({ kind: 'err', text: msg });
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const lastPushRef = useRef<Promise<void>>(Promise.resolve());

  const handleSyncPushPending = async () => {
    // Read from storage: the settings dialog saves just before calling this.
    const { spreadsheetId, googleClientId } = loadSettings();
    const sid = spreadsheetId.trim();
    if (!sid) throw new Error('請先填入 Google 試算表 ID。');
    const token = await ensureToken(googleClientId);
    // One upload at a time: automatic and manual uploads overlapping would write rows twice.
    const push = lastPushRef.current.catch(() => {}).then(() => pushPending(sid, token));
    lastPushRef.current = push;
    return push;
  };

  const pushPending = async (sid: string, token: string) => {
    if (loadPendingSync().length === 0) return;
    const markUploaded = (items: PendingSyncItem[]) =>
      setPendingSync(removePendingSync(items.map((x) => x.id)));

    const sheet = await pullAllFromGoogleSheets(sid, token);
    const items = loadPendingSync();
    markUploaded(items.filter((x) => isAlreadyInSheet(x, sheet)));
    const todo = items.filter((x) => !isAlreadyInSheet(x, sheet));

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
    handleSaveSettings({ ...loadSettings(), lastSyncedAt: new Date().toISOString() });
  };

  // Automatically push queued changes 1.5s after editing/tapping when already signed in with Google OAuth.
  useEffect(() => {
    if (pendingSync.length === 0) return;
    if (isSyncing) return;
    if (!settings.spreadsheetId.trim()) return;
    if (!getCachedGoogleToken()) return;

    const timer = setTimeout(async () => {
      if (loadPendingSync().length === 0) return;
      const count = loadPendingSync().length;
      try {
        await handleSyncPushPending();
        setSyncNotice({ kind: 'ok', text: `已自動同步 ${count} 筆紀錄至 Google Sheet` });
        setTimeout(() => setSyncNotice(null), 3500);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '自動同步失敗，資料已暫存於本機';
        setSyncNotice({ kind: 'err', text: msg });
      }
    }, 1500);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSync, isSyncing, settings.spreadsheetId]);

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

  const handleAddWater = (date: string, time: string, ml: number) => {
    const currentMl = waterEntries.find((w) => w.date === date)?.totalMl ?? 0;
    const deltaMl = Math.max(-currentMl, ml);
    if (deltaMl === 0) return;
    applyWaterTap({ id: newWaterTapId(), date, time, deltaMl });
  };

  const handleRemoveWater = (tap: WaterTap) => {
    const queued = loadPendingSync().find((x) => x.type === 'water' && x.payload.id === tap.id);
    if (!queued) {
      // Already uploaded: cancel it with an opposite entry.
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

  const latestWeightKg =
    bodyMetrics.length > 0
      ? [...bodyMetrics].sort((a, b) => b.date.localeCompare(a.date))[0].weightKg
      : 0;

  const currentTitle = NAV_ITEMS.find((n) => n.key === activeTab)?.label || 'FitSync';

  return (
    <div className="min-h-screen bg-canvas text-slate-100 md:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-r md:border-borderSubtle md:bg-surface md:p-5">
        <div className="flex items-center gap-2.5 pb-6">
          <img src="./icon-192.png" alt="FitSync" className="h-9 w-9 rounded-xl" />
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-white">FitSync</h1>
            <p className="text-[11px] text-slate-400">減重 × 飲食 × 肌力追蹤</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => handleNavigate(item.key)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  active
                    ? 'bg-strength/15 text-strength'
                    : 'text-slate-400 hover:bg-elevated hover:text-white'
                }`}
              >
                <Icon className="h-5 w-5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          onClick={() => setSettingsOpen(true)}
          className="mt-4 flex w-full items-center justify-between rounded-xl border border-borderSubtle bg-canvas/60 px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:border-strength/50"
        >
          <span className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-fat" />
            {pendingSync.length > 0 ? `待同步 (${pendingSync.length})` : '雲端與目標設定'}
          </span>
          <Settings className="h-4 w-4 text-slate-400" />
        </button>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 pb-24 md:pb-8">
        {/* Sticky Mobile Header */}
        <header className="safe-pt sticky top-0 z-30 flex items-center justify-between border-b border-borderSubtle bg-canvas/90 px-4 py-3 backdrop-blur-md md:px-8">
          <div className="flex items-center gap-2.5">
            <img src="./icon-192.png" alt="FitSync" className="h-7 w-7 rounded-lg md:hidden" />
            <h1 className="text-base font-extrabold text-white md:text-lg">{currentTitle}</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                handleSyncPull().catch(() => {});
              }}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-fat/40 bg-fat/15 px-3 py-1.5 text-xs font-bold text-fat transition hover:bg-fat/25 active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? '更新中' : '更新資料'}
            </button>

            <button
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-borderSubtle bg-surface px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-strength/50"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  settings.spreadsheetId ? 'bg-fat' : 'bg-amber-400'
                }`}
              />
              {pendingSync.length > 0 ? `待同步 ${pendingSync.length}` : '設定'}
              <Settings className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-4xl px-4 pt-4 md:px-8 md:pt-6">
          {syncNotice && (
            <div
              className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                syncNotice.kind === 'ok'
                  ? 'border-fat/30 bg-fat/15 text-fat'
                  : 'border-alert/30 bg-alert/15 text-alert'
              }`}
            >
              {syncNotice.text}
            </div>
          )}

          {activeTab === 'home' && (
            <DashboardPage
              bodyMetrics={bodyMetrics}
              cardioEntries={cardioEntries}
              strengthSets={strengthSets}
              dietEntries={dietEntries}
              waterEntries={waterEntries}
              dailyCalorieGoal={settings.dailyCalorieGoal}
              dailyProteinGoalG={settings.dailyProteinGoalG}
              targetWeightKg={settings.targetWeightKg}
              lastSyncedAt={settings.lastSyncedAt}
              isSyncing={isSyncing}
              onRefresh={() => {
                handleSyncPull().catch(() => {});
              }}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'workout' && (
            <WorkoutPage
              key={resetCount}
              exercises={exercises}
              templates={templates}
              strengthSets={strengthSets}
              initialSubMode={workoutSubMode}
              onAddStrengthSets={handleAddStrengthSets}
              cardioEntries={cardioEntries}
              onAddCardio={handleAddCardio}
              onChangeCardio={(before, after) =>
                changeRecord('cardio', setCardioEntries, before, after)
              }
              onChangeStrength={(before, after) =>
                changeRecord('strength', setStrengthSets, before, after)
              }
              onAddCustomExercise={handleAddCustomExercise}
              onJumpToScan={() => handleNavigate('scale', 'scan')}
            />
          )}

          {activeTab === 'diet' && (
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
              onRefresh={() => {
                handleSyncPull().catch(() => {});
              }}
              isSyncing={isSyncing}
            />
          )}

          {activeTab === 'scale' && (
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

          {activeTab === 'analysis' && (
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
      </div>

      {/* Mobile Bottom 5-Tab Navigation */}
      <nav className="safe-pb fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-borderSubtle bg-surface/95 px-1 pt-2 backdrop-blur-md md:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => handleNavigate(item.key)}
              className={`flex flex-col items-center gap-1 rounded-xl py-1.5 transition ${
                active ? 'text-strength' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[10px] font-semibold">{item.label}</span>
            </button>
          );
        })}
      </nav>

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
    </div>
  );
}

export default App;
