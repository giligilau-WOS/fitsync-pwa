import React, { useMemo } from 'react';
import {
  Activity,
  Dumbbell,
  Flame,
  RefreshCw,
  Scale,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  WaterEntry,
  StrengthSetEntry,
  calculateEffectiveSets,
  latestMeasured,
  waterGoalMl,
} from '../types/fitness';
import { useToday } from '../utils/localDate';

interface DashboardPageProps {
  bodyMetrics: BodyMetricEntry[];
  cardioEntries: CardioEntry[];
  strengthSets: StrengthSetEntry[];
  dietEntries: DietEntry[];
  waterEntries: WaterEntry[];
  dailyCalorieGoal: number;
  dailyProteinGoalG: number;
  targetWeightKg: number;
  lastSyncedAt?: string;
  isSyncing?: boolean;
  onRefresh: () => void;
  onNavigate: (tab: 'home' | 'workout' | 'diet' | 'scale' | 'analysis', subMode?: 'strength' | 'cardio' | 'scan') => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  bodyMetrics,
  cardioEntries,
  strengthSets,
  dietEntries,
  waterEntries,
  dailyCalorieGoal,
  dailyProteinGoalG,
  targetWeightKg,
  lastSyncedAt,
  isSyncing = false,
  onRefresh,
  onNavigate,
}) => {
  const sortedBody = useMemo(
    () => [...bodyMetrics].sort((a, b) => a.date.localeCompare(b.date)),
    [bodyMetrics],
  );
  const latest = sortedBody[sortedBody.length - 1];
  const prev7 = sortedBody.slice(-8, -1);
  const avg7Weight = prev7.length
    ? prev7.reduce((sum, x) => sum + x.weightKg, 0) / prev7.length
    : latest?.weightKg || 0;
  const weightDelta7 = latest ? Number((latest.weightKg - avg7Weight).toFixed(2)) : 0;

  const firstBody = sortedBody[0];
  const totalWeightLoss = latest && firstBody ? Number((latest.weightKg - firstBody.weightKg).toFixed(2)) : 0;
  // Weight-only entries carry no composition: compare / show the days that were measured.
  const changeOf = (key: 'fatMassKg' | 'skeletalMuscleKg') => {
    const start = sortedBody.find((b) => b[key] > 0);
    const end = latestMeasured(sortedBody, key);
    return start && end ? Number((end[key] - start[key]).toFixed(2)) : 0;
  };
  const totalFatLoss = changeOf('fatMassKg');
  const muscleChange = changeOf('skeletalMuscleKg');
  const fatEntry = latestMeasured(sortedBody, 'bodyFatPct');
  const compositionIsOlder = Boolean(latest && fatEntry && fatEntry.date !== latest.date);

  // Last 7 days including today
  const today = useToday();
  const refDateMs = new Date(today).getTime();
  const recentCardio = cardioEntries.filter((c) => {
    const d = (refDateMs - new Date(c.date).getTime()) / (1000 * 60 * 60 * 24);
    return d >= 0 && d <= 6;
  });
  const recentStrength = strengthSets.filter((s) => {
    const d = (refDateMs - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24);
    return d >= 0 && d <= 6;
  });
  const weeklyCardioKcal = recentCardio.reduce((sum, c) => sum + c.activeKcal, 0);
  const weeklyWorkoutSessions = new Set(recentStrength.map((s) => s.sessionId)).size + recentCardio.length;
  const weeklyEffectiveSets = useMemo(() => calculateEffectiveSets(recentStrength), [recentStrength]);
  const totalWeeklySets = Object.values(weeklyEffectiveSets).reduce((a, b) => a + b, 0);

  const todayMeals = dietEntries.filter((d) => d.date === today);
  const todayStats = [
    {
      label: '熱量',
      unit: 'kcal',
      value: todayMeals.reduce((sum, d) => sum + d.caloriesKcal, 0),
      goal: dailyCalorieGoal,
      isLimit: true, // going over is bad; for the others it is the point
      color: 'bg-fat',
    },
    {
      label: '蛋白質',
      unit: 'g',
      value: todayMeals.reduce((sum, d) => sum + d.proteinG, 0),
      goal: dailyProteinGoalG,
      isLimit: false,
      color: 'bg-strength',
    },
    {
      label: '飲水',
      unit: 'ml',
      value: waterEntries.find((w) => w.date === today)?.totalMl ?? 0,
      goal: waterGoalMl(latest?.weightKg ?? 0),
      isLimit: false,
      color: 'bg-cyan-400',
    },
  ];

  const remainToGoal = latest ? Number((latest.weightKg - targetWeightKg).toFixed(1)) : 0;

  const timeline = useMemo(() => {
    const items: { id: string; date: string; kind: 'cardio' | 'strength' | 'body'; title: string; subtitle: string; badge: string }[] = [];
    for (const c of cardioEntries.slice(0, 6)) {
      items.push({
        id: c.id,
        date: c.date,
        kind: 'cardio',
        title: `${c.activityType} · ${c.durationMin} 分鐘`,
        subtitle: `${c.activeKcal} kcal${c.avgHr ? ` · 均心 ${c.avgHr} bpm` : ''}${c.distanceKm ? ` · ${c.distanceKm} km` : ''}`,
        badge: c.source === 'gemini_ocr' ? 'AI 截圖' : '手動',
      });
    }
    const sessions = new Map<string, StrengthSetEntry[]>();
    for (const s of strengthSets) {
      if (!sessions.has(s.sessionId)) sessions.set(s.sessionId, []);
      sessions.get(s.sessionId)!.push(s);
    }
    for (const [sid, list] of sessions.entries()) {
      const muscles = [...new Set(list.map((x) => x.primaryMuscle))].join('、');
      const scene = list[0]?.scene || '健身房';
      const vol = list.reduce((sum, x) => sum + x.volumeKg, 0);
      items.push({
        id: sid,
        date: list[0]?.date || '',
        kind: 'strength',
        title: `${scene}重訓 · ${muscles}`,
        subtitle: `${list.length} 組${vol > 0 ? ` · 總量 ${vol.toLocaleString()} kg` : ''}`,
        badge: scene,
      });
    }
    return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  }, [cardioEntries, strengthSets]);

  return (
    <div className="space-y-5 pb-4">
      {/* Sync Bar */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-borderSubtle bg-surface px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-200">Google Sheet 資料同步</p>
          <p className="truncate text-[11px] text-slate-400">
            {lastSyncedAt
              ? `上次更新：${new Date(lastSyncedAt).toLocaleString('zh-TW')}`
              : '尚未拉取試算表，點擊右側按鈕立即更新'}
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={isSyncing}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-fat px-3.5 py-2 text-xs font-bold text-canvas shadow transition hover:opacity-90 active:scale-95 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          {isSyncing ? '同步中…' : '更新資料'}
        </button>
      </div>

      {/* Hero Summary Card */}
      <div className="rounded-2xl border border-borderSubtle bg-gradient-to-br from-surface via-surface to-elevated p-5 shadow-lg">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-wider text-slate-400">
              最新量測 ({latest ? `${latest.date} ${latest.time}` : '尚無資料'})
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-4xl font-extrabold tracking-tight text-white">
                {latest ? latest.weightKg.toFixed(2) : '--'}
              </span>
              <span className="text-sm font-medium text-slate-400">kg</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                  weightDelta7 <= 0
                    ? 'bg-fat/15 text-fat'
                    : 'bg-alert/15 text-alert'
                }`}
              >
                {weightDelta7 <= 0 ? <TrendingDown className="h-3.5 w-3.5" /> : <TrendingUp className="h-3.5 w-3.5" />}
                較 7 日均 {weightDelta7 > 0 ? '+' : ''}
                {weightDelta7} kg
              </span>
              <span className="rounded-full bg-elevated px-2.5 py-0.5 text-slate-300">
                距目標 {targetWeightKg} kg 剩 {remainToGoal > 0 ? remainToGoal : 0} kg
              </span>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-xs text-slate-400">區間減脂成效</p>
            <p className={`mt-1 whitespace-nowrap text-base font-bold sm:text-lg ${totalFatLoss <= 0 ? 'text-fat' : 'text-alert'}`}>
              脂肪 {totalFatLoss > 0 ? '+' : ''}
              {totalFatLoss} kg
            </p>
            <p className={`whitespace-nowrap text-xs font-medium ${muscleChange >= 0 ? 'text-strength' : 'text-alert'}`}>
              骨骼肌 {muscleChange >= 0 ? '+' : ''}
              {muscleChange} kg
            </p>
            <p className="mt-1 whitespace-nowrap text-[11px] text-slate-500">
              體重累計 {totalWeightLoss > 0 ? '+' : ''}
              {totalWeightLoss} kg
            </p>
          </div>
        </div>

        {/* Body Recomp quick bar */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-canvas/60 p-3">
            <p className="text-[11px] text-slate-400">體脂率 / 脂肪重</p>
            <p className="mt-1 text-base font-bold text-fat">
              {fatEntry?.bodyFatPct ?? '--'}%
              <span className="ml-1 text-xs font-normal text-slate-400">({fatEntry?.fatMassKg || '--'}kg)</span>
            </p>
          </div>
          <div className="rounded-xl bg-canvas/60 p-3">
            <p className="text-[11px] text-slate-400">骨骼肌重量</p>
            <p className="mt-1 text-base font-bold text-strength">
              {latestMeasured(sortedBody, 'skeletalMuscleKg')?.skeletalMuscleKg ?? '--'} <span className="text-xs font-normal text-slate-400">kg</span>
            </p>
          </div>
          <div className="rounded-xl bg-canvas/60 p-3">
            <p className="text-[11px] text-slate-400">基礎代謝 (BMR)</p>
            <p className="mt-1 text-base font-bold text-slate-100">
              {Math.round(latestMeasured(sortedBody, 'bmrKcal')?.bmrKcal ?? 0) || '--'} <span className="text-xs font-normal text-slate-400">kcal</span>
            </p>
          </div>
          <div className="rounded-xl bg-canvas/60 p-3">
            <p className="text-[11px] text-slate-400">內臟脂肪 / 身體年齡</p>
            <p className="mt-1 text-base font-bold text-alert">
              {latestMeasured(sortedBody, 'visceralFat')?.visceralFat ?? '--'}
              <span className="ml-1.5 text-xs font-normal text-slate-400">/ {latestMeasured(sortedBody, 'bodyAge')?.bodyAge ?? '--'} 歲</span>
            </p>
          </div>
        </div>
        {compositionIsOlder && (
          <p className="mt-2 text-[11px] text-slate-500">
            最新一筆沒有體脂，體脂為 {fatEntry?.date} 的量測值
          </p>
        )}
      </div>

      {/* Today's intake */}
      <button
        onClick={() => onNavigate('diet')}
        className="w-full rounded-2xl border border-borderSubtle bg-surface p-4 text-left"
      >
        <span className="flex items-center justify-between text-sm font-bold text-white">
          今天的飲食與飲水
          <span className="text-xs font-medium text-strength">查看 →</span>
        </span>
        <span className="mt-3 grid grid-cols-3 gap-4">
          {todayStats.map((s) => {
            const over = s.isLimit && s.goal > 0 && s.value > s.goal;
            const pct = s.goal > 0 ? Math.min(100, (s.value / s.goal) * 100) : 0;
            return (
              <span key={s.label} className="block min-w-0">
                <span className="block text-xs text-slate-400">{s.label}</span>
                <span
                  className={`mt-0.5 block text-lg font-bold ${over ? 'text-alert' : 'text-white'}`}
                >
                  {Math.round(s.value).toLocaleString()}
                </span>
                <span className="block text-[11px] text-slate-400">
                  / {s.goal.toLocaleString()} {s.unit}
                </span>
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-canvas">
                  <span
                    className={`block h-full rounded-full ${over ? 'bg-alert' : s.color}`}
                    style={{ width: `${pct}%` }}
                  />
                </span>
              </span>
            );
          })}
        </span>
      </button>

      {/* Quick Actions */}
      <div className="grid grid-cols-3 gap-3">
        <button
          onClick={() => onNavigate('workout', 'cardio')}
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-cardio/30 bg-cardio/10 p-4 text-center transition hover:bg-cardio/20 active:scale-95"
        >
          <div className="rounded-xl bg-cardio/20 p-2.5 text-cardio">
            <Flame className="h-5 w-5" />
          </div>
          <span className="text-xs font-bold text-slate-100">記錄有氧</span>
          <span className="text-[10px] text-slate-400">慢跑 / 羽球 / 單車</span>
        </button>

        <button
          onClick={() => onNavigate('workout', 'strength')}
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-strength/30 bg-strength/10 p-4 text-center transition hover:bg-strength/20 active:scale-95"
        >
          <div className="rounded-xl bg-strength/20 p-2.5 text-strength">
            <Dumbbell className="h-5 w-5" />
          </div>
          <span className="text-xs font-bold text-slate-100">開始重訓</span>
          <span className="text-[10px] text-slate-400">居家 / 健身房</span>
        </button>

        <button
          onClick={() => onNavigate('scale')}
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-fat/30 bg-fat/10 p-4 text-center transition hover:bg-fat/20 active:scale-95"
        >
          <div className="rounded-xl bg-fat/20 p-2.5 text-fat">
            <Scale className="h-5 w-5" />
          </div>
          <span className="text-xs font-bold text-slate-100">記錄體重</span>
          <span className="text-[10px] text-slate-400">19 項體組成</span>
        </button>
      </div>

      {/* Weekly Activity Snapshot */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-borderSubtle bg-surface p-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Activity className="h-3.5 w-3.5 text-cardio" />
            近 7 日運動
          </div>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {weeklyWorkoutSessions} <span className="text-xs font-normal text-slate-400">次</span>
          </p>
        </div>
        <div className="rounded-2xl border border-borderSubtle bg-surface p-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Flame className="h-3.5 w-3.5 text-cardio" />
            有氧動態消耗
          </div>
          <p className="mt-1.5 text-2xl font-bold text-cardio">
            {weeklyCardioKcal.toLocaleString()} <span className="text-xs font-normal text-slate-400">kcal</span>
          </p>
        </div>
        <div className="rounded-2xl border border-borderSubtle bg-surface p-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Zap className="h-3.5 w-3.5 text-strength" />
            重訓有效總組
          </div>
          <p className="mt-1.5 text-2xl font-bold text-strength">
            {totalWeeklySets.toFixed(1)} <span className="text-xs font-normal text-slate-400">組</span>
          </p>
        </div>
      </div>

      {/* Recent Activity Timeline */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">近期運動動態</h2>
          <button
            onClick={() => onNavigate('analysis')}
            className="text-xs font-medium text-strength hover:underline"
          >
            查看交叉分析 →
          </button>
        </div>
        <div className="space-y-2.5">
          {timeline.length === 0 ? (
            <div className="rounded-xl border border-dashed border-borderSubtle bg-canvas/40 px-4 py-8 text-center">
              <p className="text-sm font-semibold text-slate-300">目前還沒有運動紀錄</p>
              <p className="mt-1 text-xs text-slate-500">
                點擊上方「記錄有氧」或「開始重訓」，或至右上角「設定」拉取 Google Sheet 資料
              </p>
            </div>
          ) : (
            timeline.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-xl bg-elevated/70 px-3.5 py-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`rounded-lg p-2 ${
                      item.kind === 'cardio'
                        ? 'bg-cardio/15 text-cardio'
                        : 'bg-strength/15 text-strength'
                    }`}
                  >
                    {item.kind === 'cardio' ? (
                      <Flame className="h-4 w-4" />
                    ) : (
                      <Dumbbell className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-100">{item.title}</p>
                    <p className="text-xs text-slate-400">{item.subtitle}</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="rounded-md bg-canvas px-2 py-0.5 text-[10px] font-medium text-slate-300">
                    {item.badge}
                  </span>
                  <p className="mt-1 text-[11px] text-slate-500">{item.date}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
