import {
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  StrengthSetEntry,
  latestMeasured,
  measuredDelta,
} from '../types/fitness';

export interface DerivedBodyPoint {
  date: string;
  fullDate: string;
  weightKg: number;
  fatMassKg: number;
  skeletalMuscleKg: number;
  leanBodyMassKg: number;
  bodyFatPct: number;
  ffmi: number;
  fmi: number;
  mfr: number; // Muscle-to-Fat Ratio: skeletalMuscleKg / fatMassKg
  hydrationPct: number; // waterKg / leanBodyMassKg * 100 (normal ~72-74%)
  isHydrationOutlier: boolean;
  weightMa7: number;
  fatMa7: number;
}

export interface RecompSummary {
  hasData: boolean;
  hasMultiDayTrend: boolean;
  daysSpan: number;
  heightM: number;
  heightSource: 'manual' | 'inferred' | 'missing';
  latestFfmi: number;
  latestFmi: number;
  latestMfr: number;
  latestHydrationPct: number;
  isLatestHydrationOutlier: boolean;
  weeklyWeightRateKg: number;
  weeklyWeightRatePct: number; // % of body weight per week
  fatLossQualityPct: number | null; // Δfat / Δweight * 100 when losing weight
  projectedWeightAtTargetBf: number | null;
  etaDays: number | null;
  etaDate: string | null;
  estimatedWeeklyDeficitKcal: number | null;
}

export interface AerobicEfficiencyPoint {
  id: string;
  date: string;
  shortDate: string;
  activityType: string;
  durationMin: number;
  activeKcal: number;
  avgHr?: number;
  distanceKm?: number;
  kcalPerMin: number;
  estimatedMets: number | null;
  metersPerBeat: number | null; // for running / cardio with distance & avgHr
}

export interface RelativeStrengthPoint {
  date: string;
  fullDate: string;
  estimated1Rm: number;
  relative1Rm: number | null;
  skeletalMuscleKg?: number;
  weightKg?: number;
}

/**
 * Estimate height in meters: prefer explicit user heightCm override,
 * otherwise infer median sqrt(weightKg / bmi) from body metric records.
 */
export function estimateHeightM(
  bodyMetrics: BodyMetricEntry[],
  heightCmOverride?: number,
): { heightM: number; source: 'manual' | 'inferred' | 'missing' } {
  if (heightCmOverride && heightCmOverride >= 100 && heightCmOverride <= 250) {
    return { heightM: Number((heightCmOverride / 100).toFixed(3)), source: 'manual' };
  }
  const estimates = bodyMetrics
    .filter((b) => b.weightKg > 0 && b.bmi > 0)
    .map((b) => Math.sqrt(b.weightKg / b.bmi))
    .filter((h) => Number.isFinite(h) && h >= 1.2 && h <= 2.3)
    .sort((a, b) => a - b);

  if (estimates.length === 0) {
    return { heightM: 0, source: 'missing' };
  }
  const mid = Math.floor(estimates.length / 2);
  const median =
    estimates.length % 2 === 1
      ? estimates[mid]
      : (estimates[mid - 1] + estimates[mid]) / 2;
  return { heightM: Number(median.toFixed(3)), source: 'inferred' };
}

