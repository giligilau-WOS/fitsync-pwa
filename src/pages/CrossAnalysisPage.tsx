import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calendar, Flame, Gauge, HeartPulse, Scale, Target, TrendingDown } from 'lucide-react';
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
  const [rightMetric, setRightMetric] = useState<'cardioKcal' | 'strengthVol'>('cardioKcal');
  const [strengthMode, setStrengthMode] = useState<'absolute' | 'relative'>('absolute');

  // Recomp summary & derived body series
  const summary = useMemo(
    () => computeRecompSummary(bodyMetrics, targetWeightKg, targetBodyFatPct, heightCm),
    [bodyMetrics, targetWeightKg, targetBodyFatPct, heightCm],
  );
  const derivedBody = useMemo(
    () => computeDerivedBodySeries(bodyMetrics, summary.heightM),
    [bodyMetrics, summary.heightM],
  );

  // Available weighted exercises for 1RM curve
  const weightedExercises = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of strengthSets) {
      if (s.estimated1Rm > 0) {
        map.set(s.exerciseId, s.exerciseName);
      }
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [strengthSets]);

  const [selectedExId, setSelectedExId] = useState<string>(
    weightedExercises[0]?.id || 'mac_chest_press',
  );
  const activeExId = weightedExercises.some((e) => e.id === selectedExId)
    ? selectedExId
    : weightedExercises[0]?.id || '';

  // Build daily merged series for dual-axis chart (with 7-day rolling averages)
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
      cardioKcal: cardioByDate.get(b.fullDate) || 0,
      strengthVol: volByDate.get(b.fullDate) || 0,
    }));
  }, [derivedBody, cardioEntries, strengthSets]);

  // 1RM / Relative Strength vs Skeletal Muscle series
  const strengthVsMuscleSeries = useMemo(
    () => (activeExId ? computeRelativeStrengthSeries(strengthSets, bodyMetrics, activeExId) : []),
    [bodyMetrics, strengthSets, activeExId],
  );

  // Aerobic efficiency series
  const aerobicSeries = useMemo(
    () => computeAerobicEfficiencySeries(cardioEntries, bodyMetrics),
    [cardioEntries, bodyMetrics],
  );

  // Weekly muscle effective sets (last 7 days relative to latest strength date)
  const weeklyMuscleData = useMemo(() => {
    const dates = strengthSets.map((s) => s.date).sort();
    const latestMs = dates.length ? new Date(dates[dates.length - 1]).getTime() : Date.now();
    const last7Sets = strengthSets.filter((s) => {
      const diff = (latestMs - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24);
      return diff >= 0 && diff <= 6;
    });
    const eff = calculateEffectiveSets(last7Sets);
    return ALL_MUSCLES.map((m) => ({
      muscle: m,
      sets: eff[m],
    }));
  }, [strengthSets]);

  // Next-day body metric delta by previous day activity
  const nextDayDeltas = useMemo(
    () => calculateNextDayDeltas(bodyMetrics, cardioEntries, strengthSets),
    [bodyMetrics, cardioEntries, strengthSets],
  );

  // Nutrition daily cross-analysis (calorie balance, protein/kg, sodium vs next-day water)
  const nutritionSeries = useMemo(
    () => computeNutritionCrossAnalysis(dietEntries, bodyMetrics, cardioEntries),
    [dietEntries, bodyMetrics, cardioEntries],
  );

  return (
    <div className="space-y-5 pb-6">
      {/* Advanced Body Recomposition KPI Grid */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">進階體態重組指標</h2>
            <p className="text-[11px] text-slate-400">
              由 OKOK 19 欄位自動推導
              {summary.heightM > 0 && (
                <> · 身高基準 {Math.round(summary.heightM * 100)} cm（{summary.heightSource === 'manual' ? '手動設定' : 'BMI 反推'}）</>
              )}
            </p>
          </div>
          {summary.isLatestHydrationOutlier && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
              <AlertTriangle className="h-3 w-3" />
              最新量測水合率偏離穩態，BIA 誤差可能偏高
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl bg-elevated/70 p-3">
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <Scale className="h-3 w-3 text-strength" />
              肌脂比 (MFR)
            </p>
            <p className="mt-1 text-xl font-extrabold text-strength">
              {summary.hasData && summary.latestMfr > 0 ? summary.latestMfr.toFixed(2) : '--'}
            </p>
            <p className="text-[10px] text-slate-500">骨骼肌 ÷ 脂肪重（越高越精實）</p>
          </div>

          <div className="rounded-xl bg-elevated/70 p-3">
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <Gauge className="h-3 w-3 text-fat" />
              FFMI 去脂指數
            </p>
            <p className="mt-1 text-xl font-extrabold text-white">
              {summary.hasData && summary.latestFfmi > 0 ? summary.latestFfmi.toFixed(1) : '--'}
            </p>
            <p className="text-[10px] text-slate-500">減脂期目標：守住不下降</p>
          </div>

          <div className="rounded-xl bg-elevated/70 p-3">
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <Flame className="h-3 w-3 text-cardio" />
              FMI 脂肪指數
            </p>
            <p className="mt-1 text-xl font-extrabold text-cardio">
              {summary.hasData && summary.latestFmi > 0 ? summary.latestFmi.toFixed(1) : '--'}
            </p>
            <p className="text-[10px] text-slate-500">純脂肪重 ÷ 身高²</p>
          </div>

          <div className="rounded-xl bg-elevated/70 p-3">
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <HeartPulse className="h-3 w-3 text-cyan-400" />
              去脂組織水合率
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
            <p className="text-[10px] text-slate-500">生理穩態 72–74%（偏離=脫水/水腫）</p>
          </div>

          <div className="rounded-xl bg-elevated/70 p-3">
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <TrendingDown className="h-3 w-3 text-fat" />
              每週減重速率
            </p>
            <p className="mt-1 text-xl font-extrabold text-white">
              {summary.hasMultiDayTrend ? `${summary.weeklyWeightRatePct}%` : '--'}
            </p>
            <p className="text-[10px] text-slate-500">
              {summary.hasMultiDayTrend
                ? `${summary.weeklyWeightRateKg} kg/週（建議 -0.5%~-1%）`
                : '需累積 ≥ 7 天數據'}
            </p>
          </div>

          <div className="rounded-xl bg-elevated/70 p-3">
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <Target className="h-3 w-3 text-fat" />
              減重純脂肪比例
            </p>
            <p className="mt-1 text-xl font-extrabold text-fat">
              {summary.fatLossQualityPct !== null ? `${summary.fatLossQualityPct}%` : '--'}
            </p>
            <p className="text-[10px] text-slate-500">
              {summary.fatLossQualityPct !== null
                ? '理想 > 75%（Δ脂肪 ÷ Δ體重）'
                : '需累積 ≥ 7 天且減重 ≥ 0.3 kg'}
            </p>
          </div>
        </div>
      </div>

      {/* Goal Projection & ETA Card */}
      <div className="rounded-2xl border border-fat/30 bg-gradient-to-br from-surface to-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-fat/15 p-2.5 text-fat">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">目標體重反推與達標預測 (ETA)</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                若維持目前去脂體重並達到目標體脂 <span className="font-semibold text-white">{targetBodyFatPct}%</span>：
                預估體重約{' '}
                <span className="font-bold text-fat">
                  {summary.projectedWeightAtTargetBf !== null
                    ? `${summary.projectedWeightAtTargetBf} kg`
                    : '--'}
                </span>
              </p>
              {summary.estimatedWeeklyDeficitKcal !== null && (
                <p className="mt-0.5 text-[11px] text-slate-400">
                  依體重變化反推真實週熱量赤字：約{' '}
                  <span className="font-semibold text-cardio">
                    {summary.estimatedWeeklyDeficitKcal.toLocaleString()} kcal / 週
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-canvas/70 px-4 py-2.5 text-right">
            <p className="text-[10px] text-slate-400">達標 {targetWeightKg} kg 預估</p>
            <p className="text-base font-extrabold text-fat">
              {summary.etaDays !== null ? `約 ${summary.etaDays} 天` : '累積數據中'}
            </p>
            <p className="text-[10px] text-slate-500">
              {summary.etaDate ? `預計 ${summary.etaDate}` : '需 ≥ 7 天下降趨勢'}
            </p>
          </div>
        </div>
      </div>

      {/* Dual Axis Chart 1: Body Recomp (with 7-day MA) vs Workout Load */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">運動消耗 / 重訓量 × 體組成雙軸分析</h2>
            <p className="text-[11px] text-slate-400">含 7 日滑動均線 (虛線)，過濾每日水分波動</p>
          </div>
          <div className="flex gap-1 rounded-xl bg-canvas p-1">
            <button
              onClick={() => setRightMetric('cardioKcal')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                rightMetric === 'cardioKcal' ? 'bg-cardio text-canvas' : 'text-slate-400'
              }`}
            >
              有氧 kcal
            </button>
            <button
              onClick={() => setRightMetric('strengthVol')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                rightMetric === 'strengthVol' ? 'bg-strength text-canvas' : 'text-slate-400'
              }`}
            >
              重訓量 kg
            </button>
          </div>
        </div>

        <div className="h-64 w-full">
          {mergedSeries.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-borderSubtle text-xs text-slate-500">
              尚無體組成數據，請先同步 Google Sheet 或手動新增體重。
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={mergedSeries} margin={{ top: 10, right: 0, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                <YAxis yAxisId="left" domain={['auto', 'auto']} stroke="#10B981" fontSize={11} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke={rightMetric === 'cardioKcal' ? '#F97316' : '#38BDF8'}
                  fontSize={11}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#131A26',
                    borderColor: '#263246',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar
                  yAxisId="right"
                  dataKey={rightMetric}
                  name={rightMetric === 'cardioKcal' ? '有氧消耗 (kcal)' : '重訓總量 (kg)'}
                  fill={rightMetric === 'cardioKcal' ? '#F97316' : '#38BDF8'}
                  fillOpacity={0.35}
                  radius={[4, 4, 0, 0]}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="weightKg"
                  name="體重 (kg)"
                  stroke="#10B981"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="weightMa7"
                  name="體重 7 日均"
                  stroke="#34D399"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="fatMassKg"
                  name="脂肪重 (kg)"
                  stroke="#F43F5E"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Dual Axis Chart 2: 1RM / Relative Strength vs Skeletal Muscle Mass */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">肌力進步 × 骨骼肌重量</h2>
            <p className="text-[11px] text-slate-400">可切換「絕對 1RM」或「相對肌力（÷ 體重）」</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-xl bg-canvas p-1">
              <button
                onClick={() => setStrengthMode('absolute')}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                  strengthMode === 'absolute' ? 'bg-strength text-canvas' : 'text-slate-400'
                }`}
              >
                絕對 kg
              </button>
              <button
                onClick={() => setStrengthMode('relative')}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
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
                className="rounded-xl border border-borderSubtle bg-elevated px-2.5 py-1.5 text-xs font-semibold text-white"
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
            <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-borderSubtle text-xs text-slate-500">
              尚無負重訓練紀錄，開始重訓後即可追蹤 1RM 與相對肌力曲線。
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={strengthVsMuscleSeries} margin={{ top: 10, right: 0, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                <YAxis yAxisId="left" domain={['auto', 'auto']} stroke="#38BDF8" fontSize={11} />
                <YAxis yAxisId="right" orientation="right" domain={['auto', 'auto']} stroke="#10B981" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#131A26',
                    borderColor: '#263246',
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
                  stroke="#38BDF8"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="skeletalMuscleKg"
                  name="骨骼肌重量 (kg)"
                  stroke="#10B981"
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

      {/* Aerobic Efficiency & Weight-Adjusted METs */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-white">有氧心肺效率與燃脂強度</h2>
          <p className="text-[11px] text-slate-400">
            慢跑「每心跳推進距離 (m/beat)」越高代表心肺越進步；「等效 METs」排除體重變輕影響，衡量真實訓練強度。
          </p>
        </div>

        {aerobicSeries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-borderSubtle py-8 text-center text-xs text-slate-500">
            尚無有氧紀錄，新增慢跑 / 羽球 / 健身車後即可分析心肺效率與等效 METs。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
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
                      <p className="text-[10px] text-slate-500">{row.date}</p>
                    </td>
                    <td className="px-2 py-2.5 text-right text-slate-300">{row.durationMin} 分</td>
                    <td className="px-2 py-2.5 text-right font-semibold text-cardio">
                      {row.kcalPerMin} <span className="text-[10px] font-normal text-slate-400">kcal/m</span>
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

      {/* Weekly Muscle Group Effective Sets */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-white">近 7 日各肌群有效組數（主 +1 / 次 +0.5）</h2>
          <p className="text-[11px] text-slate-400">
            虛線標記減脂期保肌建議區間：{weeklySetGoalMin}–{weeklySetGoalMax} 有效組 / 週
          </p>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeklyMuscleData} layout="vertical" margin={{ top: 4, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
              <XAxis type="number" stroke="#64748B" fontSize={11} domain={[0, Math.max(weeklySetGoalMax + 2, 16)]} />
              <YAxis dataKey="muscle" type="category" stroke="#E2E8F0" fontSize={12} width={44} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#131A26',
                  borderColor: '#263246',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <ReferenceLine x={weeklySetGoalMin} stroke="#10B981" strokeDasharray="4 4" />
              <ReferenceLine x={weeklySetGoalMax} stroke="#F59E0B" strokeDasharray="4 4" />
              <Bar dataKey="sets" name="有效組數" fill="#38BDF8" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Next-day Activity Delta Analysis */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-white">不同運動隔日的體重與水分波動分析</h2>
          <p className="text-[11px] text-slate-400">
            區分羽球/慢跑後的「流汗脫水」與「真實脂肪變化」
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-borderSubtle text-slate-400">
                <th className="py-2 pr-2">前一日類型</th>
                <th className="px-2 py-2 text-center">樣本數</th>
                <th className="px-2 py-2 text-right">隔日體重變化</th>
                <th className="px-2 py-2 text-right">水分比例變化</th>
                <th className="py-2 pl-2 text-right">脂肪重變化</th>
              </tr>
            </thead>
            <tbody>
              {nextDayDeltas.map((row) => (
                <tr key={row.category} className="border-b border-borderSubtle/50 last:border-0">
                  <td className="py-2.5 pr-2 font-semibold text-slate-100">{row.category}</td>
                  <td className="px-2 py-2.5 text-center text-slate-400">{row.count}</td>
                  <td
                    className={`px-2 py-2.5 text-right font-bold ${
                      row.count === 0
                        ? 'text-slate-600'
                        : row.avgWeightDelta <= 0
                        ? 'text-fat'
                        : 'text-alert'
                    }`}
                  >
                    {row.count === 0
                      ? '--'
                      : `${row.avgWeightDelta > 0 ? '+' : ''}${row.avgWeightDelta} kg`}
                  </td>
                  <td className="px-2 py-2.5 text-right text-cyan-400">
                    {row.count === 0
                      ? '--'
                      : `${row.avgWaterPctDelta > 0 ? '+' : ''}${row.avgWaterPctDelta}%`}
                  </td>
                  <td
                    className={`py-2.5 pl-2 text-right font-semibold ${
                      row.count === 0
                        ? 'text-slate-600'
                        : row.avgFatDelta <= 0
                        ? 'text-fat'
                        : 'text-alert'
                    }`}
                  >
                    {row.count === 0
                      ? '--'
                      : `${row.avgFatDelta > 0 ? '+' : ''}${row.avgFatDelta} kg`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {/* Nutrition Balance & Sodium Water Retention Analysis */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-white">飲食熱量平衡 × 蛋白質 × 高鈉水腫追蹤</h2>
          <p className="text-[11px] text-slate-400">
            估算平衡 = 攝取 − (BMR + 有氧)；減脂期蛋白建議 1.4–2.0 g/kg；鈉 ≥ 2,300mg 需留意隔日水分波動
          </p>
        </div>

        {nutritionSeries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-borderSubtle py-8 text-center text-xs text-slate-500">
            尚無飲食紀錄，新增至「Diet_Log」並同步後即可自動分析每日熱量赤字與高鈉水腫。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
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
                        <span className="ml-1 text-[10px] font-normal text-slate-400">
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
  );
};
