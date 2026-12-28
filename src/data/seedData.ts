import {
  BodyMetricEntry,
  CardioEntry,
  StrengthSetEntry,
  calculateEstimated1RM,
} from '../types/fitness';

/**
 * Anonymous synthetic demo data matching the OKOK38604394 19-column format.
 * Real personal data should be imported locally via CSV or synced from your private Google Sheet.
 */
export const SEED_BODY_METRICS: BodyMetricEntry[] = [
  { id: 'b_2026-04-21', date: '2026-04-21', time: '06:30', weightKg: 82.40, bmi: 27.9, bodyFatPct: 26.8, fatMassKg: 22.1, skeletalMusclePct: 36.2, skeletalMuscleKg: 29.8, muscleRatioPct: 68.5, muscleMassKg: 56.4, visceralFat: 13.0, waterPct: 53.2, waterKg: 43.8, bmrKcal: 1685.0, obesityPct: 26.8, boneMassKg: 2.9, proteinPct: 14.5, leanBodyMassKg: 60.3, bodyAge: 36 },
  { id: 'b_2026-04-22', date: '2026-04-22', time: '06:35', weightKg: 82.00, bmi: 27.7, bodyFatPct: 26.6, fatMassKg: 21.8, skeletalMusclePct: 36.4, skeletalMuscleKg: 29.9, muscleRatioPct: 68.7, muscleMassKg: 56.3, visceralFat: 13.0, waterPct: 53.4, waterKg: 43.8, bmrKcal: 1682.0, obesityPct: 26.2, boneMassKg: 2.9, proteinPct: 14.6, leanBodyMassKg: 60.2, bodyAge: 36 },
  { id: 'b_2026-04-23', date: '2026-04-23', time: '06:28', weightKg: 82.25, bmi: 27.8, bodyFatPct: 26.7, fatMassKg: 22.0, skeletalMusclePct: 36.3, skeletalMuscleKg: 29.9, muscleRatioPct: 68.6, muscleMassKg: 56.4, visceralFat: 13.0, waterPct: 53.3, waterKg: 43.8, bmrKcal: 1684.0, obesityPct: 26.5, boneMassKg: 2.9, proteinPct: 14.5, leanBodyMassKg: 60.3, bodyAge: 36 },
  { id: 'b_2026-04-24', date: '2026-04-24', time: '06:32', weightKg: 81.90, bmi: 27.7, bodyFatPct: 26.5, fatMassKg: 21.7, skeletalMusclePct: 36.5, skeletalMuscleKg: 29.9, muscleRatioPct: 68.8, muscleMassKg: 56.3, visceralFat: 13.0, waterPct: 53.4, waterKg: 43.7, bmrKcal: 1681.0, obesityPct: 26.0, boneMassKg: 2.9, proteinPct: 14.6, leanBodyMassKg: 60.2, bodyAge: 35 },
  { id: 'b_2026-04-25', date: '2026-04-25', time: '06:40', weightKg: 81.80, bmi: 27.7, bodyFatPct: 26.5, fatMassKg: 21.7, skeletalMusclePct: 36.6, skeletalMuscleKg: 30.0, muscleRatioPct: 68.8, muscleMassKg: 56.3, visceralFat: 12.5, waterPct: 53.5, waterKg: 43.8, bmrKcal: 1680.0, obesityPct: 25.8, boneMassKg: 2.9, proteinPct: 14.6, leanBodyMassKg: 60.1, bodyAge: 35 },
  { id: 'b_2026-04-26', date: '2026-04-26', time: '06:36', weightKg: 82.10, bmi: 27.8, bodyFatPct: 26.6, fatMassKg: 21.8, skeletalMusclePct: 36.5, skeletalMuscleKg: 30.0, muscleRatioPct: 68.7, muscleMassKg: 56.4, visceralFat: 12.5, waterPct: 53.4, waterKg: 43.8, bmrKcal: 1682.5, obesityPct: 26.3, boneMassKg: 2.9, proteinPct: 14.6, leanBodyMassKg: 60.3, bodyAge: 35 },
  { id: 'b_2026-04-27', date: '2026-04-27', time: '06:25', weightKg: 82.05, bmi: 27.7, bodyFatPct: 26.6, fatMassKg: 21.8, skeletalMusclePct: 36.5, skeletalMuscleKg: 30.0, muscleRatioPct: 68.7, muscleMassKg: 56.4, visceralFat: 12.5, waterPct: 53.4, waterKg: 43.8, bmrKcal: 1682.0, obesityPct: 26.2, boneMassKg: 2.9, proteinPct: 14.6, leanBodyMassKg: 60.2, bodyAge: 35 },
  { id: 'b_2026-04-28', date: '2026-04-28', time: '06:30', weightKg: 81.95, bmi: 27.7, bodyFatPct: 26.5, fatMassKg: 21.7, skeletalMusclePct: 36.6, skeletalMuscleKg: 30.0, muscleRatioPct: 68.8, muscleMassKg: 56.4, visceralFat: 12.5, waterPct: 53.5, waterKg: 43.8, bmrKcal: 1681.5, obesityPct: 26.1, boneMassKg: 2.9, proteinPct: 14.6, leanBodyMassKg: 60.2, bodyAge: 35 },
  { id: 'b_2026-04-29', date: '2026-04-29', time: '06:33', weightKg: 81.50, bmi: 27.6, bodyFatPct: 26.3, fatMassKg: 21.4, skeletalMusclePct: 36.8, skeletalMuscleKg: 30.0, muscleRatioPct: 69.0, muscleMassKg: 56.2, visceralFat: 12.5, waterPct: 53.7, waterKg: 43.8, bmrKcal: 1678.0, obesityPct: 25.4, boneMassKg: 2.9, proteinPct: 14.7, leanBodyMassKg: 60.1, bodyAge: 35 },
  { id: 'b_2026-04-30', date: '2026-04-30', time: '06:29', weightKg: 81.30, bmi: 27.5, bodyFatPct: 26.2, fatMassKg: 21.3, skeletalMusclePct: 36.9, skeletalMuscleKg: 30.0, muscleRatioPct: 69.1, muscleMassKg: 56.2, visceralFat: 12.5, waterPct: 53.8, waterKg: 43.7, bmrKcal: 1676.0, obesityPct: 25.1, boneMassKg: 2.9, proteinPct: 14.7, leanBodyMassKg: 60.0, bodyAge: 35 },
  { id: 'b_2026-05-01', date: '2026-05-01', time: '06:38', weightKg: 81.45, bmi: 27.5, bodyFatPct: 26.3, fatMassKg: 21.4, skeletalMusclePct: 36.8, skeletalMuscleKg: 30.0, muscleRatioPct: 69.0, muscleMassKg: 56.2, visceralFat: 12.5, waterPct: 53.7, waterKg: 43.7, bmrKcal: 1677.5, obesityPct: 25.3, boneMassKg: 2.9, proteinPct: 14.7, leanBodyMassKg: 60.0, bodyAge: 35 },
  { id: 'b_2026-05-04', date: '2026-05-04', time: '06:34', weightKg: 81.65, bmi: 27.6, bodyFatPct: 26.3, fatMassKg: 21.5, skeletalMusclePct: 36.8, skeletalMuscleKg: 30.0, muscleRatioPct: 69.0, muscleMassKg: 56.3, visceralFat: 12.5, waterPct: 53.6, waterKg: 43.8, bmrKcal: 1679.0, obesityPct: 25.6, boneMassKg: 2.9, proteinPct: 14.7, leanBodyMassKg: 60.2, bodyAge: 35 },
  { id: 'b_2026-05-05', date: '2026-05-05', time: '06:31', weightKg: 81.20, bmi: 27.5, bodyFatPct: 26.1, fatMassKg: 21.2, skeletalMusclePct: 37.0, skeletalMuscleKg: 30.1, muscleRatioPct: 69.2, muscleMassKg: 56.2, visceralFat: 12.0, waterPct: 53.8, waterKg: 43.7, bmrKcal: 1675.5, obesityPct: 24.9, boneMassKg: 2.9, proteinPct: 14.8, leanBodyMassKg: 60.0, bodyAge: 35 },
  { id: 'b_2026-05-06', date: '2026-05-06', time: '06:42', weightKg: 81.40, bmi: 27.5, bodyFatPct: 26.2, fatMassKg: 21.3, skeletalMusclePct: 37.0, skeletalMuscleKg: 30.1, muscleRatioPct: 69.1, muscleMassKg: 56.2, visceralFat: 12.0, waterPct: 53.8, waterKg: 43.8, bmrKcal: 1677.0, obesityPct: 25.2, boneMassKg: 2.9, proteinPct: 14.8, leanBodyMassKg: 60.1, bodyAge: 35 },
  { id: 'b_2026-05-07', date: '2026-05-07', time: '06:28', weightKg: 81.10, bmi: 27.4, bodyFatPct: 26.0, fatMassKg: 21.1, skeletalMusclePct: 37.1, skeletalMuscleKg: 30.1, muscleRatioPct: 69.3, muscleMassKg: 56.2, visceralFat: 12.0, waterPct: 53.9, waterKg: 43.7, bmrKcal: 1674.5, obesityPct: 24.8, boneMassKg: 2.9, proteinPct: 14.8, leanBodyMassKg: 60.0, bodyAge: 34 },
  { id: 'b_2026-05-08', date: '2026-05-08', time: '06:35', weightKg: 81.00, bmi: 27.4, bodyFatPct: 26.0, fatMassKg: 21.1, skeletalMusclePct: 37.2, skeletalMuscleKg: 30.1, muscleRatioPct: 69.3, muscleMassKg: 56.1, visceralFat: 12.0, waterPct: 54.0, waterKg: 43.7, bmrKcal: 1674.0, obesityPct: 24.6, boneMassKg: 2.9, proteinPct: 14.8, leanBodyMassKg: 59.9, bodyAge: 34 },
  { id: 'b_2026-05-09', date: '2026-05-09', time: '06:22', weightKg: 80.95, bmi: 27.4, bodyFatPct: 25.9, fatMassKg: 21.0, skeletalMusclePct: 37.2, skeletalMuscleKg: 30.1, muscleRatioPct: 69.4, muscleMassKg: 56.2, visceralFat: 12.0, waterPct: 54.0, waterKg: 43.7, bmrKcal: 1673.5, obesityPct: 24.5, boneMassKg: 2.9, proteinPct: 14.8, leanBodyMassKg: 60.0, bodyAge: 34 },
  { id: 'b_2026-05-10', date: '2026-05-10', time: '06:39', weightKg: 80.80, bmi: 27.3, bodyFatPct: 25.8, fatMassKg: 20.8, skeletalMusclePct: 37.3, skeletalMuscleKg: 30.1, muscleRatioPct: 69.5, muscleMassKg: 56.2, visceralFat: 12.0, waterPct: 54.1, waterKg: 43.7, bmrKcal: 1672.5, obesityPct: 24.3, boneMassKg: 2.9, proteinPct: 14.9, leanBodyMassKg: 60.0, bodyAge: 34 },
  { id: 'b_2026-05-11', date: '2026-05-11', time: '06:33', weightKg: 80.75, bmi: 27.3, bodyFatPct: 25.8, fatMassKg: 20.8, skeletalMusclePct: 37.3, skeletalMuscleKg: 30.1, muscleRatioPct: 69.5, muscleMassKg: 56.1, visceralFat: 12.0, waterPct: 54.1, waterKg: 43.7, bmrKcal: 1672.0, obesityPct: 24.2, boneMassKg: 2.9, proteinPct: 14.9, leanBodyMassKg: 59.9, bodyAge: 34 },
  { id: 'b_2026-05-12', date: '2026-05-12', time: '06:30', weightKg: 80.50, bmi: 27.2, bodyFatPct: 25.6, fatMassKg: 20.6, skeletalMusclePct: 37.5, skeletalMuscleKg: 30.2, muscleRatioPct: 69.7, muscleMassKg: 56.1, visceralFat: 12.0, waterPct: 54.3, waterKg: 43.7, bmrKcal: 1670.5, obesityPct: 23.8, boneMassKg: 2.9, proteinPct: 15.0, leanBodyMassKg: 59.9, bodyAge: 34 },
  { id: 'b_2026-05-13', date: '2026-05-13', time: '06:28', weightKg: 80.30, bmi: 27.2, bodyFatPct: 25.5, fatMassKg: 20.5, skeletalMusclePct: 37.6, skeletalMuscleKg: 30.2, muscleRatioPct: 69.8, muscleMassKg: 56.1, visceralFat: 12.0, waterPct: 54.4, waterKg: 43.7, bmrKcal: 1669.0, obesityPct: 23.5, boneMassKg: 2.9, proteinPct: 15.0, leanBodyMassKg: 59.8, bodyAge: 34 },
];