function round1(n: number): number {
  return Number(n.toFixed(1));
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Derive FFMI, FMI, MFR, Lean Mass Hydration %, BIA outlier flag,
 * and 7-day rolling averages for every body metric row.
 */
export function computeDerivedBodySeries(
  bodyMetrics: BodyMetricEntry[],
  heightM: number,
): DerivedBodyPoint[] {
  const sorted = [...bodyMetrics].sort((a, b) => a.date.localeCompare(b.date));
  const h2 = heightM > 0 ? heightM * heightM : 0;

  return sorted.map((b, idx) => {
    const windowStart = Math.max(0, idx - 6);
    const windowSlice = sorted.slice(windowStart, idx + 1);
    const weightMa7 =
      windowSlice.reduce((sum, x) => sum + x.weightKg, 0) / windowSlice.length;
    const fatReadings = windowSlice.filter((x) => x.fatMassKg > 0);
    const fatMa7 = fatReadings.length
      ? fatReadings.reduce((sum, x) => sum + x.fatMassKg, 0) / fatReadings.length
      : 0;

    const hydrationPct =
      b.leanBodyMassKg > 0 && b.waterKg > 0
        ? round1((b.waterKg / b.leanBodyMassKg) * 100)
        : 0;

    return {
      date: b.date.slice(5),
      fullDate: b.date,
      weightKg: b.weightKg,
      fatMassKg: b.fatMassKg,
      skeletalMuscleKg: b.skeletalMuscleKg,
      leanBodyMassKg: b.leanBodyMassKg,
      bodyFatPct: b.bodyFatPct,
      ffmi: h2 > 0 && b.leanBodyMassKg > 0 ? round1(b.leanBodyMassKg / h2) : 0,
      fmi: h2 > 0 && b.fatMassKg > 0 ? round1(b.fatMassKg / h2) : 0,
      mfr: b.fatMassKg > 0 && b.skeletalMuscleKg > 0 ? round2(b.skeletalMuscleKg / b.fatMassKg) : 0,
      hydrationPct,
      isHydrationOutlier: hydrationPct > 0 && (hydrationPct < 70 || hydrationPct > 76),
      weightMa7: round2(weightMa7),
      fatMa7: round2(fatMa7),
    };
  });
}

/**
 * Compute overall body recomposition summary, weekly rate, fat-loss quality ratio,
 * projected weight at target body fat %, and estimated goal ETA.
 */
export function computeRecompSummary(
  bodyMetrics: BodyMetricEntry[],
  targetWeightKg: number,
  targetBodyFatPct: number,
  heightCmOverride?: number,
): RecompSummary {
  const { heightM, source } = estimateHeightM(bodyMetrics, heightCmOverride);
  const series = computeDerivedBodySeries(bodyMetrics, heightM);

  if (series.length === 0) {
    return {
      hasData: false,
      hasMultiDayTrend: false,
      daysSpan: 0,
      heightM,
      heightSource: source,
      latestFfmi: 0,
      latestFmi: 0,
      latestMfr: 0,
      latestHydrationPct: 0,
      isLatestHydrationOutlier: false,
      weeklyWeightRateKg: 0,
      weeklyWeightRatePct: 0,
      fatLossQualityPct: null,
      projectedWeightAtTargetBf: null,
      etaDays: null,
      etaDate: null,
      estimatedWeeklyDeficitKcal: null,
    };
  }

  const latest = series[series.length - 1];
  const first = series[0];
  const daysSpan = Math.max(
    0,
    Math.round(
      (new Date(latest.fullDate).getTime() - new Date(first.fullDate).getTime()) /
        (1000 * 60 * 60 * 24),
    ),
  );

  // Use last 30 days (or full span if shorter) for trend rate
  const latestMs = new Date(latest.fullDate).getTime();
  const windowPoints = series.filter(
    (p) => (latestMs - new Date(p.fullDate).getTime()) / (1000 * 60 * 60 * 24) <= 30,
  );
  const trendStart = windowPoints[0] || first;
  const trendDays = Math.round(
    (latestMs - new Date(trendStart.fullDate).getTime()) / (1000 * 60 * 60 * 24),
  );

  const hasMultiDayTrend = trendDays >= 7 && series.length >= 2;

  const deltaWeight = latest.weightKg - trendStart.weightKg;

  // Weight-only entries have no composition, so compare the days that do.
  const fatPoints = windowPoints.filter((p) => p.fatMassKg > 0);
  const fatStart = fatPoints[0];
  const fatEnd = fatPoints[fatPoints.length - 1];
  const fatSpanDays = fatStart
    ? (new Date(fatEnd.fullDate).getTime() - new Date(fatStart.fullDate).getTime()) / 86400000
    : 0;
  const fatSpanWeight = fatStart ? fatEnd.weightKg - fatStart.weightKg : 0;
  const latestWith = (key: 'ffmi' | 'fmi' | 'mfr' | 'hydrationPct' | 'leanBodyMassKg') =>
    [...series].reverse().find((p) => p[key] > 0) ?? latest;
  const latestLeanKg = latestWith('leanBodyMassKg').leanBodyMassKg;

  const weeklyWeightRateKg = hasMultiDayTrend
    ? round2((deltaWeight / trendDays) * 7)
    : 0;
  const weeklyWeightRatePct =
    hasMultiDayTrend && trendStart.weightKg > 0
      ? round2((weeklyWeightRateKg / trendStart.weightKg) * 100)
      : 0;

  // Fat-loss quality: ratio of fat lost to total weight lost (only meaningful when losing >= 0.3 kg)
  const fatLossQualityPct =
    fatSpanDays >= 7 && fatSpanWeight <= -0.3
      ? round1(
          Math.max(
            0,
            Math.min(120, ((fatEnd.fatMassKg - fatStart.fatMassKg) / fatSpanWeight) * 100),
          ),
        )
      : null;

  // Ideal weight if maintaining current lean body mass at target body fat %
  const projectedWeightAtTargetBf =
    latestLeanKg > 0 && targetBodyFatPct > 0 && targetBodyFatPct < 60
      ? round1(latestLeanKg / (1 - targetBodyFatPct / 100))
      : null;

  // ETA to targetWeightKg based on weeklyWeightRateKg (when moving toward goal)
  let etaDays: number | null = null;
  let etaDate: string | null = null;
  if (hasMultiDayTrend && targetWeightKg > 0 && latest.weightKg > targetWeightKg && weeklyWeightRateKg < -0.05) {
    const remainingKg = latest.weightKg - targetWeightKg;
    const dailyLoss = Math.abs(weeklyWeightRateKg) / 7;
    etaDays = Math.ceil(remainingKg / dailyLoss);
    const targetDate = new Date(latestMs + etaDays * 24 * 60 * 60 * 1000);
    etaDate = targetDate.toISOString().slice(0, 10);
  }

  // Approximate weekly energy deficit: 1 kg body weight ~ 7700 kcal
  const estimatedWeeklyDeficitKcal = hasMultiDayTrend
    ? Math.round(-weeklyWeightRateKg * 7700)
    : null;

  return {
    hasData: true,
    hasMultiDayTrend,
    daysSpan,
    heightM,
    heightSource: source,
    latestFfmi: latestWith('ffmi').ffmi,
    latestFmi: latestWith('fmi').fmi,
    latestMfr: latestWith('mfr').mfr,
    latestHydrationPct: latestWith('hydrationPct').hydrationPct,
    isLatestHydrationOutlier: latestWith('hydrationPct').isHydrationOutlier,
    weeklyWeightRateKg,
    weeklyWeightRatePct,
    fatLossQualityPct,
    projectedWeightAtTargetBf,
    etaDays,
    etaDate,
    estimatedWeeklyDeficitKcal,
  };
}

function findNearestWeightKg(bodyMetrics: BodyMetricEntry[], date: string): number {
  if (bodyMetrics.length === 0) return 0;
  const exact = bodyMetrics.find((b) => b.date === date);
  if (exact) return exact.weightKg;
  const before = bodyMetrics
    .filter((b) => b.date <= date)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (before) return before.weightKg;
  const earliest = [...bodyMetrics].sort((a, b) => a.date.localeCompare(b.date))[0];
  return earliest.weightKg;
}

/**
 * Compute cardio aerobic efficiency metrics:
 * - kcalPerMin
 * - estimatedMets = activeKcal / (weightKg * (durationMin / 60))
 * - metersPerBeat = (distanceKm * 1000 / durationMin) / avgHr
 */
export function computeAerobicEfficiencySeries(
  cardioEntries: CardioEntry[],
  bodyMetrics: BodyMetricEntry[],
): AerobicEfficiencyPoint[] {
  return [...cardioEntries]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => {
      const weightKg = findNearestWeightKg(bodyMetrics, c.date);
      const kcalPerMin = c.durationMin > 0 ? round1(c.activeKcal / c.durationMin) : 0;
      const estimatedMets =
        c.durationMin > 0 && weightKg > 0
          ? round1(c.activeKcal / (weightKg * (c.durationMin / 60)))
          : null;
      const metersPerBeat =
        c.distanceKm && c.distanceKm > 0 && c.durationMin > 0 && c.avgHr && c.avgHr > 0
          ? round2(((c.distanceKm * 1000) / c.durationMin) / c.avgHr)
          : null;

      return {
        id: c.id,
        date: c.date,
        shortDate: c.date.slice(5),
        activityType: c.activityType,
        durationMin: c.durationMin,
        activeKcal: c.activeKcal,
        avgHr: c.avgHr,
        distanceKm: c.distanceKm,
        kcalPerMin,
        estimatedMets,
        metersPerBeat,
      };
    });
}

