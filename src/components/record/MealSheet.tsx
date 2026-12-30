import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { DietEntry, MEAL_TYPES, MealType, mealTypeAt, normalizeTime } from '../../types/fitness';
import { localTimeString } from '../../utils/localDate';
import { MainMeal, frequentMeals, mealSlot } from '../../utils/today';
import { Chips, Field, FieldError, INPUT_CLASS, Sheet, readNumber } from '../Sheet';

/** A meal without the parts the app fills in. */
export type MealInput = Omit<DietEntry, 'id' | 'date' | 'source'>;

const EXTRAS = [
  { key: 'carbsG', label: '碳水（g）' },
  { key: 'fatG', label: '脂肪（g）' },
  { key: 'fiberG', label: '纖維（g）' },
  { key: 'sugarG', label: '糖（g）' },
  { key: 'sodiumMg', label: '鈉（mg）' },
] as const;
type ExtraKey = (typeof EXTRAS)[number]['key'];

export const MealSheet: React.FC<{
  isToday: boolean;
  dayLabel: string;
  kcalLeft: number;
  diet: DietEntry[];
  /** The meal this was opened for, e.g. a missing dinner. */
  meal?: MainMeal;
  editing?: DietEntry;
  onSave: (input: MealInput) => void;
  onClose: () => void;
}> = ({ isToday, dayLabel, kcalLeft, diet, meal, editing, onSave, onClose }) => {
  const text = (n?: number) => (n === undefined ? '' : String(n));
  const [time, setTime] = useState(() => {
    if (editing) return normalizeTime(editing.time);
    const now = localTimeString();
    const slot = mealSlot(meal ?? '午餐')!;
    // Filling in an earlier meal: its usual time is closer than the current one.
    return isToday && (!meal || mealTypeAt(now) === meal || now < slot.time) ? now : slot.time;
  });
  const [pickedType, setPickedType] = useState<MealType | null>(editing?.mealType ?? meal ?? null);
  const mealType = pickedType ?? mealTypeAt(time);
  const [name, setName] = useState(editing?.foodName ?? '');
  const [kcal, setKcal] = useState(text(editing?.caloriesKcal));
  const [protein, setProtein] = useState(text(editing?.proteinG));
  const [extras, setExtras] = useState<Record<ExtraKey, string>>({
    carbsG: text(editing?.carbsG),
    fatG: text(editing?.fatG),
    fiberG: text(editing?.fiberG),
    sugarG: text(editing?.sugarG),
    sodiumMg: text(editing?.sodiumMg),
  });
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [showExtras, setShowExtras] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggestions = useMemo(
    () => (editing ? [] : frequentMeals(diet, mealType)),
    [editing, diet, mealType],
  );

  const submit = () => {
    const calories = readNumber(kcal);
    if (calories === null || calories < 0 || calories > 10000) {
      setError('請填熱量，0 到 10,000 大卡之間。');
      return;
    }
    const optional = (key: ExtraKey) => readNumber(extras[key]) ?? undefined;
    onSave({
      time: time || localTimeString(),
      mealType,
      foodName: name.trim() || mealType,
      caloriesKcal: calories,
      proteinG: readNumber(protein) ?? 0,
      carbsG: readNumber(extras.carbsG) ?? 0,
      fatG: readNumber(extras.fatG) ?? 0,
      fiberG: optional('fiberG'),
      sugarG: optional('sugarG'),
      sodiumMg: optional('sodiumMg'),
      portionNote: editing?.portionNote,
      confidence: editing ? editing.confidence : '高',
      notes: notes.trim() || undefined,
    });
  };

  const repeat = (d: DietEntry) => {
    const { id: _id, date: _date, source: _source, notes: _notes, ...rest } = d;
    onSave({ ...rest, time: time || localTimeString(), mealType });
  };

  return (
    <Sheet
      title={editing ? '修改餐點' : `${isToday ? '' : dayLabel}${meal ?? ''}吃了什麼？`}
      onClose={onClose}
      action={{ label: '記下來', onClick: submit }}
    >
      {!editing && (
        <p className="mb-3">
          {isToday ? '今天' : '這天'}
          {kcalLeft >= 0 ? '還能吃' : '已經超過'}{' '}
          <b>{Math.abs(Math.round(kcalLeft)).toLocaleString()} 大卡</b>
        </p>
      )}
      {suggestions.length > 0 && (
        <>
          <p className="mb-1.5 text-sm text-mute">之前吃過的，點一下就記</p>
          <div className="mb-4 grid gap-2">
            {suggestions.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => repeat(d)}
                className="flex min-h-[48px] items-center justify-between gap-3 rounded-2xl bg-elevated px-3.5 py-1.5 text-left font-bold active:opacity-70"
              >
                <span className="min-w-0 break-words">{d.foodName}</span>
                <span className="shrink-0 font-medium">
                  {Math.round(d.caloriesKcal).toLocaleString()} 大卡
                </span>
              </button>
            ))}
          </div>
          <p className="mb-1.5 text-sm text-mute">或自己輸入</p>
        </>
      )}
      <Field label="餐點名稱" className="mb-3">
        <input
          value={name}
          placeholder="選填"
          onChange={(e) => setName(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      <div className="mb-3 grid grid-cols-2 gap-2.5">
        <Field label="熱量（大卡）">
          <input
            inputMode="decimal"
            value={kcal}
            onChange={(e) => {
              setKcal(e.target.value);
              setError(null);
            }}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="蛋白質（g）">
          <input
            inputMode="decimal"
            value={protein}
            placeholder="選填"
            onChange={(e) => setProtein(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      <FieldError text={error} />
      <Field label="時間" className="mb-3">
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      <Chips label="哪一餐" options={MEAL_TYPES} value={mealType} onChange={setPickedType} />
      <button
        type="button"
        aria-expanded={showExtras}
        onClick={() => setShowExtras(!showExtras)}
        className="mt-2 flex min-h-[48px] w-full items-center justify-between font-bold"
      >
        碳水、脂肪、鈉和備註
        <ChevronDown className={`h-5 w-5 ${showExtras ? 'rotate-180' : ''}`} />
      </button>
      {showExtras && (
        <div className="grid grid-cols-2 gap-2.5">
          {EXTRAS.map(({ key, label }) => (
            <Field key={key} label={label}>
              <input
                inputMode="decimal"
                value={extras[key]}
                onChange={(e) => setExtras({ ...extras, [key]: e.target.value })}
                className={INPUT_CLASS}
              />
            </Field>
          ))}
          <Field label="備註" className="col-span-2">
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className={INPUT_CLASS} />
          </Field>
        </div>
      )}
    </Sheet>
  );
};
