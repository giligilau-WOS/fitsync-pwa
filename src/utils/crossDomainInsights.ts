import {
  ALL_MUSCLES,
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  MuscleGroup,
  StrengthSetEntry,
  calculateEffectiveSets,
  latestMeasured,
  measuredDelta,
} from '../types/fitness';
import { localDateString } from './localDate';
import { computeAerobicEfficiencySeries, computeRecompSummary } from './advancedMetrics';

export const DEFAULT_THRESHOLDS = {
  highSodiumMg: 2300,
  highCarbG: 200,
  lowCarbCutoffG: 150,
  eatingWindowGoalHours: 10,
  lateMealMinutes: 21 * 60 + 30, // 21:30
  pushPullMin: 0.8,
  pushPullMax: 1.2,
  acwrMin: 0.8,
  acwrMax: 1.3,
  acwrDanger: 1.5,
  lowConfidenceWarnRatio: 0.25,
};

function round1(n: number): number {
  return Number(n.toFixed(1));
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function parseTimeToMinutes(timeStr: string): number | null {
  const m = (timeStr || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export interface TrueTdeeInsight {
  ready: boolean;
  bodyDaysSpan: number;
  bodyDaysTarget: number;
  dietDaysCount: number;
  dietDaysTarget: number;
  maturityPct: number;
  avgDailyIntakeKcal: number | null;
  avgBmrKcal: number | null;
  avgDailyCardioKcal: number | null;
  trueTdeeKcal: number | null;
  estimatedNeatKcal: number | null;
  lowConfidenceRatio: number; // 0..1
  hasLowConfidenceWarning: boolean;
  explanation: string;
}

/**
 * Estimate True TDEE from actual Diet_Log intake + smoothed weight rate:
 *   True TDEE = avgDailyIntake - (weeklyWeightRateKg / 7) * 7700
 * Requires >= 14 day span of body metrics and >= 7 distinct days of diet logs.
 */
export function computeTrueTdeeInsight(
  bodyMetrics: BodyMetricEntry[],
  dietEntries: DietEntry[],
  cardioEntries: CardioEntry[],
): TrueTdeeInsight {
  const bodyDaysTarget = 14;
  const dietDaysTarget = 7;

  const sortedBody = [...bodyMetrics].sort((a, b) => a.date.localeCompare(b.date));
  const bodyDaysSpan =
    sortedBody.length >= 2
      ? Math.max(
          0,
          Math.round(
            (new Date(sortedBody[sortedBody.length - 1].date).getTime() -
              new Date(sortedBody[0].date).getTime()) /
              86400000,
          ),
        )
      : 0;

  const dietByDate = new Map<string, number>();
  let lowConfCount = 0;
  for (const d of dietEntries) {
    dietByDate.set(d.date, (dietByDate.get(d.date) || 0) + d.caloriesKcal);
    if (d.confidence === '低') lowConfCount++;
  }
  const dietDaysCount = dietByDate.size;
  const lowConfidenceRatio = dietEntries.length > 0 ? round2(lowConfCount / dietEntries.length) : 0;
  const hasLowConfidenceWarning =
    dietEntries.length >= 3 && lowConfidenceRatio > DEFAULT_THRESHOLDS.lowConfidenceWarnRatio;

  const bodyProgress = Math.min(1, bodyDaysSpan / bodyDaysTarget);
  const dietProgress = Math.min(1, dietDaysCount / dietDaysTarget);
  const maturityPct = Math.round(((bodyProgress + dietProgress) / 2) * 100);

  if (bodyDaysSpan < bodyDaysTarget || dietDaysCount < dietDaysTarget) {
    const needBody = Math.max(0, bodyDaysTarget - bodyDaysSpan);
    const needDiet = Math.max(0, dietDaysTarget - dietDaysCount);
    const parts: string[] = [];
    if (needBody > 0) parts.push(`體重跨度再 ${needBody} 天`);
    if (needDiet > 0) parts.push(`飲食紀錄再 ${needDiet} 天`);
    return {
      ready: false,
      bodyDaysSpan,
      bodyDaysTarget,
      dietDaysCount,
      dietDaysTarget,
      maturityPct,
      avgDailyIntakeKcal: null,
      avgBmrKcal: null,
      avgDailyCardioKcal: null,
      trueTdeeKcal: null,
      estimatedNeatKcal: null,
      lowConfidenceRatio,
      hasLowConfidenceWarning,
      explanation: `需累積 ${parts.join('、')} 後即可反推真實 TDEE 與日常活動消耗 (NEAT)。`,
    };
  }

  // Last 30 days window anchored to latest body metric
  const latestMs = new Date(sortedBody[sortedBody.length - 1].date).getTime();
  const recentBody = sortedBody.filter(
    (b) => (latestMs - new Date(b.date).getTime()) / 86400000 <= 30,
  );
  const trendStart = recentBody[0] || sortedBody[0];
  const trendEnd = recentBody[recentBody.length - 1];
  const trendDays = Math.max(
    7,
    Math.round((new Date(trendEnd.date).getTime() - new Date(trendStart.date).getTime()) / 86400000),
  );
  const dailyDeltaWeight = (trendEnd.weightKg - trendStart.weightKg) / trendDays;

  const recentDietValues = [...dietByDate.entries()]
    .filter(([d]) => {
      const diff = (latestMs - new Date(d).getTime()) / 86400000;
      return diff >= -1 && diff <= 30;
    })
    .map(([, kcal]) => kcal);
  const avgDailyIntake =
    recentDietValues.length > 0
      ? recentDietValues.reduce((a, b) => a + b, 0) / recentDietValues.length
      : [...dietByDate.values()].reduce((a, b) => a + b, 0) / dietByDate.size;

  const recentBmr = recentBody.filter((b) => b.bmrKcal > 0);
  const avgBmr = recentBmr.length
    ? recentBmr.reduce((s, b) => s + b.bmrKcal, 0) / recentBmr.length
    : latestMeasured(sortedBody, 'bmrKcal')?.bmrKcal ?? null;
  const cardioTotalRecent = cardioEntries
    .filter((c) => {
      const diff = (latestMs - new Date(c.date).getTime()) / 86400000;
      return diff >= 0 && diff <= trendDays;
    })
    .reduce((s, c) => s + c.activeKcal, 0);
  const avgDailyCardio = cardioTotalRecent / trendDays;

  const trueTdee = Math.round(avgDailyIntake - dailyDeltaWeight * 7700);
  const estimatedNeat =
    avgBmr !== null ? Math.round(trueTdee - avgBmr - avgDailyCardio) : null;

  let explanation = `真實 TDEE 約 ${trueTdee.toLocaleString()} kcal/天`;
  if (estimatedNeat === null) {
    explanation += '；尚無基礎代謝數據，無法估算日常活動消耗 (NEAT)。';
  } else if (estimatedNeat >= 350) {
    explanation += `，日常活動消耗 (NEAT) 充沛（約 ${estimatedNeat} kcal/天）。`;
  } else if (estimatedNeat >= 150) {
    explanation += `，日常活動量屬正常偏靜態（NEAT 約 ${estimatedNeat} kcal/天）。`;
  } else {
    explanation += `，NEAT 偏低（約 ${estimatedNeat} kcal/天），留意久坐或代謝適應。`;
  }

  return {
    ready: true,
    bodyDaysSpan,
    bodyDaysTarget,
    dietDaysCount,
    dietDaysTarget,
    maturityPct: 100,
    avgDailyIntakeKcal: Math.round(avgDailyIntake),
    avgBmrKcal: avgBmr !== null ? Math.round(avgBmr) : null,
    avgDailyCardioKcal: Math.round(avgDailyCardio),
    trueTdeeKcal: trueTdee,
    estimatedNeatKcal: estimatedNeat,
    lowConfidenceRatio,
    hasLowConfidenceWarning,
    explanation,
  };
}

export interface WaterWeightReasonRow {
  date: string;
  weightDeltaKg: number;
  waterPctDelta: number;
  fatDeltaKg: number;
  tags: string[];
  summary: string;
}

/**
 * Explain day-over-day weight fluctuations using prior day's sodium, carbs,
 * cardio sweat sessions, and resistance training inflammation signals.
 */
export function computeWaterWeightReasons(
  bodyMetrics: BodyMetricEntry[],
  dietEntries: DietEntry[],
  cardioEntries: CardioEntry[],
  strengthSets: StrengthSetEntry[],
): WaterWeightReasonRow[] {
  const sorted = [...bodyMetrics].sort((a, b) => a.date.localeCompare(b.date));
  const dietByDate = new Map<string, { sodium: number; carbs: number }>();
  for (const d of dietEntries) {
    const cur = dietByDate.get(d.date) || { sodium: 0, carbs: 0 };
    cur.sodium += d.sodiumMg || 0;
    cur.carbs += d.carbsG || 0;
    dietByDate.set(d.date, cur);
  }
  const cardioByDate = new Map<string, Set<string>>();
  for (const c of cardioEntries) {
    if (!cardioByDate.has(c.date)) cardioByDate.set(c.date, new Set());
    cardioByDate.get(c.date)!.add(c.activityType);
  }
  const strengthDates = new Set(strengthSets.map((s) => s.date));

  const results: WaterWeightReasonRow[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const diffDays = Math.round(
      (new Date(curr.date).getTime() - new Date(prev.date).getTime()) / 86400000,
    );
    if (diffDays !== 1) continue;

    const dw = round2(curr.weightKg - prev.weightKg);
    const dWater = round2(measuredDelta(curr, prev, 'waterPct') ?? 0);
    const dFat = round2(measuredDelta(curr, prev, 'fatMassKg') ?? 0);

    const prevDiet = dietByDate.get(prev.date);
    const prevCardio = cardioByDate.get(prev.date);
    const didStrength = strengthDates.has(prev.date);

    const tags: string[] = [];
    if (prevDiet && prevDiet.sodium >= DEFAULT_THRESHOLDS.highSodiumMg && dw > 0) {
      tags.push('高鈉水腫');
    }
    if (prevDiet && prevDiet.carbs >= DEFAULT_THRESHOLDS.highCarbG && dw > 0) {
      tags.push('高碳肝醣儲水');
    }
    if (didStrength && dw >= 0.1) {
      tags.push('重訓儲水');
    }
    if (
      prevCardio &&
      (prevCardio.has('羽球') || prevCardio.has('慢跑')) &&
      dw <= -0.3
    ) {
      tags.push('流汗脫水');
    }
    if (tags.length === 0) {
      if (dw <= -0.15 && dFat <= -0.1) {
        tags.push('真實減脂傾向');
      } else {
        tags.push('正常波動');
      }
    }

    let summary = '';
    if (tags.includes('高鈉水腫') || tags.includes('高碳肝醣儲水')) {
      summary = `推測：前一日${tags.filter((t) => t.includes('高')).join(' + ')}，多為暫時性水分非增脂。`;
    } else if (tags.includes('重訓儲水')) {
      summary = '推測：重訓後肌肉修復暫時儲水，記得正常補水。';
    } else if (tags.includes('流汗脫水')) {
      summary = '推測：前一日有氧爆汗導致暫時失水，留意電解質補充。';
    } else if (tags.includes('真實減脂傾向')) {
      summary = '體重與脂肪重同步下降，屬理想減脂趨勢。';
    } else {
      summary = '單日波動在正常生理範圍內，建議看 7 日均線。';
    }

    results.push({
      date: curr.date,
      weightDeltaKg: dw,
      waterPctDelta: dWater,
      fatDeltaKg: dFat,
      tags,
      summary,
    });
  }

  return results.reverse().slice(0, 10);
}

export interface EatingWindowSummary {
  hasData: boolean;
  daysAnalyzed: number;
  avgWindowHours: number;
  avgFastingHours: number;
  goalMetDays: number;
  lateMealDays: number;
  withinGoalAvgWeightDelta: number | null;
  lateOrWideAvgWeightDelta: number | null;
  rows: {
    date: string;
    firstMealTime: string;
    lastMealTime: string;
    windowHours: number;
    withinGoal: boolean;
    isLateMeal: boolean;
  }[];
}

/**
 * Analyze daily eating window from Diet_Log timestamps and compare next-day weight changes.
 */
export function computeEatingWindowAnalysis(
  dietEntries: DietEntry[],
  bodyMetrics: BodyMetricEntry[],
): EatingWindowSummary {
  const byDate = new Map<string, number[]>();
  const timeByDate = new Map<string, { min: number; max: number; minStr: string; maxStr: string }>();

  for (const d of dietEntries) {
    const mins = parseTimeToMinutes(d.time);
    if (mins === null) continue;
    if (!byDate.has(d.date)) byDate.set(d.date, []);
    byDate.get(d.date)!.push(mins);

    const cur = timeByDate.get(d.date);
    if (!cur) {
      timeByDate.set(d.date, { min: mins, max: mins, minStr: d.time, maxStr: d.time });
    } else {
      if (mins < cur.min) {
        cur.min = mins;
        cur.minStr = d.time;
      }
      if (mins > cur.max) {
        cur.max = mins;
        cur.maxStr = d.time;
      }
    }
  }

  if (timeByDate.size === 0) {
    return {
      hasData: false,
      daysAnalyzed: 0,
      avgWindowHours: 0,
      avgFastingHours: 0,
      goalMetDays: 0,
      lateMealDays: 0,
      withinGoalAvgWeightDelta: null,
      lateOrWideAvgWeightDelta: null,
      rows: [],
    };
  }

  const bodyByDate = new Map(bodyMetrics.map((b) => [b.date, b]));
  const withinDeltas: number[] = [];
  const lateDeltas: number[] = [];

  const rows = [...timeByDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, span]) => {
      const windowHours = round1((span.max - span.min) / 60);
      const withinGoal = windowHours <= DEFAULT_THRESHOLDS.eatingWindowGoalHours;
      const isLateMeal = span.max >= DEFAULT_THRESHOLDS.lateMealMinutes;

      const nextDate = new Date(new Date(date).getTime() + 86400000).toISOString().slice(0, 10);
      const bCurr = bodyByDate.get(date);
      const bNext = bodyByDate.get(nextDate);
      if (bCurr && bNext) {
        const dw = bNext.weightKg - bCurr.weightKg;
        if (withinGoal && !isLateMeal) withinDeltas.push(dw);
        else lateDeltas.push(dw);
      }

      return {
        date,
        firstMealTime: span.minStr,
        lastMealTime: span.maxStr,
        windowHours,
        withinGoal,
        isLateMeal,
      };
    });

  const avgWindowHours = round1(
    rows.reduce((sum, r) => sum + r.windowHours, 0) / rows.length,
  );
  const avg = (arr: number[]) =>
    arr.length ? round2(arr.reduce((a, b) => a + b, 0) / arr.length) : null;

  return {
    hasData: true,
    daysAnalyzed: rows.length,
    avgWindowHours,
    avgFastingHours: round1(Math.max(0, 24 - avgWindowHours)),
    goalMetDays: rows.filter((r) => r.withinGoal).length,
    lateMealDays: rows.filter((r) => r.isLateMeal).length,
    withinGoalAvgWeightDelta: avg(withinDeltas),
    lateOrWideAvgWeightDelta: avg(lateDeltas),
    rows: rows.slice(0, 10),
  };
}

export interface FuelingComparisonSummary {
  ready: boolean;
  pairedDaysCount: number;
  lowCarb: { count: number; avgMetersPerBeat: number | null; avgRpe: number | null; avgStrengthVol: number | null };
  highCarb: { count: number; avgMetersPerBeat: number | null; avgRpe: number | null; avgStrengthVol: number | null };
  insight: string;
}

/**
 * Compare workout performance (jogging m/beat, cardio RPE, strength volume)
 * on low-carb days (< 150g) vs fueled days (>= 150g).
 */
export function computeFuelingVsPerformance(
  dietEntries: DietEntry[],
  cardioEntries: CardioEntry[],
  strengthSets: StrengthSetEntry[],
  bodyMetrics: BodyMetricEntry[],
): FuelingComparisonSummary {
  const carbsByDate = new Map<string, number>();
  for (const d of dietEntries) {
    carbsByDate.set(d.date, (carbsByDate.get(d.date) || 0) + d.carbsG);
  }

  const aerobic = computeAerobicEfficiencySeries(cardioEntries, bodyMetrics);
  const strengthVolByDate = new Map<string, number>();
  for (const s of strengthSets) {
    strengthVolByDate.set(s.date, (strengthVolByDate.get(s.date) || 0) + s.volumeKg);
  }

  const low = { mpb: [] as number[], rpe: [] as number[], vol: [] as number[], days: new Set<string>() };
  const high = { mpb: [] as number[], rpe: [] as number[], vol: [] as number[], days: new Set<string>() };

  for (const c of cardioEntries) {
    const carb = carbsByDate.get(c.date);
    if (carb === undefined) continue;
    const bucket = carb < DEFAULT_THRESHOLDS.lowCarbCutoffG ? low : high;
    bucket.days.add(c.date);
    const ae = aerobic.find((a) => a.id === c.id);
    if (ae?.metersPerBeat !== null && ae?.metersPerBeat !== undefined) bucket.mpb.push(ae.metersPerBeat);
    if (c.rpe !== undefined && c.rpe > 0) bucket.rpe.push(c.rpe);
  }

  for (const [date, vol] of strengthVolByDate.entries()) {
    const carb = carbsByDate.get(date);
    if (carb === undefined || vol <= 0) continue;
    const bucket = carb < DEFAULT_THRESHOLDS.lowCarbCutoffG ? low : high;
    bucket.days.add(date);
    bucket.vol.push(vol);
  }

  const pairedDaysCount = low.days.size + high.days.size;
  const avg = (arr: number[]) =>
    arr.length ? round2(arr.reduce((a, b) => a + b, 0) / arr.length) : null;

  if (pairedDaysCount < 4) {
    return {
      ready: false,
      pairedDaysCount,
      lowCarb: { count: low.days.size, avgMetersPerBeat: null, avgRpe: null, avgStrengthVol: null },
      highCarb: { count: high.days.size, avgMetersPerBeat: null, avgRpe: null, avgStrengthVol: null },
      insight: `需至少累積 4 個「飲食 + 運動」重疊日才能比較低碳 vs 充足碳水表現（目前 ${pairedDaysCount} / 4 天）。`,
    };
  }

  const lowMpb = avg(low.mpb);
  const highMpb = avg(high.mpb);
  const lowVol = avg(low.vol);
  const highVol = avg(high.vol);

  let insight = '持續記錄可觀察碳水攝取對心肺與重訓輸出的影響。';
  if (lowVol !== null && highVol !== null) {
    insight =
      highVol >= lowVol
        ? `碳水充足日平均重訓量較高（${Math.round(highVol)} vs ${Math.round(lowVol)} kg）。`
        : `目前低碳日重訓量未明顯下滑（${Math.round(lowVol)} vs ${Math.round(highVol)} kg）。`;
  } else if (lowMpb !== null && highMpb !== null) {
    insight =
      highMpb >= lowMpb
        ? `碳水充足日慢跑心肺效率較佳（${highMpb} vs ${lowMpb} m/beat）。`
        : `目前低碳日慢跑心肺效率維持穩定（${lowMpb} vs ${highMpb} m/beat）。`;
  }

  return {
    ready: true,
    pairedDaysCount,
    lowCarb: {
      count: low.days.size,
      avgMetersPerBeat: lowMpb,
      avgRpe: avg(low.rpe),
      avgStrengthVol: lowVol !== null ? Math.round(lowVol) : null,
    },
    highCarb: {
      count: high.days.size,
      avgMetersPerBeat: highMpb,
      avgRpe: avg(high.rpe),
      avgStrengthVol: highVol !== null ? Math.round(highVol) : null,
    },
    insight,
  };
}

export interface MuscleRecoveryItem {
  muscle: MuscleGroup;
  lastDate: string | null;
  daysSince: number | null;
  status: '建議安排' | '恢復中' | '剛練完' | '尚無紀錄';
}

export interface TrainingFatigueSummary {
  acwrReady: boolean;
  daysSpan: number;
  targetDays: number;
  acwrMaturityPct: number;
  acuteLoad7d: number;
  chronicWeeklyAvg: number;
  acwrRatio: number | null;
  acwrStatus: '偏低' | '理想區間' | '偏高注意' | '過度訓練警示' | '資料累積中';
  pushSets7d: number;
  pullSets7d: number;
  pushPullRatio: number | null;
  pushPullAdvice: string;
  recovery: MuscleRecoveryItem[];
}

/**
 * Compute ACWR (7-day acute load / 28-day chronic weekly average),
 * Push:Pull ratio ((Chest + Shoulder) / Back), and per-muscle recovery days.
 */
export function computeTrainingFatigueAndRecovery(
  strengthSets: StrengthSetEntry[],
  cardioEntries: CardioEntry[],
  referenceDateStr?: string,
): TrainingFatigueSummary {
  const allDates = [
    ...strengthSets.map((s) => s.date),
    ...cardioEntries.map((c) => c.date),
  ].sort();

  const refStr =
    referenceDateStr ||
    (allDates.length > 0 ? allDates[allDates.length - 1] : localDateString());
  const refMs = new Date(refStr).getTime();

  const daysSpan =
    allDates.length >= 2
      ? Math.max(0, Math.round((refMs - new Date(allDates[0]).getTime()) / 86400000))
      : 0;
  const targetDays = 28;
  const acwrMaturityPct = Math.min(100, Math.round((daysSpan / targetDays) * 100));

  const loadByDate = new Map<string, number>();
  for (const c of cardioEntries) {
    const load = c.durationMin * (c.rpe || 6);
    loadByDate.set(c.date, (loadByDate.get(c.date) || 0) + load);
  }
  for (const s of strengthSets) {
    loadByDate.set(s.date, (loadByDate.get(s.date) || 0) + 10);
  }

  let acuteLoad7d = 0;
  let load28d = 0;
  for (const [date, load] of loadByDate.entries()) {
    const diff = (refMs - new Date(date).getTime()) / 86400000;
    if (diff >= 0 && diff <= 6) acuteLoad7d += load;
    if (diff >= 0 && diff <= 27) load28d += load;
  }

  const chronicWeeklyAvg = round1(load28d / 4);
  const acwrReady = daysSpan >= targetDays && chronicWeeklyAvg > 0;
  const acwrRatio = acwrReady ? round2(acuteLoad7d / chronicWeeklyAvg) : null;

  let acwrStatus: TrainingFatigueSummary['acwrStatus'] = '資料累積中';
  if (acwrRatio !== null) {
    if (acwrRatio > DEFAULT_THRESHOLDS.acwrDanger) acwrStatus = '過度訓練警示';
    else if (acwrRatio > DEFAULT_THRESHOLDS.acwrMax) acwrStatus = '偏高注意';
    else if (acwrRatio < DEFAULT_THRESHOLDS.acwrMin) acwrStatus = '偏低';
    else acwrStatus = '理想區間';
  }

  // Push:Pull ratio over last 7 days
  const recentStrength = strengthSets.filter((s) => {
    const diff = (refMs - new Date(s.date).getTime()) / 86400000;
    return diff >= 0 && diff <= 6;
  });
  const eff = calculateEffectiveSets(recentStrength);
  const pushSets7d = round1(eff['胸'] + eff['肩']);
  const pullSets7d = round1(eff['背']);
  const pushPullRatio = pullSets7d > 0 ? round2(pushSets7d / pullSets7d) : null;

  let pushPullAdvice = '尚無足夠推拉重訓紀錄。';
  if (pushSets7d > 0 && pullSets7d === 0) {
    pushPullAdvice = '近 7 天只有推的動作，建議補上划船或下拉保護肩膀。';
  } else if (pushPullRatio !== null) {
    if (pushPullRatio > DEFAULT_THRESHOLDS.pushPullMax) {
      pushPullAdvice = '推量偏高於拉量，羽球族群建議多補背部/面拉護肩。';
    } else if (pushPullRatio < DEFAULT_THRESHOLDS.pushPullMin) {
      pushPullAdvice = '拉量高於推量，對體態與肩關節穩定很友善。';
    } else {
      pushPullAdvice = '推拉比例落在理想平衡區間 (0.8–1.2)。';
    }
  }

  // Per-muscle recovery days
  const lastMuscleDate = new Map<MuscleGroup, string>();
  for (const s of strengthSets) {
    const cur = lastMuscleDate.get(s.primaryMuscle);
    if (!cur || s.date > cur) lastMuscleDate.set(s.primaryMuscle, s.date);
  }
  const recovery: MuscleRecoveryItem[] = ALL_MUSCLES.map((muscle) => {
    const lastDate = lastMuscleDate.get(muscle) || null;
    if (!lastDate) {
      return { muscle, lastDate: null, daysSince: null, status: '尚無紀錄' };
    }
    const daysSince = Math.max(
      0,
      Math.round((refMs - new Date(lastDate).getTime()) / 86400000),
    );
    const status = daysSince <= 1 ? '剛練完' : daysSince <= 3 ? '恢復中' : '建議安排';
    return { muscle, lastDate, daysSince, status };
  });

  return {
    acwrReady,
    daysSpan,
    targetDays,
    acwrMaturityPct,
    acuteLoad7d: Math.round(acuteLoad7d),
    chronicWeeklyAvg,
    acwrRatio,
    acwrStatus,
    pushSets7d,
    pullSets7d,
    pushPullRatio,
    pushPullAdvice,
    recovery,
  };
}

/**
 * Generate concise plain-language takeaway bullets for the Overview sub-tab.
 */
export function buildPlainWeeklySummary(
  bodyMetrics: BodyMetricEntry[],
  cardioEntries: CardioEntry[],
  strengthSets: StrengthSetEntry[],
  dietEntries: DietEntry[],
  targetWeightKg: number,
  targetBodyFatPct: number,
  heightCm?: number,
): string[] {
  const bullets: string[] = [];
  const recomp = computeRecompSummary(bodyMetrics, targetWeightKg, targetBodyFatPct, heightCm);
  const tdee = computeTrueTdeeInsight(bodyMetrics, dietEntries, cardioEntries);
  const fatigue = computeTrainingFatigueAndRecovery(strengthSets, cardioEntries);
  const eating = computeEatingWindowAnalysis(dietEntries, bodyMetrics);

  if (recomp.hasMultiDayTrend) {
    bullets.push(
      `體重週變化 ${recomp.weeklyWeightRateKg} kg（${recomp.weeklyWeightRatePct}%），` +
        (recomp.fatLossQualityPct !== null
          ? `減重純脂肪比例約 ${recomp.fatLossQualityPct}%。`
          : '持續追蹤可觀察減脂純度。'),
    );
  } else if (recomp.hasData) {
    bullets.push('已開始累積體組成數據，滿 7 天後自動顯示減重速率與達標預測。');
  }

  if (tdee.ready && tdee.trueTdeeKcal !== null) {
    bullets.push(`真實 TDEE 反推約 ${tdee.trueTdeeKcal.toLocaleString()} kcal/天。`);
  }

  if (fatigue.pushPullRatio !== null) {
    bullets.push(`近 7 日胸肩/背推拉比 ${fatigue.pushPullRatio}：${fatigue.pushPullAdvice}`);
  }

  if (eating.hasData) {
    bullets.push(
      `平均進食視窗 ${eating.avgWindowHours} 小時（≤10h 達標 ${eating.goalMetDays}/${eating.daysAnalyzed} 天）。`,
    );
  }

  if (bullets.length === 0) {
    bullets.push('尚未累積足夠資料，同步 Google Sheet 後將自動產生個人化週報洞察。');
  }

  return bullets.slice(0, 4);
}