/**
 * Compute absolute and body-weight-relative 1RM series for a given exercise.
 */
export function computeRelativeStrengthSeries(
  strengthSets: StrengthSetEntry[],
  bodyMetrics: BodyMetricEntry[],
  exerciseId: string,
): RelativeStrengthPoint[] {
  const bestByDate = new Map<string, number>();
  for (const s of strengthSets) {
    if (s.exerciseId !== exerciseId || s.estimated1Rm <= 0) continue;
    const cur = bestByDate.get(s.date) || 0;
    if (s.estimated1Rm > cur) bestByDate.set(s.date, s.estimated1Rm);
  }

  return [...bestByDate.keys()].sort().map((date) => {
    const est1Rm = bestByDate.get(date)!;
    const nearestBody =
      bodyMetrics.find((b) => b.date === date) ||
      bodyMetrics
        .filter((b) => b.date <= date)
        .sort((a, b) => b.date.localeCompare(a.date))[0] ||
      [...bodyMetrics].sort((a, b) => a.date.localeCompare(b.date))[0];
    const w = nearestBody?.weightKg;
    return {
      date: date.slice(5),
      fullDate: date,
      estimated1Rm: est1Rm,
      relative1Rm: w && w > 0 ? round2(est1Rm / w) : null,
      skeletalMuscleKg: nearestBody?.skeletalMuscleKg || undefined,
      weightKg: w,
    };
  });
}

