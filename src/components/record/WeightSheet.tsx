import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { BodyMetricEntry, latestMeasured, normalizeTime } from '../../types/fitness';
import { localTimeString } from '../../utils/localDate';
import { Field, FieldError, INPUT_CLASS, Sheet, readNumber } from '../Sheet';
import { StepButton } from '../Stepper';

export interface WeightInput {
  time: string;
  weightKg: number;
  /** 0 = not measured. */
  bodyFatPct: number;
  skeletalMuscleKg: number;
  waterPct: number;
  bmrKcal: number;
}

export const WeightSheet: React.FC<{
  isToday: boolean;
  dayLabel: string;
  /** Sorted by date. */
  history: BodyMetricEntry[];
  editing?: BodyMetricEntry;
  /** Times an edited weigh-in cannot move to. */
  takenTimes: string[];
  onSave: (input: WeightInput) => void;
  onClose: () => void;
}> = ({ isToday, dayLabel, history, editing, takenTimes, onSave, onClose }) => {
  const last = history[history.length - 1];
  const text = (n?: number) => (n ? String(n) : '');
  const [kg, setKg] = useState(text(editing?.weightKg ?? last?.weightKg));
  const [fat, setFat] = useState(text(editing?.bodyFatPct));
  const [muscle, setMuscle] = useState(text(editing?.skeletalMuscleKg));
  const [water, setWater] = useState(text(editing?.waterPct));
  const [bmr, setBmr] = useState(text(editing?.bmrKcal));
  const [showExtras, setShowExtras] = useState(false);
  const [time, setTime] = useState(
    editing
      ? normalizeTime(editing.time)
      : isToday
        ? localTimeString()
        : normalizeTime(last?.time ?? '') || '07:00',
  );
  const [error, setError] = useState<string | null>(null);

  const lastValue = (key: 'bodyFatPct' | 'skeletalMuscleKg' | 'waterPct' | 'bmrKcal') => {
    const entry = latestMeasured(history, key);
    return !editing && entry ? `上次 ${entry[key]}` : '選填';
  };

  const step = (delta: number) => {
    setError(null);
    setKg((prev) => {
      const n = readNumber(prev);
      return n === null ? prev : (Math.round((n + delta) * 10) / 10).toFixed(1);
    });
  };

  const submit = () => {
    const weightKg = readNumber(kg);
    const bodyFatPct = readNumber(fat) ?? 0;
    const skeletalMuscleKg = readNumber(muscle) ?? 0;
    const waterPct = readNumber(water) ?? 0;
    const bmrKcal = readNumber(bmr) ?? 0;
    if (weightKg === null || weightKg < 20 || weightKg > 300) {
      setError('體重請填 20 到 300 之間的數字。');
    } else if (bodyFatPct < 0 || bodyFatPct > 75) {
      setError('體脂率請填 0 到 75 之間的數字。');
    } else if (skeletalMuscleKg < 0 || skeletalMuscleKg >= weightKg) {
      setError('骨骼肌的公斤數要比體重小。');
    } else if (waterPct < 0 || waterPct > 90) {
      setError('水分比例請填 0 到 90 之間的數字。');
    } else if (bmrKcal !== 0 && (bmrKcal < 500 || bmrKcal > 5000)) {
      setError('基礎代謝請填 500 到 5,000 大卡之間。');
    } else if (takenTimes.includes(time)) {
      setError('這個時間已經有另一筆體重，請改成別的時間。');
    } else {
      onSave({
        time: time || localTimeString(),
        weightKg,
        bodyFatPct,
        skeletalMuscleKg,
        waterPct,
        bmrKcal,
      });
    }
  };

  return (
    <Sheet
      title={editing ? '修改體重' : `${dayLabel}的體重`}
      onClose={onClose}
      action={{ label: '記下來', onClick: submit }}
    >
      <p className="text-mute">
        {last || editing ? '從上次的數字開始調，也可以點數字直接打' : '第一次記，點數字輸入'}
      </p>
      <div className="my-3 flex items-center justify-between gap-2 rounded-[18px] bg-elevated p-2">
        <StepButton label="減 0.1 公斤" onStep={() => step(-0.1)}>
          −
        </StepButton>
        <input
          inputMode="decimal"
          aria-label="體重（公斤）"
          value={kg}
          placeholder="公斤"
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setKg(e.target.value);
            setError(null);
          }}
          className="h-14 w-full min-w-0 bg-transparent text-center !text-[34px] font-extrabold tabular-nums placeholder:text-mute"
        />
        <StepButton label="加 0.1 公斤" onStep={() => step(0.1)}>
          ＋
        </StepButton>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2.5">
        <Field label="體脂率（%）">
          <input
            inputMode="decimal"
            value={fat}
            placeholder={lastValue('bodyFatPct')}
            onChange={(e) => setFat(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="骨骼肌（公斤）">
          <input
            inputMode="decimal"
            value={muscle}
            placeholder={lastValue('skeletalMuscleKg')}
            onChange={(e) => setMuscle(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      <Field label="時間">
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      <button
        type="button"
        aria-expanded={showExtras}
        onClick={() => setShowExtras(!showExtras)}
        className="mt-1 flex min-h-[48px] w-full items-center justify-between font-bold"
      >
        水分和基礎代謝
        <ChevronDown className={`h-5 w-5 ${showExtras ? 'rotate-180' : ''}`} />
      </button>
      {showExtras && (
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="水分比例（%）">
            <input
              inputMode="decimal"
              value={water}
              placeholder={lastValue('waterPct')}
              onChange={(e) => setWater(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
          <Field label="基礎代謝（大卡）">
            <input
              inputMode="decimal"
              value={bmr}
              placeholder={lastValue('bmrKcal')}
              onChange={(e) => setBmr(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
      )}
      <FieldError text={error} />
    </Sheet>
  );
};
