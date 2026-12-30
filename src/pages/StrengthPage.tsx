import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Link2, X } from 'lucide-react';
import {
  ALL_MUSCLES,
  BAND_LEVELS,
  ExerciseDefinition,
  StrengthSetEntry,
  WorkoutTemplate,
  calculateEffectiveSets,
  calculateEstimated1RM,
} from '../types/fitness';
import { isOpposite } from '../data/exercises';
import {
  loadRestEndsAt,
  loadRestSec,
  loadWorkoutDraft,
  saveRestEndsAt,
  saveRestSec,
  saveWorkoutDraft,
} from '../services/localStore';
import { ExercisePicker, PickFor, Place, RestChoice, Rounds } from '../components/workout/ExercisePicker';
import { Stepper } from '../components/Stepper';
import {
  PastWorkout,
  Position,
  SetValues,
  WorkoutBlock,
  WorkoutDraft,
  WorkoutItem,
  addBlocks,
  changeRounds,
  completeSet,
  currentSet,
  doneCount,
  doneSets,
  draftEntries,
  dueItem,
  editCurrentSet,
  editSet,
  goToBlock,
  lastSetsOf,
  newBlock,
  pairBlock,
  pastWorkouts,
  planItem,
  recentPairs,
  removeBlock,
  repeatWorkout,
  restSavedSec,
  roundsOf,
  setText,
  setVolume,
  shortName,
  splitBlock,
  swapExercise,
  templateBlocks,
  totalDone,
  undoSet,
  usesWeight,
} from '../utils/workout';

interface StrengthPageProps {
  /** Day the workout belongs to; earlier days are written down without rest timers. */
  date: string;
  isToday: boolean;
  exercises: ExerciseDefinition[];
  templates: WorkoutTemplate[];
  strengthSets: StrengthSetEntry[];
  restedMuscles: string | null;
  onBack: () => void;
  onSave: (sets: StrengthSetEntry[], draft: WorkoutDraft) => void;
  onDiscard: (draft: WorkoutDraft) => void;
  onAddCustomExercise: (ex: ExerciseDefinition) => void;
}

type Screen = 'plan' | 'lift' | 'end';

const monthDay = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** 270 → 「4 分半」 */
function minutesText(seconds: number): string {
  const halves = Math.round(seconds / 30);
  const whole = Math.floor(halves / 2);
  if (whole === 0) return '半分鐘';
  return halves % 2 ? `${whole} 分半` : `${whole} 分鐘`;
}

const setsText = (ex: ExerciseDefinition, sets: Parameters<typeof setText>[1][]) =>
  sets.map((s) => setText(ex, s)).join('、');

