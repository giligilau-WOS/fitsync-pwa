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
    const sets = SEED_STRENGTH.filter((s) => s.exerciseId === 'bw_pushup'); // 2 sets, primary: 胸, secondary: 肩, 手臂, 核心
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
    expect(deltas.length).toBe(5);
    const badminton = deltas.find((d) => d.category === '羽球隔日');
    expect(badminton?.count).toBeGreaterThan(0);
  });
});