export const SEED_CARDIO: CardioEntry[] = [
  { id: 'c_1', date: '2026-04-21', time: '19:30', activityType: '羽球', durationMin: 90, activeKcal: 650, totalKcal: 790, avgHr: 145, maxHr: 172, source: 'gemini_ocr', notes: '雙打 6 場（範例）' },
  { id: 'c_2', date: '2026-04-23', time: '20:00', activityType: '慢跑', durationMin: 35, activeKcal: 340, totalKcal: 400, avgHr: 147, maxHr: 163, distanceKm: 4.8, avgPace: "7'17\"", source: 'gemini_ocr' },
  { id: 'c_3', date: '2026-04-28', time: '19:15', activityType: '羽球', durationMin: 100, activeKcal: 710, totalKcal: 850, avgHr: 148, maxHr: 174, source: 'gemini_ocr', notes: '高強度局（範例）' },
  { id: 'c_4', date: '2026-04-29', time: '18:30', activityType: '橢圓機', durationMin: 30, activeKcal: 280, totalKcal: 330, avgHr: 134, source: 'manual' },
  { id: 'c_5', date: '2026-05-04', time: '19:30', activityType: '慢跑', durationMin: 40, activeKcal: 390, totalKcal: 460, avgHr: 144, distanceKm: 5.5, avgPace: "7'16\"", source: 'gemini_ocr' },
  { id: 'c_6', date: '2026-05-06', time: '19:00', activityType: '室內健身車', durationMin: 35, activeKcal: 300, totalKcal: 360, avgHr: 136, distanceKm: 14.2, source: 'manual' },
  { id: 'c_7', date: '2026-05-09', time: '19:45', activityType: '羽球', durationMin: 95, activeKcal: 690, totalKcal: 830, avgHr: 146, maxHr: 173, source: 'gemini_ocr' },
  { id: 'c_8', date: '2026-05-11', time: '18:45', activityType: '慢跑', durationMin: 42, activeKcal: 420, totalKcal: 495, avgHr: 143, distanceKm: 6.0, avgPace: "7'00\"", source: 'gemini_ocr' },
  { id: 'c_9', date: '2026-05-12', time: '20:10', activityType: '橢圓機', durationMin: 25, activeKcal: 235, totalKcal: 280, avgHr: 131, source: 'manual' },
];

