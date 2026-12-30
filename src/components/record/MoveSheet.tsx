import React, { useState } from 'react';
import { CARDIO_GROUPS, CardioActivityType, readCardioType } from '../../data/cardio';
import { CardioEntry, normalizeTime } from '../../types/fitness';
import { localTimeString } from '../../utils/localDate';
import { lastCardioOf, usualCardio } from '../../utils/today';
import { Chips, Field, FieldError, INPUT_CLASS, Sheet, readNumber } from '../Sheet';

/** A cardio session without the parts the app fills in. */
export type MoveInput = Pick<
  CardioEntry,
  'time' | 'activityType' | 'durationMin' | 'activeKcal' | 'avgHr' | 'distanceKm' | 'notes'
>;

export const MoveSheet: React.FC<{
  isToday: boolean;
  dayLabel: string;
  cardio: CardioEntry[];
  restedMuscles: string | null;
  workoutInProgress: boolean;
  editing?: CardioEntry;
  onSave: (input: MoveInput) => void;
  onOpenWorkout: () => void;
  onClose: () => void;
}> = ({
  isToday,
  dayLabel,
  cardio,
  restedMuscles,
  workoutInProgress,
  editing,
  onSave,
  onOpenWorkout,
  onClose,
}) => {
  const text = (n?: number) => (n ? String(n) : '');
  const [type, setType] = useState<CardioActivityType | null>(editing?.activityType ?? null);
  const [minutes, setMinutes] = useState(text(editing?.durationMin));
  const [kcal, setKcal] = useState(text(editing?.activeKcal));
  const [avgHr, setAvgHr] = useState(text(editing?.avgHr));
  const [distance, setDistance] = useState(text(editing?.distanceKm));
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [time, setTime] = useState(
    editing ? normalizeTime(editing.time) : isToday ? localTimeString() : '19:00',
  );
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const usual = usualCardio(cardio, 6);
  const offered = type && !usual.includes(type) ? [type, ...usual] : usual;
  const last = type && !editing ? lastCardioOf(cardio, type) : undefined;

  const pickType = (next: CardioActivityType) => {
    setType(next);
    setShowAll(false);
    setError(null);
    if (editing) return;
    const previous = lastCardioOf(cardio, next);
    setMinutes(text(previous?.durationMin));
    setKcal(text(previous?.activeKcal));
  };

  const submit = () => {
    const durationMin = readNumber(minutes);
    if (!type) return;
    if (durationMin === null || durationMin <= 0 || durationMin > 1440) {
      setError('請填運動了幾分鐘。');
      return;
    }
    onSave({
      time: time || localTimeString(),
      // Like the sheet is read: 其他 with 「籃球」 as the note is basketball.
      activityType: readCardioType(type, notes),
      durationMin,
      activeKcal: readNumber(kcal) ?? 0,
      avgHr: readNumber(avgHr) ?? undefined,
      distanceKm: readNumber(distance) ?? undefined,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <Sheet
      title={editing ? '修改運動' : `${isToday ? '' : dayLabel}做了什麼運動？`}
      onClose={onClose}
      action={type ? { label: '記下來', onClick: submit } : undefined}
    >
      {!editing && (
        <>
          <button
            type="button"
            onClick={onOpenWorkout}
            className="min-h-[56px] w-full rounded-2xl bg-move px-4 text-[17px] font-bold text-onFill active:opacity-80"
          >
            {workoutInProgress ? '回到重訓' : '重訓'}
          </button>
          {restedMuscles && !workoutInProgress && isToday && (
            <p className="mt-1.5 text-[15px] text-mute">{restedMuscles}，可以練</p>
          )}
          <p className="mb-1.5 mt-4 text-sm font-semibold">有氧</p>
        </>
      )}
      {showAll ? (
        CARDIO_GROUPS.map(({ name, types }) => (
          <div key={name} className="mb-4">
            <p className="mb-1.5 text-[15px] text-mute">{name}</p>
            <Chips<CardioActivityType> label={name} options={types} value={type} onChange={pickType} />
          </div>
        ))
      ) : (
        <Chips label="有氧種類" options={offered} value={type} onChange={pickType} />
      )}
      <button
        type="button"
        aria-expanded={showAll}
        onClick={() => setShowAll(!showAll)}
        className="mt-1 min-h-[48px] text-[17px] font-bold underline underline-offset-4"
      >
        {showAll ? '收起' : '更多運動'}
      </button>
      {type && !showAll && (
        <>
          {last && <p className="mt-3 text-[15px] text-mute">已帶入 {last.date.slice(5).replace('-', '/')} 的時間和消耗</p>}
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Field label="幾分鐘">
              <input
                inputMode="decimal"
                value={minutes}
                onChange={(e) => {
                  setMinutes(e.target.value);
                  setError(null);
                }}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="消耗（大卡）">
              <input
                inputMode="decimal"
                value={kcal}
                placeholder="選填"
                onChange={(e) => setKcal(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <FieldError text={error} />
          <Field label="開始時間" className="mt-3">
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Field label="平均心率">
              <input
                inputMode="decimal"
                value={avgHr}
                placeholder="選填"
                onChange={(e) => setAvgHr(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="距離（公里）">
              <input
                inputMode="decimal"
                value={distance}
                placeholder="選填"
                onChange={(e) => setDistance(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="備註" className="col-span-2">
              <input
                value={notes}
                placeholder="選填"
                onChange={(e) => setNotes(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
        </>
      )}
    </Sheet>
  );
};