export const StrengthPage: React.FC<StrengthPageProps> = (props) => {
  const { exercises, strengthSets } = props;
  const [draft, setDraft] = useState(loadWorkoutDraft);
  const [screen, setScreen] = useState<Screen>(draft && totalDone(draft) > 0 ? 'lift' : 'plan');
  const [pick, setPick] = useState<PickFor | null>(null);
  const [restSec, setRestSec] = useState(loadRestSec);
  const [restEndsAt, setRestEndsAt] = useState(loadRestEndsAt);

  const history = useMemo(() => pastWorkouts(strengthSets), [strengthSets]);
  // What was already lifted in this workout is the best guess when an exercise comes back.
  const past = useMemo(
    () => (draft ? pastWorkouts([...strengthSets, ...draftEntries(draft)]) : history),
    [strengthSets, history, draft],
  );
  const [place, setPlace] = useState<Place>(
    () => draft?.scene ?? strengthSets[strengthSets.length - 1]?.scene ?? '全部',
  );

  /** Saved at once, so closing the app never loses a set. */
  const update = (next: WorkoutDraft | null) => {
    setDraft(next);
    saveWorkoutDraft(next);
  };
  const rest = (seconds: number) => {
    const endsAt = seconds > 0 ? Date.now() + seconds * 1000 : 0;
    setRestEndsAt(endsAt);
    saveRestEndsAt(endsAt);
  };
  const chooseRest = (seconds: number) => {
    setRestSec(seconds);
    saveRestSec(seconds);
    if (draft) update({ ...draft, restSec: seconds });
  };

  const base = (): WorkoutDraft =>
    draft ?? {
      date: props.date,
      startedAt: props.isToday ? Date.now() : 0,
      scene: place === '全部' ? '健身房' : place,
      restSec,
      blocks: [],
      at: null,
    };

  /** Adds to the workout; starts it straight away when nothing else is waiting. */
  const add = (blocks: WorkoutBlock[]) => {
    const before = base();
    const next = addBlocks(before, blocks);
    if (before.at === null && next.at) {
      rest(0);
      setScreen('lift');
    }
    update(next);
  };
  const plan = (blocks: WorkoutBlock[]) => {
    update(addBlocks(base(), blocks));
    setScreen('plan');
  };
  const startPair = (a: ExerciseDefinition, b: ExerciseDefinition, rounds: number) =>
    add([newBlock([planItem(a, past, rounds), planItem(b, past, rounds)])]);

  const discard = () => {
    if (!draft) return;
    update(null);
    rest(0);
    props.onDiscard(draft);
  };
  const save = () => {
    if (!draft) return;
    saveWorkoutDraft(null);
    saveRestEndsAt(0);
    props.onSave(draftEntries(draft), draft);
  };

  const picker = pick && (
    <ExercisePicker
      pick={pick}
      exercises={exercises}
      past={past}
      place={place}
      onPlace={setPlace}
      restSec={restSec}
      onRestSec={chooseRest}
      startsNow={!draft?.at}
      onPair={(a, b, rounds) => {
        setPick(null);
        startPair(a, b, rounds);
      }}
      onPick={(ex) => {
        setPick(null);
        if (pick.kind === 'single') add([newBlock([planItem(ex, past)])]);
        else if (pick.kind === 'partner' && draft) update(pairBlock(draft, pick.block, ex, past));
        else if (pick.kind === 'swap' && draft?.at) update(swapExercise(draft, draft.at, ex, past));
      }}
      onCreate={props.onAddCustomExercise}
      onClose={() => setPick(null)}
    />
  );

  if (!draft) {
    return (
      <Shell onBack={props.onBack}>
        <StartView
          title={props.isToday ? '今天練什麼？' : `${monthDay(props.date)} 練了什麼？`}
          restedMuscles={props.isToday ? props.restedMuscles : null}
          past={history}
          exercises={exercises}
          templates={props.templates}
          onPick={setPick}
          onStartPair={startPair}
          onPlan={plan}
        />
        {picker}
      </Shell>
    );
  }

  if (screen === 'end') {
    return (
      <Shell onBack={props.onBack}>
        <EndView draft={draft} onSave={save} onMore={() => setScreen('lift')} />
      </Shell>
    );
  }

  if (screen === 'plan') {
    return (
      <Shell onBack={props.onBack}>
        <PlanView
          draft={draft}
          isToday={draft.date === props.date && props.isToday}
          onChange={update}
          onPick={setPick}
          restSec={restSec}
          onRestSec={chooseRest}
          onGo={(next) => {
            update(next);
            setScreen('lift');
          }}
          onDiscard={discard}
        />
        {picker}
      </Shell>
    );
  }

  return (
    <LiftView
      draft={draft}
      past={history}
      history={strengthSets}
      restEndsAt={restEndsAt}
      onBack={props.onBack}
      onPlan={() => setScreen('plan')}
      onEnd={() => {
        rest(0);
        setScreen('end');
      }}
      onChange={update}
      onRest={rest}
      onPick={setPick}
    >
      {picker}
    </LiftView>
  );
};

// ---- Frame ---------------------------------------------------------------------------------

const Shell: React.FC<{
  onBack: () => void;
  right?: React.ReactNode;
  resting?: boolean;
  children: React.ReactNode;
}> = ({ onBack, right, resting, children }) => (
  <div
    className={`safe-pt fixed inset-0 mx-auto flex max-w-[560px] flex-col ${resting ? 'bg-rest' : 'bg-canvas'}`}
  >
    <header className="flex shrink-0 items-center justify-between px-2 pr-4">
      <button
        onClick={onBack}
        className="flex min-h-[48px] items-center gap-1 rounded-[14px] pl-1 pr-3 text-[17px] font-bold"
      >
        <ChevronLeft className="h-6 w-6" />
        每日紀錄
      </button>
      {right}
    </header>
    {children}
  </div>
);

