import { describe, expect, it } from 'vitest';
import {
  calculateEffectiveSets,
  calculateEstimated1RM,
  calculateNextDayDeltas,
  parseOkokRow,
} from '../types/fitness';
import { PRESET_EXERCISES } from '../data/exercises';
import { SEED_BODY_METRICS, SEED_CARDIO, SEED_STRENGTH } from '../data/seedData';
import { parseOkokCsvText } from '../services/localStore';
import {
  computeAerobicEfficiencySeries,
  computeDerivedBodySeries,
  computeRecompSummary,
  computeRelativeStrengthSeries,
  estimateHeightM,
} from '../utils/advancedMetrics';

describe('OKOK38604394 Scale Parser', () => {
  it('parses a 19-column OKOK row accurately', () => {
    const row = [
      '2026/05/13', '05:38', '92.00', '34.2', '33.9', '31.2',
      '32.2', '32.2', '63.0', '58.0', '22.0', '49.8',
      '45.8', '1741.8', '56.5', '2.8', '13.3', '60.8', '51',
    ];
    const parsed = parseOkokRow(row);
    expect(parsed).not.toBeNull();
    expect(parsed?.date).toBe('2026-05-13');
    expect(parsed?.weightKg).toBe(92);
    expect(parsed?.bodyFatPct).toBe(33.9);
    expect(parsed?.skeletalMuscleKg).toBe(32.2);
    expect(parsed?.bmrKcal).toBe(1741.8);
    expect(parsed?.bodyAge).toBe(51);
  });

  it('skips summary header rows when parsing OKOK CSV text', () => {
    const sample = `OKOK38604394 - 測量數據
性別：男\t年齡：41歲\t身高：164公分
日期\t時間\t體重(公斤)\tBMI\t脂肪率(%)\t脂肪重量(公斤)\t骨骼肌率(%)\t骨骼肌重量(公斤)\t肌肉比例(%)\t肌肉重量(公斤)\t內臟脂肪率\t水分比例(%)\t水含量(公斤)\t基礎代謝率(千卡/天)\t肥胖度(%)\t骨量(公斤)\t蛋白質(%)\t去脂體重(公斤)\t身體年齡
2026/05/13\t05:38\t92.00\t34.2\t33.9\t31.2\t32.2\t32.2\t63.0\t58.0\t22.0\t49.8\t45.8\t1741.8\t56.5\t2.8\t13.3\t60.8\t51`;
    const list = parseOkokCsvText(sample);
    expect(list).toHaveLength(1);
    expect(list[0].weightKg).toBe(92);
  });
});

describe('Strength Calculations', () => {
  it('calculates Epley estimated 1RM for weighted sets and 0 for bodyweight/timed', () => {
    expect(calculateEstimated1RM(60, 10)).toBe(80);
    expect(calculateEstimated1RM(50, 1)).toBe(50);
    expect(calculateEstimated1RM(0, 15)).toBe(0);
    expect(calculateEstimated1RM(40, 60, true)).toBe(0);
  });

  it('applies primary (+1.0) and secondary (+0.5) muscle weighting', () => {
    const sets = SEED_STRENGTH.filter((s) => s.exerciseId === 'bw_pushup');
    const eff = calculateEffectiveSets(sets);
    expect(eff['胸']).toBe(2);
    expect(eff['肩']).toBe(1);
    expect(eff['手臂']).toBe(1);
    expect(eff['核心']).toBe(1);
  });

  it('includes 45+ preset exercises covering home and gym equipment', () => {
    expect(PRESET_EXERCISES.length).toBeGreaterThanOrEqual(45);
    const equipments = new Set(PRESET_EXERCISES.map((e) => e.equipmentType));
    expect(equipments.has('徒手')).toBe(true);
    expect(equipments.has('彈力帶')).toBe(true);
    expect(equipments.has('機械式')).toBe(true);
    expect(equipments.has('自由重量')).toBe(true);
  });
});

describe('Cross Analysis', () => {
  it('computes next-day body metric deltas across activity types', () => {
    const deltas = calculateNextDayDeltas(SEED_BODY_METRICS, SEED_CARDIO, SEED_STRENGTH);
    expect(deltas.length).toBe(6);
    const badminton = deltas.find((d) => d.category === '羽球隔日');
    expect(badminton?.count).toBeGreaterThan(0);
  });
});

