import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import {
  AppSettings,
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  StrengthSetEntry,
  WaterTap,
  normalizeTime,
  waterGoalMl,
} from '../types/fitness';
import { bodyKey } from '../services/pendingMerge';
import { loadRestEndsAt, loadWorkoutDrafts } from '../services/localStore';
import { groupSets, setText, shortName } from '../utils/workout';
import {
  localDateString,
  localTimeString,
  useDateFollowingToday, monthDay, shiftDay } from '../utils/localDate';
import { estimateHeightM } from '../utils/advancedMetrics';
import { buildBodyEntry } from '../utils/bodyEntry';
import {
  DayItem,
  MainMeal,
  Records,
  dayItems,
  mealSlot,
  pickHint,
  restedMusclesText,
  weekStats,
} from '../utils/today';
import { SessionRef, cardioRef, strengthRef } from '../utils/moves';
import { CardioDetail } from '../components/data/CardioDetail';
import { RecordIcon, RecordIconName } from '../components/Icons';
import { WaterSheet } from '../components/record/WaterSheet';
import { WeightInput, WeightSheet } from '../components/record/WeightSheet';
import { MealInput, MealSheet } from '../components/record/MealSheet';
import { MoveInput, MoveSheet } from '../components/record/MoveSheet';
import { SetSheet } from '../components/workout/SetSheet';

export interface SyncStatus {
  busy: boolean;
  online: boolean;
  /** Records waiting for the user to sign in to Google. Refreshing works without it. */
  needsLogin: boolean;
  /** Records that cannot be uploaded until a Client ID is filled in. */
  needsSetup: boolean;
  pending: number;
  /** Automatic refresh is not possible, so the data may be old. */
  stale: boolean;
  error: string | null;
}

interface TodayPageProps {
  /** Day to start on; null = today. */
  firstDay: string | null;
  records: Records;
  settings: AppSettings;
  sync: SyncStatus;
  /** Refreshes from the sheet. `upload` signs in to Google when needed, to send what is waiting. */
  onSync: (upload: boolean) => void;
  onOpenSettings: () => void;
  onOpenData: () => void;
  /** Opens the chart that compares a session with the ones before it. */
  onOpenExercise: (session: SessionRef) => void;
  /** Opens the workout screen for that day. */
  onOpenWorkout: (date: string, shownDay?: string) => void;
  onSaveSet: (entry: StrengthSetEntry, before: StrengthSetEntry) => void;
  onDeleteSet: (entry: StrengthSetEntry) => void;
  onAddWater: (date: string, time: string, ml: number) => void;
  onEditWater: (tap: WaterTap, time: string, ml: number) => void;
  onDeleteWater: (tap: WaterTap) => void;
  onSaveBody: (entry: BodyMetricEntry, before?: BodyMetricEntry) => void;
  onDeleteBody: (entry: BodyMetricEntry) => void;
  onSaveDiet: (entry: DietEntry, before?: DietEntry) => void;
  onDeleteDiet: (entry: DietEntry) => void;
  onSaveCardio: (entry: CardioEntry, before?: CardioEntry) => void;
  onDeleteCardio: (entry: CardioEntry) => void;
}

type OpenSheet =
  | { kind: 'water'; editing?: WaterTap }
  | { kind: 'weight'; editing?: BodyMetricEntry }
  | { kind: 'meal'; meal?: MainMeal; editing?: DietEntry }
  | { kind: 'move'; editing?: CardioEntry }
  | { kind: 'set'; editing: StrengthSetEntry };

const num = (n: number) => Math.round(n).toLocaleString();
const newId = (prefix: string, date: string, time: string) =>
  `${prefix}_${date.replace(/-/g, '')}_${time.replace(':', '')}_${Date.now().toString(36)}`;

/** Clock and rest countdown; the timeline only needs the minute. */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, everyMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [everyMs]);
  return now;
}