const Scroll: React.FC<{ align?: 'center' | 'end'; children: React.ReactNode }> = ({
  align,
  children,
}) => (
  <div
    className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 ${
      // Starts scrolled to the bottom on small phones, where the controls are.
      align === 'end' ? 'flex flex-col-reverse' : ''
    }`}
  >
    <div
      className={`flex min-h-full shrink-0 flex-col gap-2.5 pb-4 pt-1 ${
        align === 'center' ? 'justify-center' : align === 'end' ? 'justify-end' : ''
      }`}
    >
      {children}
    </div>
  </div>
);

const Footer: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="safe-pb grid shrink-0 gap-1 px-4 pt-2">{children}</div>
);

const MainButton: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({
  onClick,
  children,
}) => (
  <button
    onClick={onClick}
    className="min-h-[60px] rounded-2xl bg-ink px-4 text-[19px] font-bold text-canvas active:opacity-80"
  >
    {children}
  </button>
);

const SmallButton: React.FC<{
  onClick: () => void;
  label?: string;
  resting?: boolean;
  children: React.ReactNode;
}> = ({ onClick, label, resting, children }) => (
  <button
    onClick={onClick}
    aria-label={label}
    className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[15px] font-bold active:opacity-70 ${
      resting ? 'bg-canvas/60' : 'bg-elevated'
    }`}
  >
    {children}
  </button>
);

const PairLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="flex items-center gap-1.5 font-bold text-onPair">
    <Link2 className="h-5 w-5 shrink-0" aria-hidden="true" />
    {children}
  </span>
);

// ---- Before the workout --------------------------------------------------------------------

const StartView: React.FC<{
  title: string;
  restedMuscles: string | null;
  past: PastWorkout[];
  exercises: ExerciseDefinition[];
  templates: WorkoutTemplate[];
  onPick: (pick: PickFor) => void;
  onStartPair: (a: ExerciseDefinition, b: ExerciseDefinition, rounds: number) => void;
  onPlan: (blocks: WorkoutBlock[]) => void;
}> = ({ title, restedMuscles, past, exercises, templates, onPick, onStartPair, onPlan }) => {
  const pairs = useMemo(() => recentPairs(past, exercises), [past, exercises]);
  const last = past[0];
  const lastBlocks = useMemo(
    () => (last ? repeatWorkout(last, past, exercises) : []),
    [last, past, exercises],
  );
  const option = (key: string, name: string, detail: string, onClick: () => void) => (
    <button
      key={key}
      onClick={onClick}
      className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl bg-elevated px-4 py-2 text-left active:opacity-80"
    >
      <span>
        <b className="block leading-snug">{name}</b>
        <span className="text-[15px] text-mute">{detail}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0" />
    </button>
  );

  return (
    <Scroll>
      <h1 className="text-[28px] font-extrabold leading-tight">{title}</h1>
      {restedMuscles && <p className="text-mute">{restedMuscles}，可以練</p>}
      <button
        onClick={() => onPick({ kind: 'pair' })}
        className="mt-1 flex min-h-[96px] items-center gap-3.5 rounded-[20px] bg-move px-5 text-left text-onFill active:opacity-80"
      >
        <Link2 className="h-8 w-8 shrink-0" aria-hidden="true" />
        <span>
          <b className="block text-[22px] font-extrabold leading-tight">做超級組</b>
          自己挑兩個動作，交替做
        </span>
      </button>
      <button
        onClick={() => onPick({ kind: 'single' })}
        className="min-h-[60px] rounded-[20px] bg-elevated px-5 text-left text-lg font-bold active:opacity-80"
      >
        只做一個動作
      </button>

      {pairs.length > 0 && (
        <section className="mt-3 grid gap-2">
          <h2 className="font-bold">做過的超級組，點一下就開始</h2>
          {pairs.map((p) =>
            option(
              p.exercises.map((x) => x.id).join(),
              p.exercises.map((x) => shortName(x.name)).join(' ＋ '),
              `${monthDay(p.date)} 做了 ${p.rounds} 輪`,
              () => onStartPair(p.exercises[0], p.exercises[1], p.rounds),
            ),
          )}
        </section>
      )}

      <section className="mt-3 grid gap-2">
        <h2 className="font-bold">整份課表</h2>
        {lastBlocks.length > 0 &&
          option(
            'last',
            '跟上次一樣',
            `${monthDay(last.date)}，${lastBlocks.flatMap((b) => b.items).length} 個動作`,
            () => onPlan(lastBlocks),
          )}
        {templates.map((t) =>
          option(t.id, t.name, `${t.exerciseIds.length} 個動作，${t.muscleGroups.join('、')}`, () =>
            onPlan(templateBlocks(t, past, exercises)),
          ),
        )}
      </section>
    </Scroll>
  );
};