describe('Advanced Derived Metrics', () => {
  it('estimates height from BMI or uses manual override', () => {
    const manual = estimateHeightM(SEED_BODY_METRICS, 172);
    expect(manual).toEqual({ heightM: 1.72, source: 'manual' });

    const inferred = estimateHeightM(SEED_BODY_METRICS);
    expect(inferred.source).toBe('inferred');
    expect(inferred.heightM).toBeGreaterThan(1.6);
    expect(inferred.heightM).toBeLessThan(1.8);
  });

  it('computes FFMI, FMI, MFR, hydration %, and 7-day moving average', () => {
    const derived = computeDerivedBodySeries(SEED_BODY_METRICS, 1.72);
    expect(derived.length).toBe(SEED_BODY_METRICS.length);
    const last = derived[derived.length - 1];
    expect(last.ffmi).toBeGreaterThan(15);
    expect(last.fmi).toBeGreaterThan(5);
    expect(last.mfr).toBeGreaterThan(1);
    expect(last.hydrationPct).toBeGreaterThan(68);
    expect(last.hydrationPct).toBeLessThan(78);
    expect(last.weightMa7).toBeGreaterThan(0);
  });

  it('computes recomp summary with fat-loss quality and ETA cleanly', () => {
    const summary = computeRecompSummary(SEED_BODY_METRICS, 75, 20, 172);
    expect(summary.hasData).toBe(true);
    expect(summary.hasMultiDayTrend).toBe(true);
    expect(summary.weeklyWeightRateKg).toBeLessThan(0);
    expect(summary.fatLossQualityPct).not.toBeNull();
    expect(summary.projectedWeightAtTargetBf).toBeGreaterThan(70);
    expect(summary.etaDays).not.toBeNull();
    expect(summary.etaDate).not.toBeNull();
  });

  it('handles empty data safely without NaN or crashing', () => {
    const empty = computeRecompSummary([], 75, 20);
    expect(empty.hasData).toBe(false);
    expect(empty.hasMultiDayTrend).toBe(false);
    expect(empty.fatLossQualityPct).toBeNull();
    expect(empty.etaDays).toBeNull();
  });

  it('computes aerobic efficiency (m/beat, kcal/min, estimated METs)', () => {
    const aerobic = computeAerobicEfficiencySeries(SEED_CARDIO, SEED_BODY_METRICS);
    const jog = aerobic.find((a) => a.activityType === '慢跑' && a.distanceKm);
    expect(jog).toBeDefined();
    expect(jog?.kcalPerMin).toBeGreaterThan(0);
    expect(jog?.estimatedMets).toBeGreaterThan(4);
    expect(jog?.metersPerBeat).toBeGreaterThan(0.5);
  });

  it('computes body-weight-relative 1RM series', () => {
    const rel = computeRelativeStrengthSeries(SEED_STRENGTH, SEED_BODY_METRICS, 'mac_chest_press');
    expect(rel.length).toBeGreaterThan(0);
    expect(rel[0].relative1Rm).toBeGreaterThan(0.4);
  });
});

import { parseDietRows } from '../services/googleSheets';
import { computeNutritionCrossAnalysis } from '../utils/advancedMetrics';

describe('Diet_Log Parsing & Nutrition Cross-Analysis', () => {
  it('parses Diet_Log rows with macros, sodium, and confidence', () => {
    const rows = [
      ['d_20261228_1230', '2026-12-28', '12:30', '午餐', '雞胸肉便當（半飯）', '雞胸150g+半碗飯', '580', '42', '55', '18', '5', '3', '950', '中', 'gemini_photo', '去皮'],
    ];
    const parsed = parseDietRows(rows);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].caloriesKcal).toBe(580);
    expect(parsed[0].proteinG).toBe(42);
    expect(parsed[0].sodiumMg).toBe(950);
    expect(parsed[0].confidence).toBe('中');
    expect(parsed[0].source).toBe('gemini_photo');
  });

  it('computes daily calorie balance and protein g/kg cleanly', () => {
    const diet = parseDietRows([
      ['d_1', '2026-05-12', '12:00', '午餐', '健康餐盒', '', '650', '45', '60', '20', '', '', '1200', '中', 'gemini_photo', ''],
      ['d_2', '2026-05-12', '19:00', '晚餐', '鮭魚定食', '', '750', '40', '65', '30', '', '', '1400', '中', 'gemini_photo', ''],
    ]);
    const analysis = computeNutritionCrossAnalysis(diet, SEED_BODY_METRICS, SEED_CARDIO);
    expect(analysis).toHaveLength(1);
    expect(analysis[0].intakeKcal).toBe(1400);
    expect(analysis[0].proteinG).toBe(85);
    expect(analysis[0].sodiumMg).toBe(2600);
    expect(analysis[0].proteinPerKg).toBeGreaterThan(1);
    expect(analysis[0].estimatedBalanceKcal).toBeLessThan(0);
    expect(analysis[0].nextDayWeightDelta).not.toBeNull();
  });
});

import {
  computeEatingWindowAnalysis,
  computeFuelingVsPerformance,
  computeTrainingFatigueAndRecovery,
  computeTrueTdeeInsight,
  computeWaterWeightReasons,
} from '../utils/crossDomainInsights';

