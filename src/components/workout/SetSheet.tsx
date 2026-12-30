import React, { useState } from 'react';
import { StrengthSetEntry, calculateEstimated1RM } from '../../types/fitness';
import { SetValues, setVolume, shortName } from '../../utils/workout';
import { Sheet } from '../Sheet';
import { SetSteppers } from './SetSteppers';

/** Corrects or deletes one set of a saved workout. */
export const SetSheet: React.FC<{
  set: StrengthSetEntry;
  onSave: (after: StrengthSetEntry) => void;
  onDelete: () => void;
  onClose: () => void;
}> = ({ set, onSave, onDelete, onClose }) => {
  const [values, setValues] = useState<SetValues>({
    weightKg: set.weightKg,
    bandLevel: set.bandLevel ?? '中',
    reps: set.reps,
  });
  const save = () =>
    onSave({
      ...set,
      weightKg: values.weightKg,
      bandLevel: set.equipmentType === '彈力帶' ? values.bandLevel : set.bandLevel,
      reps: values.reps,
      estimated1Rm: calculateEstimated1RM(values.weightKg, values.reps, set.isTimeBased),
      volumeKg: setVolume(set, values),
    });
  return (
    <Sheet
      title={`${shortName(set.exerciseName)}第 ${set.setNumber} 組`}
      onClose={onClose}
      action={{ label: '改好了', onClick: save }}
    >
      <div className="grid gap-2.5 pt-1">
        <SetSteppers ex={set} values={values} onChange={(v) => setValues({ ...values, ...v })} />
        <button type="button" onClick={onDelete} className="min-h-[48px] font-bold text-alert">
          刪除這一組
        </button>
      </div>
    </Sheet>
  );
};