function mkSet(
  id: string,
  sessionId: string,
  date: string,
  scene: '居家' | '健身房',
  equipmentType: '徒手' | '彈力帶' | '機械式' | '自由重量',
  exerciseId: string,
  exerciseName: string,
  primaryMuscle: '胸' | '背' | '腿' | '肩' | '手臂' | '核心',
  secondaryMuscles: ('胸' | '背' | '腿' | '肩' | '手臂' | '核心')[],
  setNumber: number,
  weightKg: number,
  reps: number,
  bandLevel?: '極輕' | '輕' | '中' | '重' | '特重',
  isTimeBased = false,
): StrengthSetEntry {
  return {
    id,
    sessionId,
    date,
    scene,
    equipmentType,
    exerciseId,
    exerciseName,
    primaryMuscle,
    secondaryMuscles,
    setNumber,
    weightKg,
    bandLevel,
    reps,
    isTimeBased,
    estimated1Rm: calculateEstimated1RM(weightKg, reps, isTimeBased),
    volumeKg: isTimeBased ? 0 : Number((weightKg * reps).toFixed(1)),
  };
}

export const SEED_STRENGTH: StrengthSetEntry[] = [
  // Session 1: 2026-04-22 Gym
  mkSet('s1_1', 'ses_1', '2026-04-22', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 1, 40, 12),
  mkSet('s1_2', 'ses_1', '2026-04-22', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 2, 45, 10),
  mkSet('s1_3', 'ses_1', '2026-04-22', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 3, 45, 10),
  mkSet('s1_4', 'ses_1', '2026-04-22', '健身房', '機械式', 'mac_lat_pulldown', '滑輪下拉 (Lat Pulldown)', '背', ['手臂'], 1, 40, 12),
  mkSet('s1_5', 'ses_1', '2026-04-22', '健身房', '機械式', 'mac_lat_pulldown', '滑輪下拉 (Lat Pulldown)', '背', ['手臂'], 2, 45, 10),
  mkSet('s1_6', 'ses_1', '2026-04-22', '健身房', '機械式', 'mac_leg_press', '腿推機 (Leg Press)', '腿', [], 1, 80, 12),
  mkSet('s1_7', 'ses_1', '2026-04-22', '健身房', '機械式', 'mac_leg_press', '腿推機 (Leg Press)', '腿', [], 2, 90, 12),

  // Session 2: 2026-04-25 Home (Bodyweight + Band)
  mkSet('s2_1', 'ses_2', '2026-04-25', '居家', '徒手', 'bw_pushup', '標準伏地挺身', '胸', ['肩', '手臂', '核心'], 1, 0, 12),
  mkSet('s2_2', 'ses_2', '2026-04-25', '居家', '徒手', 'bw_pushup', '標準伏地挺身', '胸', ['肩', '手臂', '核心'], 2, 0, 12),
  mkSet('s2_3', 'ses_2', '2026-04-25', '居家', '彈力帶', 'band_row', '彈力帶坐姿划船', '背', ['手臂', '肩'], 1, 0, 15, '中'),
  mkSet('s2_4', 'ses_2', '2026-04-25', '居家', '彈力帶', 'band_row', '彈力帶坐姿划船', '背', ['手臂', '肩'], 2, 0, 15, '重'),
  mkSet('s2_5', 'ses_2', '2026-04-25', '居家', '徒手', 'bw_plank', '棒式核心支撐 (Plank)', '核心', ['肩'], 1, 0, 45, undefined, true),
  mkSet('s2_6', 'ses_2', '2026-04-25', '居家', '徒手', 'bw_plank', '棒式核心支撐 (Plank)', '核心', ['肩'], 2, 0, 45, undefined, true),

  // Session 3: 2026-04-30 Gym (Progress!)
  mkSet('s3_1', 'ses_3', '2026-04-30', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 1, 45, 12),
  mkSet('s3_2', 'ses_3', '2026-04-30', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 2, 47.5, 10),
  mkSet('s3_3', 'ses_3', '2026-04-30', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 3, 50, 8),
  mkSet('s3_4', 'ses_3', '2026-04-30', '健身房', '機械式', 'mac_lat_pulldown', '滑輪下拉 (Lat Pulldown)', '背', ['手臂'], 1, 45, 12),
  mkSet('s3_5', 'ses_3', '2026-04-30', '健身房', '機械式', 'mac_lat_pulldown', '滑輪下拉 (Lat Pulldown)', '背', ['手臂'], 2, 50, 10),
  mkSet('s3_6', 'ses_3', '2026-04-30', '健身房', '機械式', 'mac_leg_press', '腿推機 (Leg Press)', '腿', [], 1, 90, 12),
  mkSet('s3_7', 'ses_3', '2026-04-30', '健身房', '機械式', 'mac_leg_press', '腿推機 (Leg Press)', '腿', [], 2, 100, 10),

  // Session 4: 2026-05-07 Gym
  mkSet('s4_1', 'ses_4', '2026-05-07', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 1, 50, 10),
  mkSet('s4_2', 'ses_4', '2026-05-07', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 2, 52.5, 8),
  mkSet('s4_3', 'ses_4', '2026-05-07', '健身房', '機械式', 'mac_lat_pulldown', '滑輪下拉 (Lat Pulldown)', '背', ['手臂'], 1, 50, 10),
  mkSet('s4_4', 'ses_4', '2026-05-07', '健身房', '機械式', 'mac_lat_pulldown', '滑輪下拉 (Lat Pulldown)', '背', ['手臂'], 2, 52.5, 8),
  mkSet('s4_5', 'ses_4', '2026-05-07', '健身房', '機械式', 'mac_seated_row', '坐姿划船機 (Seated Row)', '背', ['手臂', '肩'], 1, 45, 12),
  mkSet('s4_6', 'ses_4', '2026-05-07', '健身房', '機械式', 'mac_seated_row', '坐姿划船機 (Seated Row)', '背', ['手臂', '肩'], 2, 45, 12),
  mkSet('s4_7', 'ses_4', '2026-05-07', '健身房', '機械式', 'mac_shoulder_press', '坐姿肩推機', '肩', ['手臂'], 1, 25, 12),
  mkSet('s4_8', 'ses_4', '2026-05-07', '健身房', '機械式', 'mac_shoulder_press', '坐姿肩推機', '肩', ['手臂'], 2, 30, 10),

  // Session 5: 2026-05-10 Home (Band + BW)
  mkSet('s5_1', 'ses_5', '2026-05-10', '居家', '彈力帶', 'band_chest_press', '彈力帶胸推', '胸', ['肩', '手臂'], 1, 0, 15, '中'),
  mkSet('s5_2', 'ses_5', '2026-05-10', '居家', '彈力帶', 'band_chest_press', '彈力帶胸推', '胸', ['肩', '手臂'], 2, 0, 15, '重'),
  mkSet('s5_3', 'ses_5', '2026-05-10', '居家', '彈力帶', 'band_face_pull', '彈力帶面拉 (Face Pull)', '肩', ['背'], 1, 0, 15, '輕'),
  mkSet('s5_4', 'ses_5', '2026-05-10', '居家', '彈力帶', 'band_face_pull', '彈力帶面拉 (Face Pull)', '肩', ['背'], 2, 0, 15, '中'),
  mkSet('s5_5', 'ses_5', '2026-05-10', '居家', '徒手', 'bw_squat', '徒手深蹲', '腿', ['核心'], 1, 0, 20),
  mkSet('s5_6', 'ses_5', '2026-05-10', '居家', '徒手', 'bw_squat', '徒手深蹲', '腿', ['核心'], 2, 0, 20),
  mkSet('s5_7', 'ses_5', '2026-05-10', '居家', '徒手', 'bw_plank', '棒式核心支撐 (Plank)', '核心', ['肩'], 1, 0, 60, undefined, true),
  mkSet('s5_8', 'ses_5', '2026-05-10', '居家', '徒手', 'bw_plank', '棒式核心支撐 (Plank)', '核心', ['肩'], 2, 0, 60, undefined, true),

  // Session 6: 2026-05-12 Gym (New PRs!)
  mkSet('s6_1', 'ses_6', '2026-05-12', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 1, 50, 10),
  mkSet('s6_2', 'ses_6', '2026-05-12', '健身房', '機械式', 'mac_chest_press', '坐姿胸推機 (Chest Press)', '胸', ['肩', '手臂'], 2, 55, 8),
  mkSet('s6_3', 'ses_6', '2026-05-12', '健身房', '機械式', 'mac_lat_pulldown', '滑輪下拉 (Lat Pulldown)', '背', ['手臂'], 1, 50, 12),
  mkSet('s6_4', 'ses_6', '2026-05-12', '健身房', '機械式', 'mac_lat_pulldown', '滑輪下拉 (Lat Pulldown)', '背', ['手臂'], 2, 55, 9),
  mkSet('s6_5', 'ses_6', '2026-05-12', '健身房', '機械式', 'mac_leg_press', '腿推機 (Leg Press)', '腿', [], 1, 100, 12),
  mkSet('s6_6', 'ses_6', '2026-05-12', '健身房', '機械式', 'mac_leg_press', '腿推機 (Leg Press)', '腿', [], 2, 110, 10),
  mkSet('s6_7', 'ses_6', '2026-05-12', '健身房', '機械式', 'mac_tricep_pushdown', 'Cable 繩索三頭下壓', '手臂', [], 1, 20, 12),
  mkSet('s6_8', 'ses_6', '2026-05-12', '健身房', '機械式', 'mac_tricep_pushdown', 'Cable 繩索三頭下壓', '手臂', [], 2, 22.5, 10),
];
