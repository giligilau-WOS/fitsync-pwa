import React, { useState } from 'react';
import { WaterTap } from '../../types/fitness';
import { localTimeString } from '../../utils/localDate';
import { Field, FieldError, INPUT_CLASS, Sheet, readNumber } from '../Sheet';

const AMOUNTS = [1200, 1000, 750, 500, 350, 250];

export const WaterSheet: React.FC<{
  isToday: boolean;
  dayLabel: string;
  editing?: WaterTap;
  onSave: (time: string, ml: number) => void;
  onClose: () => void;
}> = ({ isToday, dayLabel, editing, onSave, onClose }) => {
  const [time, setTime] = useState(editing ? editing.time : isToday ? localTimeString() : '');
  const [ml, setMl] = useState(editing ? String(editing.deltaMl) : '');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const amount = Math.round(readNumber(ml) ?? 0);
    if (amount <= 0 || amount > 5000) setError('請填 1 到 5,000 之間的數字。');
    else onSave(time, amount);
  };

  return (
    <Sheet
      title={editing ? '修改喝水' : isToday ? '喝了多少？' : `${dayLabel}喝了多少？`}
      onClose={onClose}
      action={editing || ml ? { label: '記下來', onClick: submit } : undefined}
    >
      <Field label={isToday ? '時間' : '時間（可以不填）'} className="mb-3">
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      {!editing && (
        <>
          <p className="mb-1.5 text-sm text-mute">點一下就記</p>
          <div className="mb-4 grid grid-cols-2 gap-2.5">
            {AMOUNTS.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => onSave(time, amount)}
                className="min-h-[52px] rounded-2xl bg-elevated text-[17px] font-bold active:opacity-70"
              >
                {amount.toLocaleString()} ml
              </button>
            ))}
          </div>
        </>
      )}
      <Field label={editing ? '份量（ml）' : '其他份量（ml）'}>
        <input
          inputMode="numeric"
          value={ml}
          onChange={(e) => {
            setMl(e.target.value);
            setError(null);
          }}
          className={INPUT_CLASS}
        />
      </Field>
      <FieldError text={error} />
    </Sheet>
  );
};
