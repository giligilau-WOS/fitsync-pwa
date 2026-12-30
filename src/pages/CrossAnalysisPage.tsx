import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  Clock,
  Droplets,
  Flame,
  Gauge,
  HeartPulse,
  Scale,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ALL_MUSCLES,
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  StrengthSetEntry,
  calculateEffectiveSets,
  calculateNextDayDeltas,
} from '../types/fitness';
import {
  computeAerobicEfficiencySeries,
  computeDerivedBodySeries,
  computeNutritionCrossAnalysis,
  computeRecompSummary,
  computeRelativeStrengthSeries,
} from '../utils/advancedMetrics';
import {
  buildPlainWeeklySummary,
  computeEatingWindowAnalysis,
  computeFuelingVsPerformance,
  computeTrainingFatigueAndRecovery,
  computeTrueTdeeInsight,
  computeWaterWeightReasons,
} from '../utils/crossDomainInsights';
import { useToday } from '../utils/localDate';

type SubTabKey = 'overview' | 'metabolism' | 'training';

interface CrossAnalysisPageProps {
  bodyMetrics: BodyMetricEntry[];
  cardioEntries: CardioEntry[];
  strengthSets: StrengthSetEntry[];
  dietEntries: DietEntry[];
  targetWeightKg: number;
  targetBodyFatPct: number;
  heightCm?: number;
  weeklySetGoalMin: number;
  weeklySetGoalMax: number;
}

const MaturityBar: React.FC<{ pct: number; label: string; hint: string }> = ({ pct, label, hint }) => (
  <div className="rounded-xl border border-dashed border-borderSubtle bg-canvas/50 p-3.5 space-y-2">
    <div className="flex items-center justify-between text-sm">
      <span className="font-semibold text-slate-200">{label}</span>
      <span className="font-bold text-strength">{pct}%</span>
    </div>
    <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
      <div
        className="h-full rounded-full bg-strength transition-all"
        style={{ width: `${Math.max(4, pct)}%` }}
      />
    </div>
    <p className="text-[13px] text-slate-400">{hint}</p>
  </div>
);