export const TodayPage: React.FC<TodayPageProps> = (props) => {
  const { records, settings, sync, onOpenWorkout } = props;
  const { date, setDate, today } = useDateFollowingToday(props.firstDay);
  const isToday = date === today;
  const yesterday = shiftDay(today, -1);
  const weekday = '日一二三四五六'[new Date(`${date}T00:00:00`).getDay()];
  const dayName = (d: string) =>
    d === today ? '今天' : d === yesterday ? '昨天' : `${monthDay(d)} `;
  const dayLabel = dayName(date);
  const minute = useNow(20_000);
  const now = useMemo(() => localTimeString(new Date(minute)), [minute]);

  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [drafts] = useState(loadWorkoutDrafts);
  const draftOfDay = drafts.find((d) => d.date === date);
  /** Offered above the buttons: the workout of the day shown, or else the latest unfinished one. */
  const draft =
    draftOfDay ?? [...drafts].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
  const closeSheet = () => setSheet(null);
  /** Brings what a tap opens into view, from its top when it is taller than the list. */
  const openRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const row = openRow.current;
    const list = row?.closest('.overflow-y-auto');
    if (!row || !list) return;
    const block = row.offsetHeight > list.clientHeight ? 'start' : 'nearest';
    row.scrollIntoView({ block, behavior: 'smooth' });
  }, [openKey]);

  const body = useMemo(
    () =>
      [...records.body].sort((a, b) =>
        `${a.date} ${normalizeTime(a.time)}`.localeCompare(`${b.date} ${normalizeTime(b.time)}`),
      ),
    [records.body],
  );
  const latestKg = body[body.length - 1]?.weightKg ?? 0;
  const items = useMemo(() => dayItems(records, date, today, now), [records, date, today, now]);
  const rested = useMemo(
    () => restedMusclesText(records.strength, records.cardio, today),
    [records.strength, records.cardio, today],
  );
  const week = useMemo(() => weekStats(records, settings), [records, settings]);

  const meals = records.diet.filter((d) => d.date === date);
  const kcal = meals.reduce((sum, d) => sum + d.caloriesKcal, 0);
  const protein = meals.reduce((sum, d) => sum + d.proteinG, 0);
  const waterMl = records.water.find((w) => w.date === date)?.totalMl ?? 0;
  const waterGoal = waterGoalMl(latestKg);
  const kcalLeft = settings.dailyCalorieGoal - kcal;
  const proteinLeft = Math.max(0, settings.dailyProteinGoalG - protein);
  const waterLeft = Math.max(0, waterGoal - waterMl);

  const weighedToday = body.filter((b) => b.date === today);
  const previous = [...body].reverse().find((b) => b.date < today);
  const hint = pickHint({
    isToday,
    now,
    items,
    kcalLeft,
    proteinLeft,
    waterLeft,
    weightChange:
      weighedToday.length > 0 && previous
        ? {
            kg: weighedToday[weighedToday.length - 1].weightKg - previous.weightKg,
            sinceYesterday: previous.date === yesterday,
          }
        : null,
    restedMuscles: rested,
  });

  const goDay = (next: string) => {
    setOpenKey(null);
    setDate(next);
  };

  const onHint = () => {
    const { action } = hint;
    if (action.go === 'today') goDay(today);
    else if (action.go === 'data') props.onOpenData();
    else if (action.go === 'workout') onOpenWorkout(date);
    else if (action.go === 'meal') setSheet({ kind: 'meal', meal: action.meal });
    else setSheet({ kind: action.go });
  };

  const saveWeight = (input: WeightInput, editing?: BodyMetricEntry) => {
    // One weigh-in per minute: a second one at the same time corrects the first.
    const base = editing ?? body.find((b) => bodyKey(b) === bodyKey({ date, time: input.time }));
    const { heightM } = estimateHeightM(records.body, settings.heightCm);
    const entry = buildBodyEntry(
      {
        date,
        time: input.time,
        weightKg: input.weightKg,
        bodyFatPct: input.bodyFatPct || (editing ? 0 : (base?.bodyFatPct ?? 0)),
        skeletalMuscleKg: input.skeletalMuscleKg || (editing ? 0 : (base?.skeletalMuscleKg ?? 0)),
        waterPct: input.waterPct || (editing ? 0 : (base?.waterPct ?? 0)),
        bmrKcal: input.bmrKcal || (editing ? 0 : (base?.bmrKcal ?? 0)),
      },
      heightM,
      base,
    );
    props.onSaveBody(entry, base);
    closeSheet();
  };

  const saveMeal = (input: MealInput, editing?: DietEntry) => {
    props.onSaveDiet(
      {
        ...input,
        id: editing?.id ?? newId('d', date, input.time),
        date,
        source: editing?.source ?? 'manual',
      },
      editing,
    );
    closeSheet();
  };

  const saveMove = (input: MoveInput, editing?: CardioEntry) => {
    props.onSaveCardio(
      { source: 'manual', id: newId('c', date, input.time), ...editing, ...input, date },
      editing,
    );
    closeSheet();
  };

  const row = (item: DayItem, index: number) => {
    if (item.kind === 'missingMeal') {
      return (
        <li key={`missing-${item.meal}`}>
          <Row
            time={mealSlot(item.meal)!.label}
            icon="meal"
            title={`${item.meal}還沒記`}
            right="點這裡補"
            missing
            onClick={() => setSheet({ kind: 'meal', meal: item.meal })}
          />
        </li>
      );
    }
    const view = describe(item);
    const key = `${item.kind}-${view.id || index}`;
    const open = openKey === key;
    return (
      <li key={key} ref={open ? openRow : undefined} className="scroll-my-2">
        <Row
          time={item.time || '--:--'}
          icon={view.icon}
          title={view.title}
          right={view.right}
          wideRight={item.kind === 'weight'}
          expanded={open}
          onClick={() => setOpenKey(open ? null : key)}
        />
        {open && (
          <div className={`pb-2.5 text-[15px] ${item.kind === 'cardio' ? '' : 'pl-20'}`}>
            {details(item)}
          </div>
        )}
      </li>
    );
  };

  const details = (item: DayItem) => {
    switch (item.kind) {
      case 'weight':
        return (
          <EditRow
            onEdit={() => setSheet({ kind: 'weight', editing: item.entry })}
            onDelete={() => props.onDeleteBody(item.entry)}
          />
        );
      case 'meal': {
        const d = item.entry;
        const parts = [
          `蛋白質 ${num(d.proteinG)} g`,
          d.carbsG > 0 && `碳水 ${num(d.carbsG)} g`,
          d.fatG > 0 && `脂肪 ${num(d.fatG)} g`,
          d.sodiumMg && `鈉 ${num(d.sodiumMg)} mg`,
        ].filter(Boolean);
        return (
          <>
            <p className="mb-1.5 text-mute">
              {d.mealType}，{parts.join('，')}
            </p>
            {[d.portionNote, d.notes].filter(Boolean).map((note) => (
              <p key={note} className="mb-1.5 text-mute">
                {note}
              </p>
            ))}
            <EditRow
              onEdit={() => setSheet({ kind: 'meal', editing: d })}
              onDelete={() => props.onDeleteDiet(d)}
            />
          </>
        );
      }
      case 'water':
        return item.taps.map((tap) => (
          <div key={tap.id} className="mb-1.5">
            {item.taps.length > 1 && (
              <p className="mb-1 font-bold tabular-nums">
                {tap.time || '--:--'}　{num(tap.deltaMl)} ml
              </p>
            )}
            <EditRow
              onEdit={() => setSheet({ kind: 'water', editing: tap })}
              onDelete={() => props.onDeleteWater(tap)}
            />
          </div>
        ));
      case 'waterRest':
        return <p className="text-mute">這些是試算表上的總量，沒有記時間，所以不能單筆修改。</p>;
      case 'cardio': {
        const c = item.entry;
        return (
          <div className="rounded-[20px] bg-elevated p-4">
            <CardioDetail entry={c} folded>
              <EditRow
                onPanel
                onEdit={() => setSheet({ kind: 'move', editing: c })}
                onDelete={() => props.onDeleteCardio(c)}
                onCompare={() => props.onOpenExercise(cardioRef(c))}
              />
            </CardioDetail>
          </div>
        );
      }
      case 'strength': {
        return (
          <>
            {groupSets(item.sets).map((block) => (
              <div
                key={block[0].sets[0].id}
                className={`mb-1.5 ${block.length > 1 ? 'rounded-2xl bg-pair px-3 py-2' : ''}`}
              >
                {block.length > 1 && <b className="text-sm text-onPair">超級組</b>}
                {block.map((x) => (
                  <div key={x.exerciseId} className="mb-1.5">
                    <b>{shortName(x.exerciseName)}</b>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {x.sets.map((s) => (
                        <button
                          key={s.id}
                          aria-label={`修改${shortName(x.exerciseName)}第 ${s.setNumber} 組 ${setText(s, s)}`}
                          onClick={() => setSheet({ kind: 'set', editing: s })}
                          className={`min-h-[44px] rounded-xl px-3 font-semibold tabular-nums ${
                            block.length > 1 ? 'bg-canvas' : 'bg-elevated'
                          }`}
                        >
                          {setText(s, s)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
            <p className="mb-1.5 text-mute">點一組可以修改或刪除。</p>
            <button
              onClick={() => props.onOpenExercise(strengthRef(item.sets))}
              className="min-h-[44px] rounded-2xl bg-elevated px-3.5 font-bold"
            >
              和前幾次比
            </button>
          </>
        );
      }
    }
  };

  const recorded = items.some((i) => i.kind !== 'missingMeal');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-4">
        <div className="-ml-2.5 flex items-center gap-0.5">
          <IconButton label="前一天" onClick={() => goDay(shiftDay(date, -1))}>
            <ChevronLeft className="h-5 w-5" />
          </IconButton>
          <label className="relative flex min-h-[44px] items-center whitespace-nowrap text-lg font-extrabold">
            {isToday || date === yesterday
              ? `${dayLabel} ${monthDay(date)}`
              : `${monthDay(date)} 週${weekday}`}
            <input
              type="date"
              aria-label="選日期"
              value={date}
              max={today}
              onChange={(e) => goDay(e.target.value)}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {
                  // not supported: the field opens its own picker
                }
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          {!isToday && (
            <IconButton label="後一天" onClick={() => goDay(shiftDay(date, 1))}>
              <ChevronRight className="h-5 w-5" />
            </IconButton>
          )}
          <SyncButton sync={sync} lastSyncedAt={settings.lastSyncedAt} onSync={() => props.onSync(false)} />
        </div>
        <SyncNotice sync={sync} onSync={props.onSync} onOpenSettings={props.onOpenSettings} />

        <div className="mt-1 flex items-center justify-between gap-3 rounded-[18px] bg-elevated py-2 pl-3.5 pr-2 text-[15px] font-bold">
          <span>{hint.text}</span>
          <button
            onClick={onHint}
            className="min-h-[44px] shrink-0 rounded-[14px] bg-ink px-3.5 text-canvas active:opacity-80"
          >
            {hint.button}
          </button>
        </div>

        <div className="my-2.5 grid grid-cols-3 gap-2">
          <Meter
            label={kcalLeft >= 0 ? '還能吃' : '超過'}
            value={Math.abs(kcalLeft)}
            unit="大卡"
            share={kcal / settings.dailyCalorieGoal}
            fill={kcalLeft >= 0 ? 'bg-[#d2600f]' : 'bg-alert'}
            onClick={() => setSheet({ kind: 'meal' })}
          />
          <Meter
            label={proteinLeft > 0 ? '蛋白質還差' : '蛋白質夠了'}
            value={proteinLeft > 0 ? proteinLeft : protein}
            unit="g"
            share={protein / settings.dailyProteinGoalG}
            fill="bg-ink"
            onClick={() => setSheet({ kind: 'meal' })}
          />
          <Meter
            label={waterLeft > 0 ? '水還差' : '水喝夠了'}
            value={waterLeft > 0 ? waterLeft : waterMl}
            unit="ml"
            share={waterMl / waterGoal}
            fill="bg-[#1b7fd1]"
            onClick={() => setSheet({ kind: 'water' })}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-borderSubtle px-4 pb-3 pt-1">
        <ul>{items.map(row)}</ul>
        {!recorded && (
          <p className="py-6 text-center text-mute">{isToday ? '今天' : '這天'}還沒有紀錄。</p>
        )}
        {isToday && (
          <button
            onClick={props.onOpenData}
            className="mt-2.5 block w-full rounded-[20px] bg-elevated px-3.5 pb-3.5 pt-3 text-left active:opacity-80"
          >
            <span className="flex items-center justify-between text-[17px] font-extrabold">
              這週的進階數據
              <ChevronRight className="h-[22px] w-[22px]" />
            </span>
            <span className="mt-1 flex justify-between gap-2">
              {week.map((stat) => (
                <span key={stat.label} className="block">
                  <span className="block text-sm text-mute">{stat.label}</span>
                  {stat.wait ? (
                    <b className="block py-1 text-[17px] leading-snug">{stat.wait}</b>
                  ) : (
                    <b className="block whitespace-nowrap text-[28px] font-extrabold leading-tight max-[372px]:text-[25px]">
                      {stat.value}
                      <small className="ml-0.5 text-sm font-medium text-mute">{stat.unit}</small>
                    </b>
                  )}
                </span>
              ))}
            </span>
          </button>
        )}
      </div>

      {draft && (
        <WorkoutBar
          day={dayName(draft.date)}
          timed={draft.startedAt > 0}
          onOpen={() => onOpenWorkout(draft.date, date)}
        />
      )}

      <div className="safe-pb grid shrink-0 grid-cols-[1.5fr_1fr_1fr_1fr] gap-1.5 border-t border-borderSubtle px-3 pt-2">
        <DockButton
          icon="water"
          label={isToday ? `喝 ${settings.waterCupMl.toLocaleString()}` : '喝水'}
          primary
          onClick={() =>
            isToday
              ? props.onAddWater(today, localTimeString(), settings.waterCupMl)
              : setSheet({ kind: 'water' })
          }
        />
        <DockButton icon="weight" label="體重" onClick={() => setSheet({ kind: 'weight' })} />
        <DockButton icon="meal" label="餐點" onClick={() => setSheet({ kind: 'meal' })} />
        <DockButton icon="move" label="運動" onClick={() => setSheet({ kind: 'move' })} />
      </div>

      {sheet?.kind === 'water' && (
        <WaterSheet
          isToday={isToday}
          dayLabel={dayLabel}
          editing={sheet.editing}
          onSave={(time, ml) => {
            if (sheet.editing) props.onEditWater(sheet.editing, time, ml);
            else props.onAddWater(date, time, ml);
            closeSheet();
          }}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'weight' && (
        <WeightSheet
          isToday={isToday}
          dayLabel={dayLabel}
          history={body.filter((b) => b.date <= date)}
          takenTimes={
            sheet.editing
              ? body
                  .filter((b) => b.date === date && b !== sheet.editing)
                  .map((b) => normalizeTime(b.time))
              : []
          }
          editing={sheet.editing}
          onSave={(input) => saveWeight(input, sheet.editing)}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'meal' && (
        <MealSheet
          isToday={isToday}
          dayLabel={dayLabel}
          kcalLeft={kcalLeft}
          diet={records.diet}
          meal={sheet.meal}
          editing={sheet.editing}
          onSave={(input) => saveMeal(input, sheet.editing)}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'set' && (
        <SetSheet
          set={sheet.editing}
          onSave={(entry) => {
            props.onSaveSet(entry, sheet.editing);
            closeSheet();
          }}
          onDelete={() => {
            props.onDeleteSet(sheet.editing);
            closeSheet();
          }}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'move' && (
        <MoveSheet
          isToday={isToday}
          dayLabel={dayLabel}
          cardio={records.cardio}
          restedMuscles={rested}
          workoutInProgress={draftOfDay !== undefined}
          editing={sheet.editing}
          onSave={(input) => saveMove(input, sheet.editing)}
          onOpenWorkout={() => onOpenWorkout(date)}
          onClose={closeSheet}
        />
      )}
    </div>
  );
};

/** Name, icon and right-hand figure of a recorded item. */
function describe(item: Exclude<DayItem, { kind: 'missingMeal' }>): {
  id: string;
  icon: RecordIconName;
  title: string;
  right: string;
} {
  switch (item.kind) {
    case 'weight': {
      const { entry } = item;
      const parts = [
        entry.bodyFatPct > 0 && `體脂 ${entry.bodyFatPct}%`,
        entry.skeletalMuscleKg > 0 && `骨骼肌 ${entry.skeletalMuscleKg}`,
      ].filter(Boolean);
      return { id: entry.id, icon: 'weight', title: `${entry.weightKg} 公斤`, right: parts.join('，') };
    }
    case 'meal':
      return {
        id: item.entry.id,
        icon: 'meal',
        title: item.entry.foodName || item.entry.mealType,
        right: `${num(item.entry.caloriesKcal)} 大卡`,
      };
    case 'water': {
      const { taps } = item;
      const last = taps[taps.length - 1].time;
      const total = taps.reduce((sum, t) => sum + t.deltaMl, 0);
      return {
        id: taps[0].id,
        icon: 'water',
        title: taps.length === 1 ? '喝水' : `喝水 ${taps.length} 次${last ? `，到 ${last}` : ''}`,
        right: `${num(total)} ml`,
      };
    }
    case 'waterRest':
      return { id: 'rest', icon: 'water', title: '喝水（沒有時間）', right: `${num(item.ml)} ml` };
    case 'cardio':
      return {
        id: item.entry.id,
        icon: 'move',
        title: `${item.entry.activityType} ${num(item.entry.durationMin)} 分鐘`,
        right: item.entry.activeKcal > 0 ? `${num(item.entry.activeKcal)} 大卡` : '',
      };
    case 'strength': {
      const muscles = [...new Set(item.sets.map((s) => s.primaryMuscle))].join('、');
      return {
        id: item.sets[0].sessionId,
        icon: 'move',
        title: `重訓 ${muscles}`,
        right: `${item.sets.length} 組`,
      };
    }
  }
}

const ICON_FILL: Record<RecordIconName, string> = {
  water: 'bg-water',
  meal: 'bg-meal',
  weight: 'bg-weight',
  move: 'bg-move',
};

const Row: React.FC<{
  time: string;
  icon: RecordIconName;
  title: string;
  right: string;
  onClick: () => void;
  expanded?: boolean;
  missing?: boolean;
  /** Let the figures on the right take the free space instead of the title. */
  wideRight?: boolean;
}> = ({ time, icon, title, right, onClick, expanded, missing, wideRight }) => (
  <button
    onClick={onClick}
    aria-expanded={expanded}
    className={`grid min-h-[46px] w-full items-center gap-2 text-left max-[372px]:gap-1.5 ${
      wideRight
        ? 'grid-cols-[44px_28px_auto_minmax(0,1fr)]'
        : 'grid-cols-[44px_28px_minmax(0,1fr)_auto]'
    } ${missing ? 'text-mute' : ''}`}
  >
    <span className="text-sm tabular-nums text-mute">{time}</span>
    <span
      className={`grid h-7 w-7 place-items-center rounded-full ${
        missing ? 'border-2 border-dashed border-current' : `text-onFill ${ICON_FILL[icon]}`
      }`}
    >
      <RecordIcon name={icon} className="h-4 w-4" />
    </span>
    <b className={`text-base ${expanded ? 'break-words py-1.5 leading-snug' : 'truncate'}`}>{title}</b>
    <span
      className={`text-right text-sm tabular-nums text-mute max-[372px]:text-[13px] ${
        expanded ? '' : 'truncate'
      }`}
    >
      {right}
    </span>
  </button>
);

const EditRow: React.FC<{
  onEdit: () => void;
  onDelete: () => void;
  onCompare?: () => void;
  /** Sits on a grey panel instead of on the page. */
  onPanel?: boolean;
}> = ({ onEdit, onDelete, onCompare, onPanel }) => {
  const look = `min-h-[44px] rounded-2xl px-3.5 font-bold ${onPanel ? 'bg-canvas' : 'bg-elevated'}`;
  return (
    <div className="flex gap-2">
      {onCompare && (
        <button onClick={onCompare} className={look}>
          和前幾次比
        </button>
      )}
      <button onClick={onEdit} className={look}>
        修改
      </button>
      <button onClick={onDelete} className={look}>
        刪除
      </button>
    </div>
  );
};

const IconButton: React.FC<{ label: string; onClick: () => void; children: React.ReactNode }> = ({
  label,
  onClick,
  children,
}) => (
  <button
    onClick={onClick}
    aria-label={label}
    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]"
  >
    {children}
  </button>
);

const Meter: React.FC<{
  label: string;
  value: number;
  unit: string;
  share: number;
  fill: string;
  onClick: () => void;
}> = ({ label, value, unit, share, fill, onClick }) => (
  <button onClick={onClick} className="min-h-[44px] text-left">
    <span className="block text-[13px] text-mute">{label}</span>
    <b className="block whitespace-nowrap text-2xl font-extrabold leading-tight tabular-nums">
      {num(value)}
      <small className="ml-[3px] text-[13px] font-medium text-mute">{unit}</small>
    </b>
    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-borderSubtle">
      <span
        className={`block h-full ${fill}`}
        style={{ width: `${Math.min(100, Math.max(0, share || 0) * 100)}%` }}
      />
    </span>
  </button>
);

const DockButton: React.FC<{
  icon: RecordIconName;
  label: string;
  primary?: boolean;
  onClick: () => void;
}> = ({ icon, label, primary, onClick }) => (
  <button
    onClick={onClick}
    className={`grid min-h-[62px] content-center justify-items-center gap-px whitespace-nowrap rounded-[18px] text-[15px] font-bold active:opacity-80 ${
      primary ? 'bg-water text-onFill' : 'bg-elevated'
    }`}
  >
    <RecordIcon name={icon} />
    {label}
  </button>
);

const WorkoutBar: React.FC<{ day: string; timed: boolean; onOpen: () => void }> = ({
  day,
  timed,
  onOpen,
}) => {
  const now = useNow(1000);
  const rest = timed ? Math.max(0, Math.ceil((loadRestEndsAt() - now) / 1000)) : 0;
  return (
    <button
      onClick={onOpen}
      className="mx-3 mb-2 flex min-h-[44px] shrink-0 items-center justify-between rounded-2xl bg-pairOn px-4 text-[15px] font-bold"
    >
      <span>{day}的重訓還沒結束</span>
      <span className="tabular-nums">
        {rest > 0
          ? `休息 ${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}`
          : '回去繼續'}
      </span>
    </button>
  );
};

function syncedText(lastSyncedAt?: string): string {
  if (!lastSyncedAt) return '更新';
  const at = new Date(lastSyncedAt);
  const day = localDateString(at);
  if (day === localDateString()) return `${localTimeString(at)} 已更新`;
  return `${monthDay(day)} 更新過`;
}

const SyncButton: React.FC<{ sync: SyncStatus; lastSyncedAt?: string; onSync: () => void }> = ({
  sync,
  lastSyncedAt,
  onSync,
}) => {
  const attention = sync.online ? null : '沒網路';
  const text = sync.busy ? '更新中' : (attention ?? (sync.stale ? '點這裡更新' : syncedText(lastSyncedAt)));
  return (
    <button
      onClick={onSync}
      disabled={sync.busy}
      aria-label={attention ?? `${text}，點一下立刻更新`}
      className={`ml-auto flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[14px] px-2 text-sm font-bold ${
        attention && !sync.busy ? 'bg-warn text-onWarn' : 'text-mute'
      }`}
    >
      {text}
      {(!attention || sync.busy) && (
        <RefreshCw className={`h-[18px] w-[18px] ${sync.busy ? 'animate-spin' : ''}`} />
      )}
    </button>
  );
};

const SyncNotice: React.FC<{
  sync: SyncStatus;
  onSync: (upload: boolean) => void;
  onOpenSettings: () => void;
}> = ({ sync, onSync, onOpenSettings }) => {
  const style =
    'mt-1.5 flex w-full items-center rounded-[14px] bg-warn px-3.5 py-2 text-left text-[15px] font-semibold text-onWarn';
  if (!sync.online) {
    return <p className={style}>沒有網路，照常記錄，連上後再上傳</p>;
  }
  if (sync.busy) return null;
  if (sync.error) {
    return (
      <button onClick={() => onSync(sync.needsLogin)} className={`${style} min-h-[44px]`}>
        {sync.error}
        <span className="ml-auto shrink-0 pl-3 underline">再試一次</span>
      </button>
    );
  }
  if (sync.needsLogin) {
    return (
      <button onClick={() => onSync(true)} className={`${style} min-h-[44px]`}>
        有 {sync.pending} 筆還沒上傳，點這裡登入
      </button>
    );
  }
  if (sync.needsSetup) {
    return (
      <button onClick={onOpenSettings} className={`${style} min-h-[44px]`}>
        有 {sync.pending} 筆只存在這台裝置，點這裡設定上傳
      </button>
    );
  }
  return null;
};