const PlanView: React.FC<{
  draft: WorkoutDraft;
  isToday: boolean;
  restSec: number;
  onRestSec: (seconds: number) => void;
  onChange: (draft: WorkoutDraft) => void;
  onPick: (pick: PickFor) => void;
  onGo: (draft: WorkoutDraft) => void;
  onDiscard: () => void;
}> = ({ draft, isToday, restSec, onRestSec, onChange, onPick, onGo, onDiscard }) => {
  const started = totalDone(draft) > 0;
  const untouched = (b: WorkoutBlock) => b.items.every((i) => doneCount(i) === 0);
  const singles = draft.blocks.filter((b) => b.items.length === 1 && untouched(b));
  // One suggestion at a time keeps the plan readable.
  const match = singles
    .flatMap((a, i) => singles.slice(i + 1).map((b) => [a, b] as const))
    .find(([a, b]) => isOpposite(a.items[0].ex, b.items[0].ex));

  const line = (item: WorkoutItem) => {
    const done = doneCount(item);
    return (
      <div key={item.ex.id}>
        <b className="block text-[17px] leading-snug">{shortName(item.ex.name)}</b>
        <span className="text-[15px] text-mute">
          {item.ex.primaryMuscle}，{setText(item.ex, currentSet(item))}
          {done > 0 && `，做了 ${done} 組`}
        </span>
      </div>
    );
  };

  return (
    <>
      <Scroll>
        <h1 className="text-[28px] font-extrabold leading-tight">
          {isToday ? '今天的課表' : `${monthDay(draft.date)} 的課表`}
        </h1>
        {draft.blocks.map((block) => {
          const pair = block.items.length === 2;
          const finished = dueItem(block) === null;
          const least = Math.max(1, ...block.items.map(doneCount));
          return (
            <React.Fragment key={block.id}>
              <section className={`grid gap-2 rounded-[20px] p-3.5 ${pair ? 'bg-pair' : 'bg-elevated'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="grid min-w-0 gap-1.5">
                    {pair && <PairLabel>超級組，交替做</PairLabel>}
                    {block.items.map(line)}
                  </div>
                  {untouched(block) && (
                    <button
                      onClick={() => onChange(removeBlock(draft, block.id))}
                      aria-label={`移除${block.items.map((i) => shortName(i.ex.name)).join('和')}`}
                      className="-mr-1.5 -mt-1.5 grid h-11 w-11 shrink-0 place-items-center"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  )}
                </div>
                {pair && !finished && (
                  <p className="text-[15px] text-mute">
                    比分開做少休息約 {minutesText(restSavedSec([block], restSec, true))}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Rounds
                    value={roundsOf(block)}
                    min={least}
                    unit={pair ? '輪' : '組'}
                    onChange={(n) => onChange(changeRounds(draft, block.id, n > roundsOf(block) ? 1 : -1))}
                  />
                  <span className="flex gap-2">
                    {pair ? (
                      <PlanButton onClick={() => onChange(splitBlock(draft, block.id))}>拆開</PlanButton>
                    ) : (
                      !finished && (
                        <PlanButton
                          onClick={() => onPick({ kind: 'partner', block: block.id, of: block.items[0].ex })}
                        >
                          <Link2 className="h-4 w-4" aria-hidden="true" />
                          配超級組
                        </PlanButton>
                      )
                    )}
                    {finished ? (
                      <span className="self-center px-1 text-[15px] font-bold">做完了</span>
                    ) : (
                      block.id !== draft.at?.block && (
                        <PlanButton onClick={() => onGo(goToBlock(draft, block.id))}>先做這個</PlanButton>
                      )
                    )}
                  </span>
                </div>
              </section>
              {match?.[0] === block && (
                <div className="flex items-center justify-between gap-3 rounded-[20px] bg-pair p-3 pl-4 font-semibold">
                  和{shortName(match[1].items[0].ex.name)}是相反的肌群，要交替做嗎？
                  <button
                    onClick={() => onChange(pairBlock(draft, block.id, match[1].items[0].ex, []))}
                    className="min-h-[44px] shrink-0 rounded-xl bg-move px-3.5 font-bold text-onFill"
                  >
                    配起來
                  </button>
                </div>
              )}
            </React.Fragment>
          );
        })}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => onPick({ kind: 'pair' })}
            className="flex min-h-[52px] items-center justify-center gap-1.5 rounded-2xl bg-pairOn font-bold text-ink"
          >
            <Link2 className="h-5 w-5" aria-hidden="true" />
            加超級組
          </button>
          <button
            onClick={() => onPick({ kind: 'single' })}
            className="min-h-[52px] rounded-2xl bg-elevated font-bold"
          >
            加一個動作
          </button>
        </div>
        {isToday && (
          <div className="mt-1 flex justify-end">
            <RestChoice value={restSec} onChange={onRestSec} />
          </div>
        )}
      </Scroll>
      <Footer>
        <MainButton onClick={() => onGo(draft)}>{started ? '回去繼續' : '開始'}</MainButton>
        <button onClick={onDiscard} className="min-h-[44px] font-bold">
          {started ? '不要這次的紀錄' : '不練了'}
        </button>
      </Footer>
    </>
  );
};

const PlanButton: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({
  onClick,
  children,
}) => (
  <button
    onClick={onClick}
    className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-canvas/70 px-3 text-[15px] font-bold ring-1 ring-borderSubtle active:opacity-70"
  >
    {children}
  </button>
);

// ---- During the workout --------------------------------------------------------------------

const LiftView: React.FC<{
  draft: WorkoutDraft;
  /** Earlier workouts, without this one. */
  past: PastWorkout[];
  history: StrengthSetEntry[];
  restEndsAt: number;
  onBack: () => void;
  onPlan: () => void;
  onEnd: () => void;
  onChange: (draft: WorkoutDraft) => void;
  onRest: (seconds: number) => void;
  onPick: (pick: PickFor) => void;
  children: React.ReactNode;
}> = ({ draft, past, history, restEndsAt, onBack, onPlan, onEnd, onChange, onRest, onPick, children }) => {
  const restLeft = useCountdown(restEndsAt);
  const [fix, setFix] = useState<{ pos: Position; setId: string } | null>(null);
  /** Block of the set done last: its sets can be corrected during the rest. */
  const [lastDone, setLastDone] = useState<Position | null>(null);

  const find = (pos: Position | null) => {
    const block = draft.blocks.find((b) => b.id === pos?.block);
    const item = pos ? block?.items[pos.item] : undefined;
    return block && item ? { block, item } : null;
  };
  const now = find(draft.at);
  const started = totalDone(draft) > 0;
  const fixing = fix && find(fix.pos);
  const fixedSet = fixing?.item.sets.find((s) => s.id === fix?.setId);
  const resting = restLeft > 0 && !fixedSet && now !== null;

  // Always takes its space, so the main button does not move between sets.
  const endLink = (
    <button
      onClick={onEnd}
      className={`min-h-[44px] font-bold underline underline-offset-4 ${started ? '' : 'invisible'}`}
    >
      結束重訓
    </button>
  );
  const planButton = (
    <SmallButton onClick={onPlan} resting={resting}>
      課表
    </SmallButton>
  );
  const chip = (pos: Position, item: WorkoutItem, setId: string, text: string) => (
    <SmallButton
      key={setId}
      resting={resting}
      label={`修改${shortName(item.ex.name)} ${text}`}
      onClick={() => setFix({ pos, setId })}
    >
      {text}
    </SmallButton>
  );

  if (fix && fixing && fixedSet) {
    const { item } = fixing;
    return (
      <Shell onBack={onBack}>
        <Scroll align="center">
          {restLeft > 0 && <p className="font-semibold text-mute">休息還有 {clock(restLeft)}</p>}
          <h1 className="text-[28px] font-extrabold leading-tight">
            改{shortName(item.ex.name)}第 {doneSets(item).indexOf(fixedSet) + 1} 組
          </h1>
          <SetSteppers
            key={fixedSet.id}
            ex={item.ex}
            values={fixedSet}
            onChange={(values) =>
              onChange(editSet(draft, fix.pos, fix.setId, { ...fixedSet, ...values }))
            }
          />
        </Scroll>
        <Footer>
          <MainButton onClick={() => setFix(null)}>改好了</MainButton>
          <button
            onClick={() => {
              onChange(undoSet(draft, fix.pos, fix.setId));
              onRest(0);
              setFix(null);
            }}
            className="min-h-[44px] font-bold text-alert"
          >
            這組沒做，拿掉
          </button>
        </Footer>
      </Shell>
    );
  }

  if (!draft.at || !now) {
    const lastBlock = draft.blocks[draft.blocks.length - 1];
    return (
      <Shell onBack={onBack} right={planButton}>
        <Scroll align="center">
          <h1 className="text-[28px] font-extrabold leading-tight">課表都做完了</h1>
          <p className="text-mute">
            共 {totalDone(draft)} 組。
            {restLeft > 0 && `要繼續的話，再休息 ${clock(restLeft)}。`}
          </p>
          <button
            onClick={() => onPick({ kind: 'pair' })}
            className="mt-2 flex min-h-[68px] items-center gap-3 rounded-[20px] bg-move px-5 text-left text-lg font-bold text-onFill active:opacity-80"
          >
            <Link2 className="h-6 w-6 shrink-0" aria-hidden="true" />
            再挑一個超級組
          </button>
          <button
            onClick={() => onPick({ kind: 'single' })}
            className="min-h-[60px] rounded-[20px] bg-elevated px-5 text-left text-lg font-bold active:opacity-80"
          >
            再做一個動作
          </button>
          {lastBlock && (
            <button
              onClick={() => onChange(changeRounds(draft, lastBlock.id, 1))}
              className="min-h-[60px] rounded-[20px] bg-elevated px-5 text-left text-lg font-bold active:opacity-80"
            >
              剛才的再加一{lastBlock.items.length === 2 ? '輪' : '組'}
            </button>
          )}
        </Scroll>
        <Footer>
          <MainButton onClick={onEnd}>結束重訓</MainButton>
        </Footer>
        {children}
      </Shell>
    );
  }

  const { block, item } = now;
  const at = draft.at;
  const pair = block.items.length === 2;
  const rounds = roundsOf(block);
  const round = Math.min(...block.items.map(doneCount)) + 1;
  const partner = pair ? block.items[1 - at.item] : null;
  const partnerFollows = partner !== null && doneCount(partner) < Math.min(doneCount(item) + 1, partner.sets.length);
  const index = draft.blocks.indexOf(block);
  const go = (step: 1 | -1) => {
    const target = draft.blocks[index + step];
    if (target) onChange(goToBlock(draft, target.id));
  };
  const canGo = (step: 1 | -1) => {
    const target = draft.blocks[index + step];
    return Boolean(target && dueItem(target) !== null);
  };
  const last = lastSetsOf(past, item.ex.id);

  const finishSet = () => {
    const { draft: next, rest } = completeSet(draft, at);
    onChange(next);
    setLastDone(at);
    onRest(rest && draft.startedAt ? draft.restSec : 0);
  };

  const recent = find(lastDone);
  const records = resting && recent ? recordsIn(recent.block, history) : [];

  return (
    <Shell onBack={onBack} right={planButton} resting={resting}>
      {draft.blocks.length > 1 && (
        <div className="flex shrink-0 items-center justify-center gap-1 text-[15px] font-semibold">
          <NavButton label="上一項" disabled={!canGo(-1)} onClick={() => go(-1)}>
            <ChevronLeft className="h-5 w-5" />
          </NavButton>
          第 {index + 1} 項，共 {draft.blocks.length} 項
          <NavButton label="下一項" disabled={!canGo(1)} onClick={() => go(1)}>
            <ChevronRight className="h-5 w-5" />
          </NavButton>
        </div>
      )}
      <Scroll align={resting ? 'center' : 'end'}>
        {pair && (
          <>
            <PairLabel>
              超級組，第 {round} 輪，共 {rounds} 輪
            </PairLabel>
            <div className="grid gap-1.5">
              {block.items.map((x, i) => {
                const on = i === at.item;
                const finished = doneCount(x) >= x.sets.length;
                const ahead = !on && doneCount(x) > doneCount(item);
                return (
                  <button
                    key={x.ex.id}
                    disabled={finished}
                    aria-pressed={on}
                    onClick={() => onChange({ ...draft, at: { ...at, item: i } })}
                    className={`flex min-h-[52px] items-center gap-2.5 rounded-2xl px-3.5 text-left ${
                      on ? 'bg-pairOn' : resting ? 'bg-canvas/60' : 'bg-elevated'
                    }`}
                  >
                    <span className="w-[46px] shrink-0 text-sm font-bold">
                      {finished ? '做完' : on ? (resting ? '下一個' : '現在') : ahead ? '做過了' : '接著'}
                    </span>
                    <b className="min-w-0 flex-1 truncate">{shortName(x.ex.name)}</b>
                    <span className="shrink-0 tabular-nums">
                      {doneCount(x)} / {x.sets.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {resting ? (
          <>
            {!pair && (
              <p className="text-lg font-semibold">
                下一組：{shortName(item.ex.name)}　{setText(item.ex, currentSet(item))}
              </p>
            )}
            {recent && lastDone && (
              <div className="flex flex-wrap items-center gap-1.5 text-[15px]">
                <span className="w-full">剛才做的，點一下可以改</span>
                {recent.block.items.map((x, i) => {
                  const done = doneSets(x);
                  const latest = done[done.length - 1];
                  return (
                    latest &&
                    chip(
                      { block: recent.block.id, item: i },
                      x,
                      latest.id,
                      recent.block.items.length === 2
                        ? `${shortName(x.ex.name)} ${setText(x.ex, latest)}`
                        : setText(x.ex, latest),
                    )
                  );
                })}
              </div>
            )}
            {records.map((text) => (
              <p key={text} className="font-bold">
                {text}
              </p>
            ))}
            <p role="timer" className="text-[92px] font-extrabold leading-none tabular-nums">
              {clock(restLeft)}
            </p>
            <div className="flex items-center gap-3 text-[17px]">
              {recent?.block.items.length === 2 ? '這輪做完，休息' : '休息中'}
              <SmallButton
                resting
                onClick={() => onRest(restLeft + 30)}
              >
                多休 30 秒
              </SmallButton>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-[28px] font-extrabold leading-tight">{shortName(item.ex.name)}</h1>
              <SmallButton
                onClick={() => onPick({ kind: 'swap', old: item.ex, partner: partner?.ex })}
              >
                換動作
              </SmallButton>
            </div>
            <p className="-mt-1 text-mute">
              {!pair && `第 ${doneCount(item) + 1} 組，共 ${item.sets.length} 組。`}
              {last.length > 0 ? `上次 ${setsText(item.ex, last)}` : '第一次做這個動作'}
            </p>
            {doneCount(item) > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[15px]">
                這次 {doneSets(item).map((s) => chip(at, item, s.id, setText(item.ex, s)))}
              </div>
            )}
            <SetSteppers
              key={currentSet(item).id}
              ex={item.ex}
              values={currentSet(item)}
              onChange={(values) => onChange(editCurrentSet(draft, at, values))}
            />
          </>
        )}
      </Scroll>
      <Footer>
        {resting ? (
          <MainButton onClick={() => onRest(0)}>
            不休息了，{pair && round > 1 ? '下一輪' : pair ? '開始' : '下一組'}
          </MainButton>
        ) : (
          <MainButton onClick={finishSet}>
            {partnerFollows
              ? '完成，馬上換下一個'
              : !draft.startedAt
                ? '完成這組'
                : pair
                  ? '完成這輪，休息'
                  : '完成這組，休息'}
          </MainButton>
        )}
        {endLink}
      </Footer>
      {children}
    </Shell>
  );
};

const NavButton: React.FC<{
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, disabled, onClick, children }) => (
  <button
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    className="grid h-11 w-11 place-items-center disabled:opacity-30"
  >
    {children}
  </button>
);

/** Weight or band, and repetitions or seconds. */
const SetSteppers: React.FC<{
  ex: ExerciseDefinition;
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

/** Seconds left until `endsAt`. Based on the clock, so locking the phone does not stop it. */
function useCountdown(endsAt: number): number {
  const [, tick] = useState(0);
  useEffect(() => {
    if (endsAt <= Date.now()) return;
    const timer = setInterval(() => {
      tick((n) => n + 1);
      if (Date.now() >= endsAt) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [endsAt]);
  // Read the clock on every render: a remembered time would show too many seconds at first.
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000 - 0.05));
}

/** Exercises whose set just now beats everything before it, in earlier workouts and in this one. */
function recordsIn(block: WorkoutBlock, history: StrengthSetEntry[]): string[] {
  return block.items.flatMap(({ ex, sets }) => {
    const estimate = (s: { weightKg: number; reps: number }) =>
      calculateEstimated1RM(s.weightKg, s.reps, ex.isTimeBased);
    const done = sets.filter((s) => s.completed);
    const latest = done.pop();
    const earlier = history.filter((s) => s.exerciseId === ex.id && s.weightKg > 0);
    if (!latest || !usesWeight(ex) || earlier.length === 0) return [];
    const now = estimate(latest);
    return now > Math.max(...[...earlier, ...done].map(estimate))
      ? [`${shortName(ex.name)}破紀錄了！預估最大重量 ${now} 公斤`]
      : [];
  });
}

// ---- After the workout ---------------------------------------------------------------------

const EndView: React.FC<{
  draft: WorkoutDraft;
  onSave: () => void;
  onMore: () => void;
}> = ({ draft, onSave, onMore }) => {
  const entries = useMemo(() => draftEntries(draft), [draft]);
  const effective = calculateEffectiveSets(entries);
  const volume = draft.blocks
    .flatMap((b) => b.items)
    .reduce((sum, i) => sum + doneSets(i).reduce((n, s) => n + setVolume(i.ex, s), 0), 0);
  const saved = draft.startedAt ? restSavedSec(draft.blocks, draft.restSec) : 0;
  const blocks = draft.blocks.filter((b) => b.items.some((i) => doneCount(i) > 0));

  return (
    <>
      <Scroll>
        <h1 className="text-[28px] font-extrabold leading-tight">練完了，共 {entries.length} 組</h1>
        <p className="text-[17px]">
          {volume > 0 && `總重量 ${Math.round(volume).toLocaleString()} 公斤。`}
          {saved > 0 && `超級組幫你少休息約 ${minutesText(saved)}。`}
        </p>
        {blocks.map((b) => {
          const items = b.items.filter((i) => doneCount(i) > 0);
          return (
            <section
              key={b.id}
              className={`grid gap-1.5 rounded-[20px] p-3.5 ${items.length === 2 ? 'bg-pair' : 'bg-elevated'}`}
            >
              {items.length === 2 && <PairLabel>超級組</PairLabel>}
              {items.map((i) => (
                <div key={i.ex.id}>
                  <b className="block text-[17px] leading-snug">{shortName(i.ex.name)}</b>
                  <span>{setsText(i.ex, doneSets(i))}</span>
                </div>
              ))}
            </section>
          );
        })}
        <p className="text-[15px] text-mute">
          有效組數：
          {ALL_MUSCLES.filter((m) => effective[m] > 0)
            .map((m) => `${m} ${effective[m]}`)
            .join('、')}
          。順帶練到的肌群算半組。
        </p>
      </Scroll>
      <Footer>
        <MainButton onClick={onSave}>存好，回到每日紀錄</MainButton>
        <button onClick={onMore} className="min-h-[44px] font-bold">
          還要再做
        </button>
      </Footer>
    </>
  );
};