export const CrossAnalysisPage: React.FC<CrossAnalysisPageProps> = ({
  bodyMetrics,
  cardioEntries,
  strengthSets,
  dietEntries,
  targetWeightKg,
  targetBodyFatPct,
  heightCm,
  weeklySetGoalMin,
  weeklySetGoalMax,
}) => {
  const today = useToday();
  const [subTab, setSubTab] = useState<SubTabKey>('overview');
  const [rightMetric, setRightMetric] = useState<'cardioKcal' | 'strengthVol'>('cardioKcal');
  const [strengthMode, setStrengthMode] = useState<'absolute' | 'relative'>('absolute');

  // Overview calculations
  const summary = useMemo(
    () => computeRecompSummary(bodyMetrics, targetWeightKg, targetBodyFatPct, heightCm),
    [bodyMetrics, targetWeightKg, targetBodyFatPct, heightCm],
  );
  const derivedBody = useMemo(
    () => computeDerivedBodySeries(bodyMetrics, summary.heightM),
    [bodyMetrics, summary.heightM],
  );
  const plainSummary = useMemo(
    () =>
      buildPlainWeeklySummary(
        bodyMetrics,
        cardioEntries,
        strengthSets,
        dietEntries,
        targetWeightKg,
        targetBodyFatPct,
        heightCm,
        today,
      ),
    [
      bodyMetrics,
      cardioEntries,
      strengthSets,
      dietEntries,
      targetWeightKg,
      targetBodyFatPct,
      heightCm,
      today,
    ],
  );
  const waterReasons = useMemo(
    () => computeWaterWeightReasons(bodyMetrics, dietEntries, cardioEntries, strengthSets),
    [bodyMetrics, dietEntries, cardioEntries, strengthSets],
  );

  // Metabolism & Diet calculations
  const tdee = useMemo(
    () => computeTrueTdeeInsight(bodyMetrics, dietEntries, cardioEntries),
    [bodyMetrics, dietEntries, cardioEntries],
  );
  const nutritionSeries = useMemo(
    () => computeNutritionCrossAnalysis(dietEntries, bodyMetrics, cardioEntries),
    [dietEntries, bodyMetrics, cardioEntries],
  );
  const eatingWindow = useMemo(
    () => computeEatingWindowAnalysis(dietEntries, bodyMetrics, today),
    [dietEntries, bodyMetrics, today],
  );
  const fueling = useMemo(
    () => computeFuelingVsPerformance(dietEntries, cardioEntries, strengthSets, bodyMetrics),
    [dietEntries, cardioEntries, strengthSets, bodyMetrics],
  );

  // Training & Recovery calculations
  const fatigue = useMemo(
    () => computeTrainingFatigueAndRecovery(strengthSets, cardioEntries, today),
    [strengthSets, cardioEntries, today],
  );
  const aerobicSeries = useMemo(
    () => computeAerobicEfficiencySeries(cardioEntries, bodyMetrics),
    [cardioEntries, bodyMetrics],
  );
  const nextDayDeltas = useMemo(
    () => calculateNextDayDeltas(bodyMetrics, cardioEntries, strengthSets),
    [bodyMetrics, cardioEntries, strengthSets],
  );

  const weightedExercises = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of strengthSets) {
      if (s.estimated1Rm > 0) map.set(s.exerciseId, s.exerciseName);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [strengthSets]);

  const [selectedExId, setSelectedExId] = useState<string>(
    weightedExercises[0]?.id || 'mac_chest_press',
  );
  const activeExId = weightedExercises.some((e) => e.id === selectedExId)
    ? selectedExId
    : weightedExercises[0]?.id || '';

  const strengthVsMuscleSeries = useMemo(
    () => (activeExId ? computeRelativeStrengthSeries(strengthSets, bodyMetrics, activeExId) : []),
    [bodyMetrics, strengthSets, activeExId],
  );

  const mergedSeries = useMemo(() => {
    const cardioByDate = new Map<string, number>();
    for (const c of cardioEntries) {
      cardioByDate.set(c.date, (cardioByDate.get(c.date) || 0) + c.activeKcal);
    }
    const volByDate = new Map<string, number>();
    for (const s of strengthSets) {
      volByDate.set(s.date, (volByDate.get(s.date) || 0) + s.volumeKg);
    }
    return derivedBody.map((b) => ({
      ...b,
      fatMassKg: b.fatMassKg > 0 ? b.fatMassKg : null,
      cardioKcal: cardioByDate.get(b.fullDate) || 0,
      strengthVol: volByDate.get(b.fullDate) || 0,
    }));
  }, [derivedBody, cardioEntries, strengthSets]);

  const weeklyMuscleData = useMemo(() => {
    const todayMs = new Date(today).getTime();
    const last7Sets = strengthSets.filter((s) => {
      const diff = (todayMs - new Date(s.date).getTime()) / 86400000;
      return diff >= 0 && diff <= 6;
    });
    const eff = calculateEffectiveSets(last7Sets);
    return ALL_MUSCLES.map((m) => ({ muscle: m, sets: eff[m] }));
  }, [strengthSets, today]);

  return (
    <div className="space-y-4 pb-6">
      {/* 3 Sub-Tabs Segmented Control */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-borderSubtle bg-surface p-1.5">
        {(
          [
            { key: 'overview', label: '洞察總覽' },
            { key: 'metabolism', label: '代謝與飲食' },
            { key: 'training', label: '運動與恢復' },
          ] as { key: SubTabKey; label: string }[]
        ).map((item) => (
          <button
            key={item.key}
            onClick={() => setSubTab(item.key)}
            className={`rounded-xl py-2 text-sm font-bold transition sm:text-base ${
              subTab === item.key
                ? 'bg-strength text-canvas shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ========================= SUB-TAB 1: OVERVIEW ========================= */}
      {subTab === 'overview' && (
        <div className="space-y-4">
          {/* Plain-Language Insights Banner */}
          <div className="rounded-2xl border border-strength/30 bg-gradient-to-br from-surface to-elevated p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-sm font-bold text-strength">
              <Sparkles className="h-4 w-4" />
              重點白話洞察
            </div>
            <ul className="space-y-1.5 text-sm leading-relaxed text-slate-200">
              {plainSummary.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-fat" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Core Body Recomp KPIs */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">進階體態重組指標</h2>
                <p className="text-[13px] text-slate-400">
                  由 OKOK 19 欄位自動推導
                  {summary.heightM > 0 && (
                    <> · 身高基準 {Math.round(summary.heightM * 100)} cm（{summary.heightSource === 'manual' ? '手動' : 'BMI 反推'}）</>
                  )}
                </p>
              </div>
              {summary.isLatestHydrationOutlier && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[13px] font-bold text-amber-300">
                  <AlertTriangle className="h-3 w-3" />
                  水合率偏離穩態，BIA 誤差可能偏高
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl bg-elevated/70 p-3">
                <p className="flex items-center gap-1 text-[13px] text-slate-400">
                  <Scale className="h-3 w-3 text-strength" />
                  肌脂比 (MFR)
                </p>
                <p className="mt-1 text-xl font-extrabold text-strength">
                  {summary.hasData && summary.latestMfr > 0 ? summary.latestMfr.toFixed(2) : '--'}
                </p>
                <p className="text-[13px] text-slate-500">骨骼肌 ÷ 脂肪重</p>
              </div>

              <div className="rounded-xl bg-elevated/70 p-3">
                <p className="flex items-center gap-1 text-[13px] text-slate-400">
                  <Gauge className="h-3 w-3 text-fat" />
                  FFMI 去脂指數
                </p>
                <p className="mt-1 text-xl font-extrabold text-white">
                  {summary.hasData && summary.latestFfmi > 0 ? summary.latestFfmi.toFixed(1) : '--'}
                </p>
                <p className="text-[13px] text-slate-500">目標守住不下降</p>
              </div>

              <div className="rounded-xl bg-elevated/70 p-3">
                <p className="flex items-center gap-1 text-[13px] text-slate-400">
                  <Flame className="h-3 w-3 text-cardio" />
                  FMI 脂肪指數
                </p>
                <p className="mt-1 text-xl font-extrabold text-cardio">
                  {summary.hasData && summary.latestFmi > 0 ? summary.latestFmi.toFixed(1) : '--'}
                </p>
                <p className="text-[13px] text-slate-500">純脂肪重 ÷ 身高²</p>
              </div>

              <div className="rounded-xl bg-elevated/70 p-3">
                <p className="flex items-center gap-1 text-[13px] text-slate-400">
                  <HeartPulse className="h-3 w-3 text-cyan-400" />
                  去脂水合率
                </p>
                <p
                  className={`mt-1 text-xl font-extrabold ${
                    !summary.hasData
                      ? 'text-white'
                      : summary.isLatestHydrationOutlier
                      ? 'text-amber-300'
                      : 'text-cyan-400'
                  }`}
                >
                  {summary.hasData && summary.latestHydrationPct > 0
                    ? `${summary.latestHydrationPct.toFixed(1)}%`
                    : '--'}
                </p>
                <p className="text-[13px] text-slate-500">穩態 72–74%</p>
              </div>

              <div className="rounded-xl bg-elevated/70 p-3">
                <p className="flex items-center gap-1 text-[13px] text-slate-400">
                  <TrendingDown className="h-3 w-3 text-fat" />
                  每週減重速率
                </p>
                <p className="mt-1 text-xl font-extrabold text-white">
                  {summary.hasMultiDayTrend ? `${summary.weeklyWeightRatePct}%` : '--'}
                </p>
                <p className="text-[13px] text-slate-500">
                  {summary.hasMultiDayTrend ? `${summary.weeklyWeightRateKg} kg/週` : '需 ≥ 7 天數據'}
                </p>
              </div>

              <div className="rounded-xl bg-elevated/70 p-3">
                <p className="flex items-center gap-1 text-[13px] text-slate-400">
                  <Target className="h-3 w-3 text-fat" />
                  減重純脂肪比例
                </p>
                <p className="mt-1 text-xl font-extrabold text-fat">
                  {summary.fatLossQualityPct !== null ? `${summary.fatLossQualityPct}%` : '--'}
                </p>
                <p className="text-[13px] text-slate-500">
                  {summary.fatLossQualityPct !== null ? '理想 > 75%' : '需 ≥ 7 天且 -0.3kg'}
                </p>
              </div>
            </div>
          </div>

          {/* Goal ETA Card */}
          <div className="rounded-2xl border border-fat/30 bg-surface p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-fat/15 p-2.5 text-fat">
                <Calendar className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">目標體重反推與達標預測</h3>
                <p className="mt-0.5 text-sm text-slate-400">
                  維持目前去脂體重達目標體脂 {targetBodyFatPct}%：預估{' '}
                  <span className="font-bold text-fat">
                    {summary.projectedWeightAtTargetBf !== null ? `${summary.projectedWeightAtTargetBf} kg` : '--'}
                  </span>
                </p>
              </div>
            </div>
            <div className="rounded-xl bg-canvas/70 px-4 py-2 text-right">
              <p className="text-[13px] text-slate-400">達標 {targetWeightKg} kg</p>
              <p className="text-base font-extrabold text-fat">
                {summary.etaDays !== null ? `約 ${summary.etaDays} 天` : '累積中'}
              </p>
              <p className="text-[13px] text-slate-500">{summary.etaDate || '需 ≥ 7 天下降趨勢'}</p>
            </div>
          </div>

          {/* Dual Axis Body vs Workout */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">體組成 × 運動消耗雙軸圖</h2>
                <p className="text-[13px] text-slate-400">含 7 日滑動均線 (虛線)</p>
              </div>
              <div className="flex gap-1 rounded-xl bg-canvas p-1">
                <button
                  onClick={() => setRightMetric('cardioKcal')}
                  className={`rounded-lg px-2.5 py-1 text-sm font-semibold ${
                    rightMetric === 'cardioKcal' ? 'bg-cardio text-canvas' : 'text-slate-400'
                  }`}
                >
                  有氧 kcal
                </button>
                <button
                  onClick={() => setRightMetric('strengthVol')}
                  className={`rounded-lg px-2.5 py-1 text-sm font-semibold ${
                    rightMetric === 'strengthVol' ? 'bg-strength text-canvas' : 'text-slate-400'
                  }`}
                >
                  重訓量 kg
                </button>
              </div>
            </div>

            <div className="h-60 w-full">
              {mergedSeries.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-borderSubtle text-sm text-slate-500">
                  尚無體組成數據
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={mergedSeries} margin={{ top: 10, right: 0, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" />
                    <XAxis dataKey="date" stroke="rgb(var(--mute))" fontSize={13} />
                    <YAxis yAxisId="left" domain={['auto', 'auto']} stroke="rgb(var(--fat))" fontSize={13} />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      stroke={rightMetric === 'cardioKcal' ? 'rgb(var(--cardio))' : 'rgb(var(--strength))'}
                      fontSize={13}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgb(var(--surface))',
                        borderColor: 'rgb(var(--line))',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      yAxisId="right"
                      dataKey={rightMetric}
                      name={rightMetric === 'cardioKcal' ? '有氧消耗 (kcal)' : '重訓總量 (kg)'}
                      fill={rightMetric === 'cardioKcal' ? 'rgb(var(--cardio))' : 'rgb(var(--strength))'}
                      fillOpacity={0.35}
                      radius={[4, 4, 0, 0]}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="weightKg"
                      name="體重 (kg)"
                      stroke="rgb(var(--fat))"
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="weightMa7"
                      name="體重 7 日均"
                      stroke="rgb(var(--fat))"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="fatMassKg"
                      connectNulls
                      name="脂肪重 (kg)"
                      stroke="rgb(var(--alert))"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Water Weight Decomposer Tags */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Droplets className="h-4 w-4 text-cyan-400" />
              <div>
                <h2 className="text-base font-bold text-white">隔日體重波動原因拆解</h2>
                <p className="text-[13px] text-slate-400">
                  綜合高鈉、高碳肝醣儲水、羽球/慢跑脫水與重訓儲水自動判讀
                </p>
              </div>
            </div>

            {waterReasons.length === 0 ? (
              <div className="rounded-xl border border-dashed border-borderSubtle py-6 text-center text-sm text-slate-500">
                需要至少 2 天連續量測體重才能拆解隔日波動原因。
              </div>
            ) : (
              <div className="space-y-2">
                {waterReasons.map((r) => (
                  <div key={r.date} className="rounded-xl bg-elevated/70 p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-white">{r.date}</span>
                        {r.tags.map((tag) => (
                          <span
                            key={tag}
                            className={`rounded-full px-2 py-0.5 text-[13px] font-bold ${
                              tag.includes('減脂')
                                ? 'bg-fat/20 text-fat'
                                : tag.includes('高鈉') || tag.includes('高碳')
                                ? 'bg-amber-500/20 text-amber-300'
                                : tag.includes('脫水') || tag.includes('儲水')
                                ? 'bg-cyan-500/20 text-cyan-300'
                                : 'bg-canvas text-slate-300'
                            }`}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      <span
                        className={`text-sm font-extrabold ${
                          r.weightDeltaKg <= 0 ? 'text-fat' : 'text-amber-300'
                        }`}
                      >
                        {r.weightDeltaKg > 0 ? '+' : ''}
                        {r.weightDeltaKg} kg
                      </span>
                    </div>
                    <p className="text-[13px] text-slate-400">{r.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================= SUB-TAB 2: METABOLISM & DIET ========================= */}
      {subTab === 'metabolism' && (
        <div className="space-y-4">
          {/* True TDEE & NEAT */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">真實 TDEE 反推與日常活動量 (NEAT)</h2>
                <p className="text-[13px] text-slate-400">
                  以「飲食攝取熱量 + 體重斜率」反推真實消耗，而非套用靜態公式
                </p>
              </div>
              {tdee.hasLowConfidenceWarning && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[13px] font-bold text-amber-300">
                  <AlertTriangle className="h-3 w-3" />
                  低可信度飲食偏多 ({Math.round(tdee.lowConfidenceRatio * 100)}%)
                </span>
              )}
            </div>

            {!tdee.ready ? (
              <MaturityBar
                pct={tdee.maturityPct}
                label={`資料成熟度：體重 ${tdee.bodyDaysSpan}/${tdee.bodyDaysTarget} 天 · 飲食 ${tdee.dietDaysCount}/${tdee.dietDaysTarget} 天`}
                hint={tdee.explanation}
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl bg-elevated/70 p-3">
                    <p className="text-[13px] text-slate-400">真實 TDEE</p>
                    <p className="mt-1 text-xl font-extrabold text-fat">
                      {tdee.trueTdeeKcal?.toLocaleString()}
                    </p>
                    <p className="text-[13px] text-slate-500">kcal / 天</p>
                  </div>
                  <div className="rounded-xl bg-elevated/70 p-3">
                    <p className="text-[13px] text-slate-400">估算 NEAT</p>
                    <p className="mt-1 text-xl font-extrabold text-strength">
                      {tdee.estimatedNeatKcal?.toLocaleString() ?? '--'}
                    </p>
                    <p className="text-[13px] text-slate-500">日常非運動消耗</p>
                  </div>
                  <div className="rounded-xl bg-elevated/70 p-3">
                    <p className="text-[13px] text-slate-400">平均攝取</p>
                    <p className="mt-1 text-xl font-extrabold text-white">
                      {tdee.avgDailyIntakeKcal?.toLocaleString()}
                    </p>
                    <p className="text-[13px] text-slate-500">kcal / 天</p>
                  </div>
                  <div className="rounded-xl bg-elevated/70 p-3">
                    <p className="text-[13px] text-slate-400">BMR + 均有氧</p>
                    <p className="mt-1 text-xl font-extrabold text-cardio">
                      {tdee.avgBmrKcal !== null
                        ? (tdee.avgBmrKcal + (tdee.avgDailyCardioKcal || 0)).toLocaleString()
                        : '--'}
                    </p>
                    <p className="text-[13px] text-slate-500">kcal / 天</p>
                  </div>
                </div>
                <p className="text-sm text-slate-300">{tdee.explanation}</p>
              </>
            )}
          </div>

          {/* Eating Window & Late-Night Analysis */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-strength" />
              <div>
                <h2 className="text-base font-bold text-white">進食視窗與時間節律</h2>
                <p className="text-[13px] text-slate-400">
                  目標進食視窗 ≤ 10 小時；晚於 21:30 標記偏晚/宵夜
                </p>
              </div>
            </div>

            {!eatingWindow.hasData ? (
              <div className="rounded-xl border border-dashed border-borderSubtle py-6 text-center text-sm text-slate-500">
                還沒有可分析的日子。一天記錄兩餐以上，隔天就會開始統計（不含今天）。
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-elevated/70 p-3">
                    <p className="text-[13px] text-slate-400">平均進食視窗</p>
                    <p className="mt-1 text-lg font-extrabold text-white">{eatingWindow.avgWindowHours}h</p>
                    <p className="text-[13px] text-slate-500">約斷食 {eatingWindow.avgFastingHours}h</p>
                  </div>
                  <div className="rounded-xl bg-elevated/70 p-3">
                    <p className="text-[13px] text-slate-400">≤10h 達標天</p>
                    <p className="mt-1 text-lg font-extrabold text-fat">
                      {eatingWindow.goalMetDays}/{eatingWindow.daysAnalyzed}
                    </p>
                    <p className="text-[13px] text-slate-500">天</p>
                  </div>
                  <div className="rounded-xl bg-elevated/70 p-3">
                    <p className="text-[13px] text-slate-400">偏晚進食天</p>
                    <p className="mt-1 text-lg font-extrabold text-amber-300">{eatingWindow.lateMealDays}</p>
                    <p className="text-[13px] text-slate-500">≥ 21:30</p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  {eatingWindow.rows.slice(0, 5).map((row) => (
                    <div
                      key={row.date}
                      className="flex items-center justify-between rounded-xl bg-canvas/60 px-3 py-2 text-sm"
                    >
                      <span className="font-semibold text-slate-200">{row.date}</span>
                      <span className="text-slate-400">
                        {row.firstMealTime} – {row.lastMealTime}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[13px] font-bold ${
                          row.isLateMeal
                            ? 'bg-amber-500/20 text-amber-300'
                            : row.withinGoal
                            ? 'bg-fat/20 text-fat'
                            : 'bg-elevated text-slate-300'
                        }`}
                      >
                        {row.windowHours}h {row.isLateMeal ? '· 偏晚' : row.withinGoal ? '· 達標' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Carb Fueling vs Performance */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-cardio" />
              <div>
                <h2 className="text-base font-bold text-white">碳水攝取 × 運動表現對比</h2>
                <p className="text-[13px] text-slate-400">
                  低碳日（&lt; 150g）vs 碳水充足日（≥ 150g）的慢跑效率、RPE 與重訓量
                </p>
              </div>
            </div>

            {!fueling.ready ? (
              <MaturityBar
                pct={Math.round((fueling.pairedDaysCount / 4) * 100)}
                label={`重疊樣本：${fueling.pairedDaysCount} / 4 天`}
                hint={fueling.insight}
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-elevated/70 p-3 space-y-1">
                    <p className="font-bold text-amber-300">低碳日（{fueling.lowCarb.count} 天）</p>
                    <p className="text-slate-300">
                      慢跑效率：{fueling.lowCarb.avgMetersPerBeat ?? '--'} m/b
                    </p>
                    <p className="text-slate-300">平均 RPE：{fueling.lowCarb.avgRpe ?? '--'}</p>
                    <p className="text-slate-300">
                      重訓總量：{fueling.lowCarb.avgStrengthVol?.toLocaleString() ?? '--'} kg
                    </p>
                  </div>
                  <div className="rounded-xl bg-elevated/70 p-3 space-y-1">
                    <p className="font-bold text-fat">充足日（{fueling.highCarb.count} 天）</p>
                    <p className="text-slate-300">
                      慢跑效率：{fueling.highCarb.avgMetersPerBeat ?? '--'} m/b
                    </p>
                    <p className="text-slate-300">平均 RPE：{fueling.highCarb.avgRpe ?? '--'}</p>
                    <p className="text-slate-300">
                      重訓總量：{fueling.highCarb.avgStrengthVol?.toLocaleString() ?? '--'} kg
                    </p>
                  </div>
                </div>
                <p className="text-sm text-slate-300">{fueling.insight}</p>
              </>
            )}
          </div>

          {/* Daily Calorie Balance & Sodium Table */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div>
              <h2 className="text-base font-bold text-white">每日熱量平衡 × 蛋白質 × 高鈉追蹤</h2>
              <p className="text-[13px] text-slate-400">
                估算平衡 = 攝取 − (BMR + 有氧)；蛋白建議 1.4–2.0 g/kg；鈉 ≥ 2,300mg 需留意水腫
              </p>
            </div>

            {nutritionSeries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-borderSubtle py-6 text-center text-sm text-slate-500">
                尚無飲食紀錄
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-borderSubtle text-slate-400">
                      <th className="py-2 pr-2">日期</th>
                      <th className="px-2 py-2 text-right">攝取 kcal</th>
                      <th className="px-2 py-2 text-right">蛋白 (g/kg)</th>
                      <th className="px-2 py-2 text-right">鈉 mg</th>
                      <th className="px-2 py-2 text-right">估計平衡</th>
                      <th className="py-2 pl-2 text-right">隔日體重</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nutritionSeries.slice(0, 10).map((row) => (
                      <tr key={row.date} className="border-b border-borderSubtle/50 last:border-0">
                        <td className="py-2.5 pr-2 font-semibold text-slate-100">{row.date}</td>
                        <td className="px-2 py-2.5 text-right font-semibold text-white">
                          {row.intakeKcal.toLocaleString()}
                        </td>
                        <td className="px-2 py-2.5 text-right font-bold text-strength">
                          {row.proteinG}g
                          {row.proteinPerKg !== null && (
                            <span className="ml-1 text-[13px] font-normal text-slate-400">
                              ({row.proteinPerKg})
                            </span>
                          )}
                        </td>
                        <td
                          className={`px-2 py-2.5 text-right font-semibold ${
                            row.sodiumMg >= 2300 ? 'text-amber-300' : 'text-slate-300'
                          }`}
                        >
                          {row.sodiumMg > 0 ? row.sodiumMg.toLocaleString() : '--'}
                        </td>
                        <td
                          className={`px-2 py-2.5 text-right font-bold ${
                            row.estimatedBalanceKcal === null
                              ? 'text-slate-600'
                              : row.estimatedBalanceKcal <= 0
                              ? 'text-fat'
                              : 'text-alert'
                          }`}
                        >
                          {row.estimatedBalanceKcal === null
                            ? '--'
                            : `${row.estimatedBalanceKcal > 0 ? '+' : ''}${row.estimatedBalanceKcal}`}
                        </td>
                        <td
                          className={`py-2.5 pl-2 text-right font-semibold ${
                            row.nextDayWeightDelta === null
                              ? 'text-slate-600'
                              : row.nextDayWeightDelta <= 0
                              ? 'text-fat'
                              : 'text-amber-300'
                          }`}
                        >
                          {row.nextDayWeightDelta === null
                            ? '--'
                            : `${row.nextDayWeightDelta > 0 ? '+' : ''}${row.nextDayWeightDelta} kg`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================= SUB-TAB 3: TRAINING & RECOVERY ========================= */}
      {subTab === 'training' && (
        <div className="space-y-4">
          {/* ACWR & Push:Pull Ratio */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-cardio" />
                <h3 className="text-base font-bold text-white">ACWR 訓練負荷疲勞比</h3>
              </div>
              {!fatigue.acwrReady ? (
                <MaturityBar
                  pct={fatigue.acwrMaturityPct}
                  label={`累積天數：${fatigue.daysSpan} / ${fatigue.targetDays} 天`}
                  hint={
                    fatigue.daysSpan >= fatigue.targetDays
                      ? '近 28 天沒有運動紀錄，恢復運動後就會重新計算。'
                      : '需滿 28 天運動資料才能計算「近 7 日負荷 ÷ 28 日週均」防過度訓練比。'
                  }
                />
              ) : (
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-white">{fatigue.acwrRatio}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[13px] font-bold ${
                        fatigue.acwrStatus === '理想區間'
                          ? 'bg-fat/20 text-fat'
                          : fatigue.acwrStatus === '過度訓練警示'
                          ? 'bg-alert/20 text-alert'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {fatigue.acwrStatus}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-slate-400">
                    近 7 日負荷 {fatigue.acuteLoad7d} / 28 日週均 {fatigue.chronicWeeklyAvg}（理想 0.8–1.3）
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-strength" />
                <h3 className="text-base font-bold text-white">胸肩 / 背 推拉平衡比（護肩）</h3>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-strength">
                  {fatigue.pushPullRatio !== null ? fatigue.pushPullRatio : '--'}
                </span>
                <span className="text-sm text-slate-400">
                  推 {fatigue.pushSets7d} 組 / 拉 {fatigue.pullSets7d} 組
                </span>
              </div>
              <p className="text-[13px] text-slate-400">{fatigue.pushPullAdvice}</p>
            </div>
          </div>

          {/* Per-Muscle Recovery Days */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div>
              <h2 className="text-base font-bold text-white">各肌群恢復狀態（距上次訓練）</h2>
              <p className="text-[13px] text-slate-400">
                協助快速判斷今天最適合練哪個部位
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {fatigue.recovery.map((item) => (
                <div
                  key={item.muscle}
                  className={`rounded-xl border p-2.5 text-center ${
                    item.status === '建議安排'
                      ? 'border-fat/40 bg-fat/10'
                      : item.status === '剛練完'
                      ? 'border-cardio/40 bg-cardio/10'
                      : item.status === '恢復中'
                      ? 'border-strength/30 bg-strength/10'
                      : 'border-borderSubtle bg-canvas/50'
                  }`}
                >
                  <p className="text-sm font-bold text-white">{item.muscle}</p>
                  <p className="mt-1 text-base font-extrabold text-slate-100">
                    {item.daysSince !== null ? `${item.daysSince} 天` : '--'}
                  </p>
                  <p className="mt-0.5 text-[13px] text-slate-400">{item.status}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 1RM / Relative Strength vs Skeletal Muscle */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">肌力進步 × 骨骼肌重量</h2>
                <p className="text-[13px] text-slate-400">可切換「絕對 1RM」或「相對肌力」</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1 rounded-xl bg-canvas p-1">
                  <button
                    onClick={() => setStrengthMode('absolute')}
                    className={`rounded-lg px-2 py-1 text-[13px] font-semibold ${
                      strengthMode === 'absolute' ? 'bg-strength text-canvas' : 'text-slate-400'
                    }`}
                  >
                    絕對 kg
                  </button>
                  <button
                    onClick={() => setStrengthMode('relative')}
                    className={`rounded-lg px-2 py-1 text-[13px] font-semibold ${
                      strengthMode === 'relative' ? 'bg-strength text-canvas' : 'text-slate-400'
                    }`}
                  >
                    相對 ×體重
                  </button>
                </div>
                {weightedExercises.length > 0 && (
                  <select
                    value={activeExId}
                    onChange={(e) => setSelectedExId(e.target.value)}
                    className="rounded-xl border border-borderSubtle bg-elevated px-2.5 py-1.5 text-sm font-semibold text-white"
                  >
                    {weightedExercises.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="h-56 w-full">
              {strengthVsMuscleSeries.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-borderSubtle text-sm text-slate-500">
                  尚無負重訓練紀錄
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={strengthVsMuscleSeries} margin={{ top: 10, right: 0, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" />
                    <XAxis dataKey="date" stroke="rgb(var(--mute))" fontSize={13} />
                    <YAxis yAxisId="left" domain={['auto', 'auto']} stroke="rgb(var(--strength))" fontSize={13} />
                    <YAxis yAxisId="right" orientation="right" domain={['auto', 'auto']} stroke="rgb(var(--fat))" fontSize={13} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgb(var(--surface))',
                        borderColor: 'rgb(var(--line))',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey={strengthMode === 'absolute' ? 'estimated1Rm' : 'relative1Rm'}
                      name={strengthMode === 'absolute' ? '預估 1RM (kg)' : '相對肌力 (1RM/體重)'}
                      stroke="rgb(var(--strength))"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="skeletalMuscleKg"
                      connectNulls
                      name="骨骼肌重量 (kg)"
                      stroke="rgb(var(--fat))"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3 }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Weekly Muscle Group Effective Sets */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div>
              <h2 className="text-base font-bold text-white">近 7 日各肌群有效組數（主 +1 / 次 +0.5）</h2>
              <p className="text-[13px] text-slate-400">
                虛線標記減脂期保肌建議區間：{weeklySetGoalMin}–{weeklySetGoalMax} 有效組 / 週
              </p>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyMuscleData} layout="vertical" margin={{ top: 4, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" />
                  <XAxis type="number" stroke="rgb(var(--mute))" fontSize={13} domain={[0, Math.max(weeklySetGoalMax + 2, 16)]} />
                  <YAxis dataKey="muscle" type="category" stroke="rgb(var(--ink))" fontSize={13} width={44} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgb(var(--surface))',
                      borderColor: 'rgb(var(--line))',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine x={weeklySetGoalMin} stroke="rgb(var(--fat))" strokeDasharray="4 4" />
                  <ReferenceLine x={weeklySetGoalMax} stroke="rgb(var(--amber))" strokeDasharray="4 4" />
                  <Bar dataKey="sets" name="有效組數" fill="rgb(var(--strength))" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Aerobic Efficiency Table */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div>
              <h2 className="text-base font-bold text-white">有氧心肺效率與燃脂強度</h2>
              <p className="text-[13px] text-slate-400">
                慢跑 m/beat 越高代表心肺越進步；等效 METs 衡量體重校準後真實強度
              </p>
            </div>
            {aerobicSeries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-borderSubtle py-6 text-center text-sm text-slate-500">
                尚無有氧紀錄
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-borderSubtle text-slate-400">
                      <th className="py-2 pr-2">日期 / 類型</th>
                      <th className="px-2 py-2 text-right">時間</th>
                      <th className="px-2 py-2 text-right">燃脂速率</th>
                      <th className="px-2 py-2 text-right">等效 METs</th>
                      <th className="py-2 pl-2 text-right">心肺效率</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...aerobicSeries].reverse().slice(0, 10).map((row) => (
                      <tr key={row.id} className="border-b border-borderSubtle/50 last:border-0">
                        <td className="py-2.5 pr-2">
                          <p className="font-semibold text-slate-100">{row.activityType}</p>
                          <p className="text-[13px] text-slate-500">{row.date}</p>
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-300">{row.durationMin} 分</td>
                        <td className="px-2 py-2.5 text-right font-semibold text-cardio">
                          {row.kcalPerMin} <span className="text-[13px] font-normal text-slate-400">kcal/m</span>
                        </td>
                        <td className="px-2 py-2.5 text-right font-bold text-strength">
                          {row.estimatedMets !== null ? row.estimatedMets.toFixed(1) : '--'}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-bold text-fat">
                          {row.metersPerBeat !== null ? `${row.metersPerBeat} m/b` : '--'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Next-day Activity Delta Table */}
          <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
            <div>
              <h2 className="text-base font-bold text-white">不同運動隔日平均變化</h2>
              <p className="text-[13px] text-slate-400">區分流汗脫水與真實脂肪變化</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-borderSubtle text-slate-400">
                    <th className="py-2 pr-2">前一日類型</th>
                    <th className="px-2 py-2 text-center">樣本數</th>
                    <th className="px-2 py-2 text-right">體重</th>
                    <th className="px-2 py-2 text-right">水分</th>
                    <th className="py-2 pl-2 text-right">脂肪重</th>
                  </tr>
                </thead>
                <tbody>
                  {nextDayDeltas.map((row) => (
                    <tr key={row.category} className="border-b border-borderSubtle/50 last:border-0">
                      <td className="py-2.5 pr-2 font-semibold text-slate-100">{row.category}</td>
                      <td className="px-2 py-2.5 text-center text-slate-400">{row.count}</td>
                      <td className={`px-2 py-2.5 text-right font-bold ${row.count === 0 ? 'text-slate-600' : row.avgWeightDelta <= 0 ? 'text-fat' : 'text-alert'}`}>
                        {row.count === 0 ? '--' : `${row.avgWeightDelta > 0 ? '+' : ''}${row.avgWeightDelta} kg`}
                      </td>
                      <td className="px-2 py-2.5 text-right text-cyan-400">
                        {row.avgWaterPctDelta === null ? '--' : `${row.avgWaterPctDelta > 0 ? '+' : ''}${row.avgWaterPctDelta}%`}
                      </td>
                      <td className={`py-2.5 pl-2 text-right font-semibold ${row.avgFatDelta === null ? 'text-slate-600' : row.avgFatDelta <= 0 ? 'text-fat' : 'text-alert'}`}>
                        {row.avgFatDelta === null ? '--' : `${row.avgFatDelta > 0 ? '+' : ''}${row.avgFatDelta} kg`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
