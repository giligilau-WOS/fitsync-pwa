import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Plus, X } from 'lucide-react';
import { isOpposite, isSimilar } from '../../data/exercises';
import { ALL_MUSCLES, ExerciseDefinition, MuscleGroup, WorkoutScene } from '../../types/fitness';
import {
  MAX_ROUNDS,
  PastWorkout,
  REST_CHOICES,
  pairRounds,
  recentExercises,
  shortName,
} from '../../utils/workout';
import { CustomExerciseSheet } from './CustomExerciseSheet';

/** What the exercise is for. */
export type PickFor =
  | { kind: 'pair' }
  | { kind: 'single' }
  | { kind: 'partner'; block: string; of: ExerciseDefinition }
  | { kind: 'swap'; old: ExerciseDefinition; partner?: ExerciseDefinition };

const PLACES = ['全部', '居家', '健身房'] as const;
export type Place = (typeof PLACES)[number];

interface PickerProps {
  pick: PickFor;
  exercises: ExerciseDefinition[];
  past: PastWorkout[];
  place: Place;
  onPlace: (place: Place) => void;
  restSec: number;
  onRestSec: (seconds: number) => void;
  /** False while another exercise is still going on: the pair then waits in the plan. */
  startsNow: boolean;
  onPair: (a: ExerciseDefinition, b: ExerciseDefinition, rounds: number) => void;
  onPick: (ex: ExerciseDefinition) => void;
  onCreate: (ex: ExerciseDefinition) => void;
  onClose: () => void;
}

