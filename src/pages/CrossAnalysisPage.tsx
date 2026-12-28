import React, { useMemo, useState } from 'react';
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
  StrengthSetEntry,
  calculateEffectiveSets,
  calculateNextDayDeltas,
} from '../types/fitness';

interface CrossAnalysisPageProps {
  bodyMetrics: BodyMetricEntry[];
  cardioEntries: CardioEntry[];
  strengthSets: StrengthSetEntry[];
  weeklySetGoalMin: number;
  weeklySetGoalMax: number;
}

export const CrossAnalysisPage: React.FC<CrossAnalysisPageProps> = ({
  bodyMetrics,
  cardioEntries,
  strengthSets,
  weeklySetGoalMin,
  weeklySetGoalMax,
}) => {
  const [rightMetric, setRightMetric] = useState<'cardioKcal' | 'strengthVol'>('cardioKcal');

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

  // Build daily merged series for dual-axis chart
  const mergedSeries = useMemo(() => {
    const cardioByDate = new Map<string, number>();
    for (const c of cardioEntries) {
      cardioByDate.set(c.date, (cardioByDate.get(c.date) || 0) + c.activeKcal);
    }
    const volByDate = new Map<string, number>();
    for (const s of strengthSets) {
      volByDate.set(s.date, (volByDate.get(s.date) || 0) + s.volumeKg);
    }
    return [...bodyMetrics]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((b) => ({
        date: b.date.slice(5),
        fullDate: b.date,
        weightKg: b.weightKg,
        fatMassKg: b.fatMassKg,
        skeletalMuscleKg: b.skeletalMuscleKg,
        cardioKcal: cardioByDate.get(b.date) || 0,
        strengthVol: volByDate.get(b.date) || 0,
      }));
  }, [bodyMetrics, cardioEntries, strengthSets]);

  // 1RM vs Skeletal Muscle series
  const strengthVsMuscleSeries = useMemo(() => {
    const bodyMap = new Map(bodyMetrics.map((b) => [b.date, b]));
    const bestByDate = new Map<string, number>();
    for (const s of strengthSets) {
      if (s.exerciseId !== selectedExId || s.estimated1Rm <= 0) continue;
      const cur = bestByDate.get(s.date) || 0;
      if (s.estimated1Rm > cur) bestByDate.set(s.date, s.estimated1Rm);
    }
    const sortedDates = [...bestByDate.keys()].sort();
    return sortedDates.map((date) => {
      // Find nearest body metric on or before date
      let nearestMuscle: number | undefined;
      if (bodyMap.has(date)) {
        nearestMuscle = bodyMap.get(date)!.skeletalMuscleKg;
      } else {
        const before = bodyMetrics.filter((b) => b.date <= date).sort((a, b) => b.date.localeCompare(a.date))[0];
        nearestMuscle = before?.skeletalMuscleKg;
      }
      return {
        date: date.slice(5),
        estimated1Rm: bestByDate.get(date),
        skeletalMuscleKg: nearestMuscle,
      };
    });
  }, [bodyMetrics, strengthSets, selectedExId]);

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

  return (
    <div className="space-y-5 pb-6">
      {/* Dual Axis Chart 1: Body Recomp vs Workout Load */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">運動消耗 / 重訓量 × 體組成雙軸分析</h2>
            <p className="text-[11px] text-slate-400">觀察減脂趨勢與運動強度的連動關係</p>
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
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={mergedSeries} margin={{ top: 10, right: 0, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
              <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
              <YAxis yAxisId="left" domain={['auto', 'auto']} stroke="#10B981" fontSize={11} />
              <YAxis yAxisId="right" orientation="right" stroke={rightMetric === 'cardioKcal' ? '#F97316' : '#38BDF8'} fontSize={11} />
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
                strokeWidth={2.5}
                dot={{ r: 2.5 }}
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
        </div>
      </div>

      {/* Dual Axis Chart 2: 1RM Strength Progression vs Skeletal Muscle Mass */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">肌力進步 (預估 1RM) × 骨骼肌重量</h2>
            <p className="text-[11px] text-slate-400">減重同時確認肌力持續上升、不掉肌</p>
          </div>
          {weightedExercises.length > 0 && (
            <select
              value={selectedExId}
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

        <div className="h-56 w-full">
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
                dataKey="estimated1Rm"
                name="預估 1RM (kg)"
                stroke="#38BDF8"
                strokeWidth={2.5}
                dot={{ r: 4 }}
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
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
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
    </div>
  );
};
