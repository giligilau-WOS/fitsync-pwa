import React from 'react';
import { BAND_LEVELS, ExerciseDefinition } from '../../types/fitness';
import { SetValues, usesWeight } from '../../utils/workout';
import { Stepper } from '../Stepper';

/** Weight or band, and repetitions or seconds, of one set. */
export const SetSteppers: React.FC<{
  ex: Pick<ExerciseDefinition, 'equipmentType' | 'isTimeBased'>;
  values: SetValues;
  onChange: (values: Partial<SetValues>) => void;
}> = ({ ex, values, onChange }) => (
  <>
    {usesWeight(ex) && (
      <Stepper
        label="重量"
        unit="公斤"
        step={2.5}
        min={0}
        value={values.weightKg}
        onChange={(weightKg) => onChange({ weightKg })}
      />
    )}
    {ex.equipmentType === '彈力帶' && (
      <div role="group" aria-label="彈力帶阻力" className="grid grid-cols-5 gap-1.5">
        {BAND_LEVELS.map((level) => (
          <button
            key={level}
            aria-pressed={values.bandLevel === level}
            onClick={() => onChange({ bandLevel: level })}
            className={`min-h-[52px] rounded-2xl font-bold ${
              values.bandLevel === level ? 'bg-ink text-canvas' : 'bg-elevated'
            }`}
          >
            {level}
          </button>
        ))}
      </div>
    )}
    <Stepper
      label={ex.isTimeBased ? '秒數' : '次數'}
      unit={ex.isTimeBased ? '秒' : '下'}
      step={ex.isTimeBased ? 5 : 1}
      min={1}
      value={values.reps}
      onChange={(reps) => onChange({ reps: Math.round(reps) })}
    />
  </>
);