export const ExercisePicker: React.FC<PickerProps> = (props) => {
  const { pick, exercises, past, place, onPlace } = props;
  const [chosen, setChosen] = useState<ExerciseDefinition[]>([]);
  const [muscle, setMuscle] = useState<'全部' | MuscleGroup>('全部');
  const [rounds, setRounds] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const [first, second] = chosen;
  const plannedRounds =
    rounds ?? (first && second ? pairRounds(past, exercises, first.id, second.id) : 3);

  const { title, suggested, others } = useMemo(() => {
    const here = exercises.filter((ex) => place === '全部' || ex.scene.includes(place));
    const recent = recentExercises(past, exercises);
    const rank = (ex: ExerciseDefinition) => {
      const i = recent.findIndex((r) => r.id === ex.id);
      return i < 0 ? recent.length : i;
    };
    const latestFirst = (items: ExerciseDefinition[]) => [...items].sort((a, b) => rank(a) - rank(b));

    let heading = '最近做過';
    let top: ExerciseDefinition[] = [];
    const opposite = pick.kind === 'partner' ? pick.of : first;
    if (pick.kind === 'swap') {
      heading = '練同樣地方的動作';
      top = latestFirst(here.filter((x) => x.id !== pick.old.id && isSimilar(pick.old, x)));
    } else if (opposite) {
      heading = '建議：相反的肌群';
      top = latestFirst(here.filter((x) => isOpposite(opposite, x)));
    } else if (muscle === '全部') {
      top = recent.filter((x) => here.includes(x)).slice(0, 4);
    }
    const hidden =
      pick.kind === 'partner' ? [pick.of.id] : pick.kind === 'swap' ? [pick.old.id, pick.partner?.id] : [];
    top = top.filter((x) => !hidden.includes(x.id)).slice(0, 5);
    return {
      title: heading,
      suggested: top,
      others: here.filter(
        (x) =>
          !top.includes(x) &&
          !hidden.includes(x.id) &&
          (muscle === '全部' || x.primaryMuscle === muscle),
      ),
    };
  }, [exercises, past, place, muscle, pick, first]);

  const choose = (ex: ExerciseDefinition) => {
    if (pick.kind !== 'pair') return props.onPick(ex);
    if (chosen.some((x) => x.id === ex.id)) {
      return setChosen(chosen.filter((x) => x.id !== ex.id));
    }
    if (!first) {
      // Suggestions for the second exercise appear at the top of the list.
      setMuscle('全部');
      list.current?.scrollTo({ top: 0 });
    }
    setChosen(first ? [first, ex] : [ex]);
  };

  const row = (ex: ExerciseDefinition) => {
    const number = pick.kind === 'pair' ? chosen.findIndex((x) => x.id === ex.id) + 1 : 0;
    return (
      <button
        key={ex.id}
        onClick={() => choose(ex)}
        aria-pressed={pick.kind === 'pair' ? number > 0 : undefined}
        className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-2xl px-3.5 text-left active:opacity-80 ${
          number > 0 ? 'bg-pairOn' : 'bg-elevated'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5 font-bold">
          {number > 0 && <Badge>{number}</Badge>}
          <span className="py-1.5 leading-snug">{shortName(ex.name)}</span>
        </span>
        <span className="shrink-0 text-sm text-mute">
          {ex.primaryMuscle}・{ex.equipmentType}
        </span>
      </button>
    );
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="挑動作"
      className="safe-pt fixed inset-0 z-50 mx-auto flex max-w-[560px] flex-col bg-canvas"
    >
      <div className="shrink-0 px-4 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[22px] font-extrabold leading-tight">
            {pick.kind === 'pair' && '挑兩個動作交替做'}
            {pick.kind === 'single' && '做哪個動作？'}
            {pick.kind === 'partner' && `${shortName(pick.of.name)}和誰交替做？`}
            {pick.kind === 'swap' && `把${shortName(pick.old.name)}換成`}
          </h2>
          <button
            onClick={props.onClose}
            aria-label="關閉"
            className="-mr-2 grid h-12 w-12 shrink-0 place-items-center"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
        {pick.kind === 'pair' && (
          <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
            <Slot number={1} ex={first} hint="第一個動作" onClear={() => first && choose(first)} />
            <ArrowLeftRight className="h-5 w-5 text-onPair" aria-hidden="true" />
            <Slot number={2} ex={second} hint="第二個動作" onClear={() => second && choose(second)} />
          </div>
        )}
        <div role="group" aria-label="在哪裡做" className="grid grid-cols-3 gap-1 rounded-2xl bg-elevated p-1">
          {PLACES.map((p) => (
            <button
              key={p}
              aria-pressed={place === p}
              onClick={() => onPlace(p)}
              className={`min-h-[44px] rounded-xl font-bold ${place === p ? 'seg-on' : ''}`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
        {suggested.length > 0 && (
          <section className="mb-4">
            <h3 className="mb-1.5 text-[15px] font-bold">{title}</h3>
            <div className="grid gap-2">{suggested.map(row)}</div>
          </section>
        )}
        <h3 className="mb-1.5 text-[15px] font-bold">{suggested.length > 0 ? '其他動作' : '全部動作'}</h3>
        <div role="group" aria-label="練哪裡" className="mb-2.5 grid grid-cols-7 gap-1 max-[372px]:grid-cols-4">
          {(['全部', ...ALL_MUSCLES] as const).map((m) => (
            <button
              key={m}
              aria-pressed={muscle === m}
              onClick={() => setMuscle(m)}
              className={`min-h-[44px] whitespace-nowrap rounded-xl text-[15px] font-bold ${
                muscle === m ? 'bg-ink text-canvas' : 'bg-elevated'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="grid gap-2">{others.map(row)}</div>
        {others.length === 0 && <p className="py-3 text-mute">這裡沒有其他動作。</p>}
        <button
          onClick={() => setCreating(true)}
          className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-2xl border-[1.5px] border-dashed border-mute/60 font-bold"
        >
          <Plus className="h-5 w-5" />
          清單裡沒有，自己新增
        </button>
      </div>

      {pick.kind === 'pair' && (
        <div className="safe-pb shrink-0 border-t border-borderSubtle px-4 pt-2.5">
          {first && second && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <Rounds value={plannedRounds} min={1} onChange={setRounds} />
              <RestChoice value={props.restSec} onChange={props.onRestSec} />
            </div>
          )}
          <button
            disabled={!second}
            onClick={() => first && second && props.onPair(first, second, plannedRounds)}
            className="min-h-[56px] w-full rounded-2xl bg-move text-lg font-bold text-onFill active:opacity-80 disabled:bg-elevated disabled:text-mute"
          >
            {!first
              ? '先點兩個動作'
              : !second
                ? '再點一個動作'
                : props.startsNow
                  ? '開始交替做'
                  : '加進課表'}
          </button>
        </div>
      )}

      {creating && (
        <CustomExerciseSheet
          scene={(place === '全部' ? '健身房' : place) as WorkoutScene}
          taken={exercises.map((x) => x.name)}
          onClose={() => setCreating(false)}
          onCreate={(ex) => {
            setCreating(false);
            props.onCreate(ex);
            choose(ex);
          }}
        />
      )}
    </div>,
    document.body,
  );
};

const Badge: React.FC<{ children: number }> = ({ children }) => (
  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-move text-[15px] font-extrabold text-onFill">
    {children}
  </span>
);

const Slot: React.FC<{
  number: number;
  ex?: ExerciseDefinition;
  hint: string;
  onClear: () => void;
}> = ({ number, ex, hint, onClear }) =>
  ex ? (
    <button
      onClick={onClear}
      aria-label={`拿掉${shortName(ex.name)}`}
      className="flex min-h-[56px] min-w-0 items-center gap-2 rounded-2xl bg-pairOn px-2.5 text-left text-[15px] font-bold leading-tight"
    >
      <Badge>{number}</Badge>
      <span className="line-clamp-2 min-w-0 flex-1">{shortName(ex.name)}</span>
      <X className="h-4 w-4 shrink-0" />
    </button>
  ) : (
    <span className="flex min-h-[56px] items-center gap-2 rounded-2xl border-[1.5px] border-dashed border-mute/60 px-2.5 text-[15px] text-mute">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-elevated font-extrabold">
        {number}
      </span>
      {hint}
    </span>
  );

export const Rounds: React.FC<{
  value: number;
  min: number;
  unit?: string;
  onChange: (value: number) => void;
}> = ({ value, min, unit = '輪', onChange }) => (
  <span className="flex items-center gap-1">
    <button
      aria-label={`少一${unit}`}
      disabled={value <= min}
      onClick={() => onChange(value - 1)}
      className="h-11 w-11 rounded-xl bg-canvas/70 text-xl font-bold ring-1 ring-borderSubtle disabled:opacity-40"
    >
      −
    </button>
    <b className="min-w-[44px] whitespace-nowrap text-center">
      {value} {unit}
    </b>
    <button
      aria-label={`多一${unit}`}
      disabled={value >= MAX_ROUNDS}
      onClick={() => onChange(value + 1)}
      className="h-11 w-11 rounded-xl bg-canvas/70 text-xl font-bold ring-1 ring-borderSubtle disabled:opacity-40"
    >
      ＋
    </button>
  </span>
);

export const RestChoice: React.FC<{ value: number; onChange: (seconds: number) => void }> = ({
  value,
  onChange,
}) => (
  <span role="group" aria-label="每輪休息幾秒" className="flex items-center gap-1 text-[15px]">
    <span className="mr-0.5">休息</span>
    {REST_CHOICES.map((s) => (
      <button
        key={s}
        aria-pressed={value === s}
        aria-label={`休息 ${s} 秒`}
        onClick={() => onChange(s)}
        className={`h-11 min-w-[44px] rounded-xl px-1.5 font-bold ${value === s ? 'bg-ink text-canvas' : 'bg-elevated'}`}
      >
        {s}
      </button>
    ))}
    <span className="ml-0.5">秒</span>
  </span>
);