export interface NutritionDailySummary {
  date: string;
  intakeKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sodiumMg: number;
  proteinPerKg: number | null;
  estimatedBalanceKcal: number | null; // intake - (BMR + cardio)
  nextDayWeightDelta: number | null;
  nextDayWaterPctDelta: number | null;
}

/**
 * Cross-analyze daily nutrition intake against BMR, cardio active calories,
 * body weight (protein g/kg), and next-day weight/water retention (sodium check).
 */
export function computeNutritionCrossAnalysis(
  dietEntries: DietEntry[],
  bodyMetrics: BodyMetricEntry[],
  cardioEntries: CardioEntry[],
): NutritionDailySummary[] {
  const byDate = new Map<string, { kcal: number; p: number; c: number; f: number; na: number }>();
  for (const d of dietEntries) {
    const cur = byDate.get(d.date) || { kcal: 0, p: 0, c: 0, f: 0, na: 0 };
    cur.kcal += d.caloriesKcal;
    cur.p += d.proteinG;
    cur.c += d.carbsG;
    cur.f += d.fatG;
    cur.na += d.sodiumMg || 0;
    byDate.set(d.date, cur);
  }

  const cardioByDate = new Map<string, number>();
  for (const c of cardioEntries) {
    cardioByDate.set(c.date, (cardioByDate.get(c.date) || 0) + c.activeKcal);
  }

  const sortedBody = [...bodyMetrics].sort((a, b) => a.date.localeCompare(b.date));
  const bodyByDate = new Map(bodyMetrics.map((b) => [b.date, b]));

  return [...byDate.keys()]
    .sort((a, b) => b.localeCompare(a))
    .map((date) => {
      const vals = byDate.get(date)!;
      const body =
        bodyByDate.get(date) ||
        bodyMetrics
          .filter((b) => b.date <= date)
          .sort((a, b) => b.date.localeCompare(a.date))[0];
      const weightKg = body?.weightKg || 0;
      const bmr =
        latestMeasured(
          sortedBody.filter((b) => b.date <= date),
          'bmrKcal',
        )?.bmrKcal || 0;
      const cardioKcal = cardioByDate.get(date) || 0;

      const nextDate = new Date(new Date(date).getTime() + 86400000).toISOString().slice(0, 10);
      const currExact = bodyByDate.get(date);
      const nextExact = bodyByDate.get(nextDate);
      const waterDelta =
        currExact && nextExact ? measuredDelta(nextExact, currExact, 'waterPct') : null;

      return {
        date,
        intakeKcal: Math.round(vals.kcal),
        proteinG: round1(vals.p),
        carbsG: round1(vals.c),
        fatG: round1(vals.f),
        sodiumMg: Math.round(vals.na),
        proteinPerKg: weightKg > 0 ? round2(vals.p / weightKg) : null,
        estimatedBalanceKcal: bmr > 0 ? Math.round(vals.kcal - (bmr + cardioKcal)) : null,
        nextDayWeightDelta:
          currExact && nextExact ? round2(nextExact.weightKg - currExact.weightKg) : null,
        nextDayWaterPctDelta:
          waterDelta !== null ? round2(waterDelta) : null,
      };
    });
}
