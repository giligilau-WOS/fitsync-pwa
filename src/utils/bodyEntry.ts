import { BodyMetricEntry } from '../types/fitness';

type TypedValues = Pick<
  BodyMetricEntry,
  'date' | 'time' | 'weightKg' | 'bodyFatPct' | 'skeletalMuscleKg' | 'waterPct' | 'bmrKcal'
>;

/**
 * Weigh-in from the values typed in the form. 0 = not measured. Other readings are kept from
 * `base` (the record being edited), and values that follow from the typed ones are recomputed
 * only when those changed, so the scale's own rounding survives an unrelated edit.
 */
export function buildBodyEntry(
  typed: TypedValues,
  heightM: number,
  base?: BodyMetricEntry,
): BodyMetricEntry {
  const round1 = (n: number) => Number(n.toFixed(1));
  const w = typed.weightKg;
  const changed = (...keys: (keyof TypedValues)[]) =>
    !base || keys.some((key) => typed[key] !== base[key]);
  const pick = (isChanged: boolean, value: number, key: keyof BodyMetricEntry) =>
    isChanged ? round1(value) : (base![key] as number);

  const weightChanged = changed('weightKg');
  const fatChanged = changed('weightKg', 'bodyFatPct');
  const fatMassKg = pick(fatChanged, (w * typed.bodyFatPct) / 100, 'fatMassKg');
  const newBmi =
    base && base.bmi > 0
      ? (base.bmi * w) / base.weightKg
      : heightM > 0
        ? w / (heightM * heightM)
        : 0;

  return {
    muscleRatioPct: 0,
    muscleMassKg: 0,
    visceralFat: 0,
    obesityPct: 0,
    boneMassKg: 0,
    proteinPct: 0,
    bodyAge: 0,
    ...base,
    ...typed,
    id: `body_${typed.date}_${typed.time.replace(':', '')}`,
    bmi: pick(weightChanged, newBmi, 'bmi'),
    fatMassKg,
    leanBodyMassKg: pick(fatChanged, typed.bodyFatPct > 0 ? w - fatMassKg : 0, 'leanBodyMassKg'),
    skeletalMusclePct: pick(
      changed('weightKg', 'skeletalMuscleKg'),
      (typed.skeletalMuscleKg / w) * 100,
      'skeletalMusclePct',
    ),
    waterKg: pick(changed('weightKg', 'waterPct'), (w * typed.waterPct) / 100, 'waterKg'),
  };
}
