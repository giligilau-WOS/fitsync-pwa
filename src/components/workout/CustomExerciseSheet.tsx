import React, { useState } from 'react';
import {
  ALL_EQUIPMENTS,
  ALL_MUSCLES,
  EquipmentType,
  ExerciseDefinition,
  MuscleGroup,
  WorkoutScene,
} from '../../types/fitness';
import { Chips, Field, FieldError, INPUT_CLASS, Sheet } from '../Sheet';

const SCENES: WorkoutScene[] = ['居家', '健身房'];

/** Adds an exercise the library does not have. */
export const CustomExerciseSheet: React.FC<{
  scene: WorkoutScene;
  taken: string[];
  onCreate: (ex: ExerciseDefinition) => void;
  onClose: () => void;
}> = ({ scene: initialScene, taken, onCreate, onClose }) => {
  const [name, setName] = useState('');
  const [scene, setScene] = useState(initialScene);
  const [equipment, setEquipment] = useState<EquipmentType>(
    initialScene === '健身房' ? '機械式' : '徒手',
  );
  const [primary, setPrimary] = useState<MuscleGroup>('胸');
  const [secondary, setSecondary] = useState<MuscleGroup[]>([]);
  const [timed, setTimed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('請填動作名稱。');
    if (taken.includes(trimmed)) return setError('已經有這個動作了，回清單就能選。');
    onCreate({
      id: `custom_${Date.now()}`,
      name: trimmed,
      scene: [scene],
      equipmentType: equipment,
      primaryMuscle: primary,
      secondaryMuscles: secondary.filter((m) => m !== primary),
      isTimeBased: timed,
      defaultReps: timed ? 45 : 12,
      defaultSets: 3,
      isCustom: true,
    });
  };

  return (
    <Sheet title="新增動作" onClose={onClose} action={{ label: '加進清單', onClick: submit }}>
      <Field label="動作名稱">
        <input
          value={name}
          placeholder="例如：壺鈴擺盪"
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          className={INPUT_CLASS}
        />
      </Field>
      <FieldError text={error} />
      <p className="mb-1.5 mt-4 text-sm font-semibold">在哪裡做</p>
      <Chips label="在哪裡做" options={SCENES} value={scene} onChange={setScene} />
      <p className="mb-1.5 mt-4 text-sm font-semibold">器材</p>
      <Chips label="器材" options={ALL_EQUIPMENTS} value={equipment} onChange={setEquipment} />
      <p className="mb-1.5 mt-4 text-sm font-semibold">主要練哪裡</p>
      <Chips label="主要練哪裡" options={ALL_MUSCLES} value={primary} onChange={setPrimary} />
      <p className="mb-1.5 mt-4 text-sm font-semibold">也會練到（可以選好幾個，不選也可以）</p>
      <div role="group" aria-label="也會練到" className="flex flex-wrap gap-2">
        {ALL_MUSCLES.filter((m) => m !== primary).map((m) => {
          const on = secondary.includes(m);
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              onClick={() => setSecondary(on ? secondary.filter((x) => x !== m) : [...secondary, m])}
              className={`min-h-[44px] rounded-full px-4 text-[15px] font-bold ${on ? 'bg-ink text-canvas' : 'bg-elevated'}`}
            >
              {m}
            </button>
          );
        })}
      </div>
      <label className="mt-3 flex min-h-[48px] items-center gap-3 font-semibold">
        <input
          type="checkbox"
          checked={timed}
          onChange={(e) => setTimed(e.target.checked)}
          className="h-6 w-6"
        />
        用秒數計算（例如棒式）
      </label>
    </Sheet>
  );
};