describe('Cross-Domain Insights Engines', () => {
  it('reports maturity progress when diet days are below threshold for True TDEE', () => {
    const insight = computeTrueTdeeInsight(SEED_BODY_METRICS, [], SEED_CARDIO);
    expect(insight.ready).toBe(false);
    expect(insight.maturityPct).toBeGreaterThan(0);
    expect(insight.maturityPct).toBeLessThan(100);
  });

  it('computes True TDEE, NEAT, and low-confidence warning when enough data exists', () => {
    const diet = parseDietRows([
      ['d1', '2026-05-01', '08:00', '早餐', '蛋餅', '', '1600', '90', '160', '55', '', '', '1800', '低', 'gemini_photo', ''],
      ['d2', '2026-05-02', '08:30', '早餐', '餐盒', '', '1650', '95', '170', '50', '', '', '1900', '低', 'gemini_photo', ''],
      ['d3', '2026-05-03', '09:00', '早餐', '便當', '', '1700', '100', '180', '55', '', '', '2000', '中', 'gemini_photo', ''],
      ['d4', '2026-05-04', '08:15', '早餐', '定食', '', '1550', '88', '150', '52', '', '', '1700', '高', 'gemini_photo', ''],
      ['d5', '2026-05-05', '08:00', '早餐', '雞胸', '', '1600', '110', '140', '45', '', '', '1600', '高', 'gemini_photo', ''],
      ['d6', '2026-05-06', '08:45', '早餐', '牛肉麵', '', '1750', '92', '190', '58', '', '', '2800', '低', 'gemini_photo', ''],
      ['d7', '2026-05-07', '08:20', '早餐', '沙拉', '', '1500', '90', '130', '48', '', '', '1500', '高', 'gemini_photo', ''],
    ]);
    const tdee = computeTrueTdeeInsight(SEED_BODY_METRICS, diet, SEED_CARDIO);
    expect(tdee.ready).toBe(true);
    expect(tdee.trueTdeeKcal).toBeGreaterThan(1500);
    expect(tdee.hasLowConfidenceWarning).toBe(true);
  });

  it('tags high-sodium and high-carb next-day weight jumps', () => {
    const diet = parseDietRows([
      ['ds1', '2026-05-05', '19:00', '晚餐', '火鍋', '', '2200', '80', '240', '80', '', '', '3200', '中', 'gemini_photo', ''],
    ]);
    const reasons = computeWaterWeightReasons(SEED_BODY_METRICS, diet, SEED_CARDIO, SEED_STRENGTH);
    const may6 = reasons.find((r) => r.date === '2026-05-06');
    expect(may6).toBeDefined();
    expect(may6?.tags).toContain('高鈉水腫');
    expect(may6?.tags).toContain('高碳肝醣儲水');
  });

  it('computes eating window hours and late-meal flags', () => {
    const diet = parseDietRows([
      ['e1', '2026-05-12', '10:00', '早餐', '蛋', '', '300', '20', '10', '18', '', '', '400', '高', 'manual', ''],
      ['e2', '2026-05-12', '19:30', '晚餐', '餐盒', '', '600', '40', '55', '20', '', '', '900', '中', 'gemini_photo', ''],
      ['e3', '2026-05-11', '08:00', '早餐', '豆漿', '', '200', '15', '10', '8', '', '', '100', '高', 'manual', ''],
      ['e4', '2026-05-11', '22:00', '宵夜', '鹹酥雞', '', '700', '30', '50', '40', '', '', '1500', '低', 'gemini_photo', ''],
    ]);
    const ew = computeEatingWindowAnalysis(diet, SEED_BODY_METRICS);
    expect(ew.hasData).toBe(true);
    expect(ew.goalMetDays).toBe(1);
    expect(ew.lateMealDays).toBe(1);
  });

  it('computes ACWR, push:pull ratio, and muscle recovery days', () => {
    const fatigue = computeTrainingFatigueAndRecovery(SEED_STRENGTH, SEED_CARDIO, '2026-05-13');
    expect(fatigue.recovery).toHaveLength(6);
    expect(fatigue.pushSets7d).toBeGreaterThan(0);
    expect(fatigue.pullSets7d).toBeGreaterThan(0);
    expect(fatigue.pushPullRatio).not.toBeNull();
  });

  it('guards fueling comparison when fewer than 4 paired days exist', () => {
    const fueling = computeFuelingVsPerformance([], SEED_CARDIO, SEED_STRENGTH, SEED_BODY_METRICS);
    expect(fueling.ready).toBe(false);
    expect(fueling.pairedDaysCount).toBe(0);
  });
});

import { parseWaterRows } from '../services/googleSheets';

describe('Water_Log Parsing', () => {
  it('keeps latest row per date and sorts descending', () => {
    const rows = [
      ['2026-12-28', '1500', ''],
      ['2026-12-28', '2500', '運動日補水'],
      ['2026/12/29', '1000', ''],
    ];
    const parsed = parseWaterRows(rows);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({ id: '2026-12-29', date: '2026-12-29', totalMl: 1000, notes: undefined });
    expect(parsed[1]).toEqual({ id: '2026-12-28', date: '2026-12-28', totalMl: 2500, notes: '運動日補水' });
  });
});
