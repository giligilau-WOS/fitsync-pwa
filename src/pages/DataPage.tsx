import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { AppSettings, BodyMetricEntry, latestMeasured, normalizeTime } from '../types/fitness';
import {
  BODY_METRICS,
  BodyMetric,
  DataTab,
  DayValue,
  Insight,
  Insights,
  Range,
  bodySeries,
  buildInsights,
  foodDay,
  metricInsight,
  rangeStart,
  strengthInsight,
  weightedExercises,
} from '../utils/insights';
import { SessionRef } from '../utils/moves';
import { Records } from '../utils/today';
import { monthDay, useToday } from '../utils/localDate';
import { parseOkokCsvText } from '../services/localStore';
import { Sheet } from '../components/Sheet';
import { SessionLog } from '../components/data/SessionLog';
import { TimeBars, TimeChart } from '../components/data/TimeChart';
import {
  Choices,
  Figures,
  InsightCard,
  Progress,
  WIDE_BUTTON,
  unbroken,
} from '../components/data/InsightCard';

interface DataPageProps {
  tab: DataTab;
  onTab: (tab: DataTab) => void;
  /** Start at the chart of this session. */
  exercise?: SessionRef;
  records: Records;
  settings: AppSettings;
  /** Opens a day on the daily page, where its records can be changed. */
  onOpenDay: (date: string) => void;
  onOpenWorkout: () => void;
  onImportBody: (entries: BodyMetricEntry[]) => void;
  onMessage: (text: string) => void;
}

/** Everything the app can tell from the records: conclusions first, in large type. */
export const DataPage: React.FC<DataPageProps> = (props) => {
  const { tab, onTab, records, settings } = props;
  const today = useToday();
  const insights = useMemo(
    () => buildInsights(records, settings, today),
    [records, settings, today],
  );
  const target = useRef<string | null>(props.exercise ? 'log' : null);

  useEffect(() => {
    const el = target.current && document.getElementById(`data-${target.current}`);
    target.current = null;
    if (el) el.scrollIntoView({ block: 'start' });
    else window.scrollTo({ top: 0 });
  }, [tab]);

  const open = (next: DataTab, card: string) => {
    target.current = card;
    onTab(next);
  };

  if (tab === 'body') return <BodyTab {...props} insights={insights} today={today} />;
  if (tab === 'food') return <FoodTab {...props} insights={insights} />;
  if (tab === 'training') return <TrainingTab {...props} insights={insights} today={today} />;
  return <MainTab insights={insights} onOpen={open} />;
};

// ---- Overview ------------------------------------------------------------------------------

const MainTab: React.FC<{
  insights: Insights;
  onOpen: (tab: DataTab, card: string) => void;
}> = ({ insights: { advice, ready, pending }, onOpen }) => (
  <>
    {advice ? (
      <div className="mb-2 rounded-[20px] bg-elevated px-[18px] py-4">
        <p className="text-base text-mute">這週可以調整的一件事</p>
        <p className="mb-1.5 mt-0.5 headline text-[26px] font-extrabold leading-tight">
          {unbroken(advice.title)}
        </p>
        <p className="text-[17px] leading-relaxed">{advice.text}</p>
      </div>
    ) : (
      ready.length === 0 && (
        <>
          <h2 className="mt-1 text-[28px] font-extrabold leading-tight">再記幾天就能分析</h2>
          <p className="mb-3 mt-1.5 text-[17px] text-mute">
            每天量體重、記餐點和運動，這裡會自己長出結論。
          </p>
        </>
      )
    )}
    {ready.map(({ tab, target, insight }) => (
      <button
        key={target}
        onClick={() => onOpen(tab, target)}
        className="flex w-full items-center gap-2 border-t border-borderSubtle py-4 text-left first:border-t-0 active:opacity-70"
      >
        <span className="min-w-0 flex-1">
          <b className="headline block text-[22px] font-extrabold leading-tight">
            {unbroken(insight.title)}
          </b>
          <span className="mt-1 block text-[17px] leading-snug text-mute">{insight.brief}</span>
        </span>
        <ChevronRight className="h-6 w-6 shrink-0 text-mute" />
      </button>
    ))}
    {pending.length > 0 && (
      <section className="mt-2 border-t border-borderSubtle pt-5">
        {(ready.length > 0 || advice) && (
          <h2 className="mb-1 text-[17px] font-bold text-mute">還在累積的</h2>
        )}
        {pending.map(({ target, insight }) => (
          <div key={target} className="py-3">
            <p className="headline text-lg font-bold leading-snug">{unbroken(insight.title)}</p>
            <Progress pct={insight.waiting!.pct} />
          </div>
        ))}
      </section>
    )}
  </>
);

// ---- Body ----------------------------------------------------------------------------------

const MAIN_METRICS: BodyMetric[] = ['weightKg', 'bodyFatPct', 'skeletalMuscleKg'];
const RANGES: { key: Range; label: string }[] = [
  { key: 30, label: '一個月' },
  { key: 90, label: '三個月' },
  { key: 'all', label: '全部' },
];

type Overlay = 'none' | 'cardio' | 'strength';
const OVERLAYS: { key: Overlay; label: string }[] = [
  { key: 'none', label: '不加' },
  { key: 'cardio', label: '有氧' },
  { key: 'strength', label: '重訓' },
];

function totalsByDay<T extends { date: string }>(
  list: T[],
  value: (x: T) => number,
  from: string,
  to: string,
): DayValue[] {
  const days = new Map<string, number>();
  for (const x of list) {
    if (x.date >= from && x.date <= to) days.set(x.date, (days.get(x.date) ?? 0) + value(x));
  }
  return [...days.entries()]
    .filter(([, v]) => v > 0)
    .map(([date, v]) => ({ date, value: v }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

type TabProps = DataPageProps & { insights: Insights };

const BodyTab: React.FC<TabProps & { today: string }> = ({
  records,
  settings,
  insights,
  today,
  onOpenDay,
  onImportBody,
  onMessage,
}) => {
  const [metric, setMetric] = useState<BodyMetric>('weightKg');
  const [showAll, setShowAll] = useState(false);
  const extra = MAIN_METRICS.includes(metric) ? null : BODY_METRICS.find((m) => m.key === metric)!;

  const importCsv = async (file: File) => {
    try {
      const entries = parseOkokCsvText(await file.text());
      if (entries.length === 0) {
        onMessage('檔案裡找不到 OKOK 格式的資料');
        return;
      }
      onImportBody(entries);
      onMessage(`匯入了 ${entries.length} 筆體重`);
    } catch {
      onMessage('這個檔案打不開，請換一個再試');
    }
  };

  return (
    <>
      <section id="data-weight" className="pb-6">
        {extra ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-elevated py-1.5 pl-4 pr-1.5 text-[17px] font-bold">
            {extra.label}
            <button
              onClick={() => setMetric('weightKg')}
              className="min-h-[44px] rounded-xl bg-canvas px-4"
            >
              回到體重
            </button>
          </div>
        ) : (
          <div
            role="group"
            aria-label="要看哪一項"
            className="flex gap-1 rounded-2xl bg-elevated p-1"
          >
            {MAIN_METRICS.map((key) => (
              <button
                key={key}
                aria-pressed={key === metric}
                onClick={() => setMetric(key)}
                className={`min-h-[46px] flex-1 rounded-xl text-[17px] font-bold ${
                  key === metric ? 'seg-on' : ''
                }`}
              >
                {BODY_METRICS.find((m) => m.key === key)!.label}
              </button>
            ))}
          </div>
        )}
        <MetricChart metric={metric} records={records} settings={settings} today={today} />
      </section>

      <InsightCard id="goal" insight={insights.goal} />
      <InsightCard id="quality" insight={insights.quality} />
      <InsightCard id="water" insight={insights.water} />
      <InsightCard id="shape" insight={insights.shape}>
        <button onClick={() => setShowAll(true)} className={`mt-3.5 ${WIDE_BUTTON}`}>
          看全部體組成
        </button>
      </InsightCard>
      <WeighIns body={records.body} onOpenDay={onOpenDay} onFile={importCsv} />

      {showAll && (
        <AllMetrics
          body={records.body}
          onPick={(key) => {
            setMetric(key);
            setShowAll(false);
            window.scrollTo({ top: 0 });
          }}
          onClose={() => setShowAll(false)}
        />
      )}
    </>
  );
};

const amount = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });

const MetricChart: React.FC<{
  metric: BodyMetric;
  records: Records;
  settings: AppSettings;
  today: string;
}> = ({ metric, records, settings, today }) => {
  const [range, setRange] = useState<Range>(30);
  const [overlay, setOverlay] = useState<Overlay>('none');
  const [picked, setPicked] = useState<string | null>(null);

  const { label, unit } = BODY_METRICS.find((m) => m.key === metric)!;
  const from = useMemo(() => rangeStart(records.body, range, today), [records.body, range, today]);
  const { readings, averages } = useMemo(
    () => bodySeries(records.body, metric, from, today),
    [records.body, metric, from, today],
  );
  const insight = useMemo(
    () => metricInsight(records.body, metric, range, settings.targetWeightKg, today),
    [records.body, metric, range, settings.targetWeightKg, today],
  );
  const training = useMemo(
    () => ({
      cardio: totalsByDay(records.cardio, (c) => c.activeKcal, from, today),
      strength: totalsByDay(records.strength, (s) => s.volumeKg, from, today),
    }),
    [records.cardio, records.strength, from, today],
  );
  const bars = overlay === 'none' ? [] : training[overlay];
  const barUnit = overlay === 'cardio' ? '大卡' : '公斤';
  const barName = overlay === 'cardio' ? '有氧' : '重訓';

  // Every day with a weigh-in or a workout can be picked, also when only one of them was logged.
  const days = [...new Set([...readings, ...bars].map((p) => p.date))].sort();
  const day = picked && days.includes(picked) ? picked : days[days.length - 1];
  const reading = readings.find((p) => p.date === day);
  const bar = bars.find((p) => p.date === day);
  const value = reading
    ? `${unit === '公斤' ? reading.value.toFixed(1) : amount(reading.value)}${unit === '%' ? '%' : ` ${unit}`}`.trim()
    : '';
  const barText =
    overlay === 'none'
      ? ''
      : bar
        ? `，${barName} ${amount(bar.value)} ${barUnit}`
        : `，沒做${barName}`;
  const valueText = day ? `${monthDay(day)}：${value || `沒量${label}`}${barText}` : '';
  const shared = { from, to: today, days, selected: day, onSelect: setPicked, valueText };

  return (
    <>
      <h2 className="headline mt-4 text-[26px] font-extrabold leading-tight">
        {unbroken(insight.title)}
      </h2>
      <p className="mt-1 text-[15px] text-mute">{insight.term}</p>
      {insight.waiting && <Progress pct={insight.waiting.pct} />}
      {readings.length > 0 && (
        <>
          <p className="mb-1 mt-3 min-h-[28px] text-[17px]" role="status">
            {monthDay(day)}：<b className="text-xl font-extrabold">{value || `沒量${label}`}</b>
            {barText}
          </p>
          <TimeChart
            {...shared}
            label={`${label}的變化，左右移動看每一天`}
            readings={readings}
            line={averages}
            colour="stroke-chartBody"
            endText="今天"
          />
          <p className="mt-1 text-[15px] text-mute">
            點是每次量的，綠線是 7 天平均。點圖看每一天。
          </p>
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Choices label="看多久" options={RANGES} value={range} onChange={setRange} />
      </div>
      {readings.length > 0 && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[17px] text-mute">一起看</span>
            <Choices
              label="一起看運動量"
              options={OVERLAYS}
              value={overlay}
              onChange={setOverlay}
            />
          </div>
          {overlay !== 'none' &&
            (bars.length === 0 ? (
              <p className="mt-3 text-[17px] text-mute">這段時間沒有{barName}的紀錄。</p>
            ) : (
              <>
                <p className="mb-1 mt-3 text-[17px] text-mute">
                  {monthDay(day)}：
                  <b className="font-extrabold text-ink">
                    {bar ? `${barName} ${amount(bar.value)} ${barUnit}` : `沒做${barName}`}
                  </b>
                  （最高 {amount(Math.max(...bars.map((b) => b.value)))}）
                </p>
                <TimeBars
                  {...shared}
                  label={`每天的${barName}量，左右移動看每一天`}
                  values={bars}
                />
              </>
            ))}
        </>
      )}
    </>
  );
};

const AllMetrics: React.FC<{
  body: BodyMetricEntry[];
  onPick: (key: BodyMetric) => void;
  onClose: () => void;
}> = ({ body, onPick, onClose }) => {
  const sorted = [...body].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  return (
    <Sheet title="全部體組成" onClose={onClose}>
      <p className="mb-2 text-[15px] text-mute">每一項最近一次量到的數字，點一項看它的變化。</p>
      {BODY_METRICS.map(({ key, label, unit }) => {
        const entry = latestMeasured(sorted, key);
        return (
          <button
            key={key}
            type="button"
            disabled={!entry}
            onClick={() => onPick(key)}
            className="flex min-h-[54px] w-full items-center justify-between gap-3 border-t border-borderSubtle py-1.5 text-left disabled:text-mute"
          >
            <span className="text-[17px]">
              {label}
              {entry && entry.date !== latest.date && (
                <span className="block text-[15px] text-mute">{monthDay(entry.date)} 量的</span>
              )}
            </span>
            {entry ? (
              <b className="whitespace-nowrap text-2xl font-extrabold tabular-nums">
                {amount(entry[key])}
                <small className="ml-1 text-base font-medium text-mute">{unit}</small>
              </b>
            ) : (
              <span className="text-base">沒量過</span>
            )}
          </button>
        );
      })}
    </Sheet>
  );
};

/** Rows that open the day they belong to. */
const RecordList: React.FC<{
  title: string;
  rows: { key: string; date: string; text: string; right: string }[];
  onOpenDay: (date: string) => void;
  children?: React.ReactNode;
}> = ({ title, rows, onOpenDay, children }) => {
  const [limit, setLimit] = useState(5);
  return (
    <section className="border-t border-borderSubtle py-6">
      <h2 className="text-2xl font-extrabold leading-tight">{title}</h2>
      <p className="mb-2 mt-1 text-[15px] text-mute">
        {rows.length > 0 ? '點一筆會打開那一天，可以修改或刪除。' : '還沒有紀錄。'}
      </p>
      {rows.slice(0, limit).map((r) => (
        <button
          key={r.key}
          onClick={() => onOpenDay(r.date)}
          className="flex min-h-[56px] w-full items-center gap-3 border-t border-borderSubtle py-2 text-left text-[17px] active:opacity-70"
        >
          <span className="w-14 shrink-0 tabular-nums text-mute">{monthDay(r.date)}</span>
          <b className="min-w-0 flex-1">{r.text}</b>
          <span className="shrink-0 text-mute">{r.right}</span>
          <ChevronRight className="-ml-1 h-5 w-5 shrink-0 text-mute" />
        </button>
      ))}
      {rows.length > limit && (
        <button onClick={() => setLimit(limit + 20)} className={`mt-2 ${WIDE_BUTTON}`}>
          看更早的紀錄
        </button>
      )}
      {children}
    </section>
  );
};

const WeighIns: React.FC<{
  body: BodyMetricEntry[];
  onOpenDay: (date: string) => void;
  onFile: (file: File) => void;
}> = ({ body, onOpenDay, onFile }) => {
  const input = useRef<HTMLInputElement>(null);
  const rows = [...body]
    .sort((a, b) =>
      `${b.date} ${normalizeTime(b.time)}`.localeCompare(`${a.date} ${normalizeTime(a.time)}`),
    )
    .map((b, i) => ({
      key: `${b.id}_${i}`,
      date: b.date,
      text: `${Number.isInteger(b.weightKg) ? b.weightKg.toFixed(1) : b.weightKg} 公斤`,
      right: b.bodyFatPct > 0 ? `體脂 ${b.bodyFatPct}%` : normalizeTime(b.time),
    }));
  return (
    <RecordList title="體重紀錄" rows={rows} onOpenDay={onOpenDay}>
      <input
        ref={input}
        type="file"
        accept=".csv,.tsv,.txt"
        aria-label="選 OKOK 的 CSV 檔"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
      <button onClick={() => input.current?.click()} className={`mt-2 ${WIDE_BUTTON}`}>
        匯入 OKOK 的 CSV 檔
      </button>
    </RecordList>
  );
};

// ---- Food ----------------------------------------------------------------------------------

const FoodTab: React.FC<TabProps> = ({ records, insights, onOpenDay }) => {
  const [day, setDay] = useState<string | null>(null);
  return (
    <>
      <InsightCard id="burn" insight={insights.burn} />
      <InsightCard
        id="eating"
        insight={insights.eating}
        folded
        tableNote="粗體是超過 10 小時，或 21:30 後還在吃的日子。"
      />
      <InsightCard id="carbs" insight={insights.carbs} />
      <InsightCard
        id="foodDays"
        insight={insights.foodDays}
        folded
        tableNote="差額是吃的減掉基礎代謝和有氧。鈉超過 2,300 mg 用粗體。點日期看那天的全部營養。"
        onRow={setDay}
      />
      <InsightCard
        id="drinking"
        insight={insights.drinking}
        folded
        tableNote="沒有記喝水的日子不算。點日期打開那一天。"
        onRow={onOpenDay}
      />
      {day && (
        <FoodDaySheet
          date={day}
          records={records}
          onOpenDay={() => onOpenDay(day)}
          onClose={() => setDay(null)}
        />
      )}
    </>
  );
};

const FoodDaySheet: React.FC<{
  date: string;
  records: Records;
  onOpenDay: () => void;
  onClose: () => void;
}> = ({ date, records, onOpenDay, onClose }) => {
  const { figures, meals } = foodDay(records, date);
  return (
    <Sheet
      title={`${monthDay(date)} 吃的`}
      onClose={onClose}
      action={{ label: '打開這一天，修改餐點', onClick: onOpenDay }}
    >
      <Figures rows={figures} />
      <h3 className="mb-1 mt-4 text-lg font-extrabold">餐點</h3>
      <ul className="text-[17px]">
        {meals.map((m) => (
          <li
            key={m.id}
            className="flex min-h-[48px] items-center gap-3 border-t border-borderSubtle py-2"
          >
            <span className="w-14 shrink-0 tabular-nums text-mute">{m.time}</span>
            <span className="min-w-0 flex-1 break-words">{m.name}</span>
            <span className="shrink-0 tabular-nums">{m.kcal} 大卡</span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
};

// ---- Training ------------------------------------------------------------------------------

const TrainingTab: React.FC<TabProps & { today: string }> = ({
  records,
  settings,
  insights,
  today,
  onOpenDay,
  onOpenWorkout,
  exercise,
}) => (
  <>
    <SessionLog records={records} today={today} first={exercise} onOpenDay={onOpenDay} />
    <InsightCard
      id="recovery"
      insight={insights.recovery}
      picture={<RecoveryTiles tiles={insights.recovery.tiles} />}
    >
      <button
        onClick={onOpenWorkout}
        className="mt-3.5 min-h-[56px] w-full rounded-2xl bg-move text-lg font-bold text-onFill active:opacity-80"
      >
        開始重訓
      </button>
    </InsightCard>
    <InsightCard id="balance" insight={insights.balance} />
    <InsightCard
      id="sets"
      insight={insights.sets}
      picture={
        <SetBars
          bars={insights.sets.bars}
          min={settings.weeklySetGoalMin}
          max={settings.weeklySetGoalMax}
        />
      }
    />
    <InsightCard id="load" insight={insights.load} />
    <StrengthCard records={records} today={today} />
    <InsightCard
      id="cardio"
      insight={insights.cardio}
      folded
      tableNote="強度是 METs，6 以上算費力。效率是每次心跳前進幾公尺，同一種運動才能互相比。"
    />
    <InsightCard id="nextDay" insight={insights.nextDay} />
    <RecordList title="運動紀錄" rows={trainingRows(records)} onOpenDay={onOpenDay} />
  </>
);

function trainingRows(records: Records) {
  const sessions = new Map<string, Records['strength']>();
  for (const s of records.strength) {
    const key = `${s.date}_${s.sessionId}`;
    sessions.set(key, [...(sessions.get(key) ?? []), s]);
  }
  return [
    ...[...sessions.entries()].map(([key, sets]) => ({
      key,
      date: sets[0].date,
      text: `重訓 ${[...new Set(sets.map((s) => s.primaryMuscle))].join('、')}`,
      right: `${sets.length} 組`,
    })),
    ...records.cardio.map((c) => ({
      key: c.id,
      date: c.date,
      text: `${c.activityType} ${Math.round(c.durationMin)} 分鐘`,
      right: c.activeKcal > 0 ? `${amount(Math.round(c.activeKcal))} 大卡` : '',
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

const RecoveryTiles: React.FC<{ tiles: Insights['recovery']['tiles'] }> = ({ tiles }) => (
  <ul className="mt-3.5 grid grid-cols-3 gap-2">
    {tiles.map((t) => (
      <li
        key={t.muscle}
        className={`rounded-2xl px-3 py-2.5 ${t.ready ? 'bg-good' : 'bg-elevated'}`}
      >
        <span className="block text-[17px] font-bold">{t.muscle}</span>
        {t.days !== null && (
          <b className="block text-[34px] font-extrabold leading-tight tabular-nums">
            {t.days}
            <small className="ml-0.5 text-base font-medium">天</small>
          </b>
        )}
        <span className="block text-[15px]">{t.text}</span>
      </li>
    ))}
  </ul>
);

const SetBars: React.FC<{ bars: Insights['sets']['bars']; min: number; max: number }> = ({
  bars,
  min,
  max,
}) => {
  const top = Math.max(max * 1.25, ...bars.map((b) => b.sets), 1);
  const share = (n: number) => `${(n / top) * 100}%`;
  return (
    <ul className="mt-3.5 grid gap-1.5">
      {bars.map((b) => (
        <li key={b.muscle} className="flex items-center gap-2.5 text-[17px]">
          <span className="w-11 shrink-0">{b.muscle}</span>
          <span className="relative h-9 min-w-0 flex-1 rounded-md bg-surface">
            <span
              className="absolute inset-y-0 bg-good"
              style={{ left: share(min), width: share(Math.max(0, max - min)) }}
            />
            <span
              className="absolute inset-y-1.5 left-0 rounded-r bg-chartMove"
              style={{ width: share(b.sets) }}
            />
          </span>
          <b className="w-12 shrink-0 text-right text-xl font-extrabold tabular-nums">{b.sets}</b>
        </li>
      ))}
    </ul>
  );
};

const StrengthCard: React.FC<{ records: Records; today: string }> = ({ records, today }) => {
  const options = useMemo(() => weightedExercises(records), [records]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [relative, setRelative] = useState<'kg' | 'times'>('kg');
  const [picked, setPicked] = useState<string | null>(null);
  const exercise = options.find((o) => o.id === chosen) ?? options[0];
  const { points, unit, ...insight }: Insight & { points: DayValue[]; unit: string } = useMemo(
    () => strengthInsight(records, exercise, relative === 'times', today),
    [records, exercise, relative, today],
  );
  const days = points.map((p) => p.date);
  const day = picked && days.includes(picked) ? picked : days[days.length - 1];
  const value = points.find((p) => p.date === day)?.value;
  const text = value === undefined ? '' : `${value} ${unit}`;

  return (
    <InsightCard
      id="strength"
      insight={insight}
      picture={
        exercise && (
          <div className="mt-3">
            {options.length > 1 && (
              <div className="relative mb-3">
                <select
                  aria-label="看哪個動作"
                  value={exercise.id}
                  onChange={(e) => {
                    setChosen(e.target.value);
                    setPicked(null);
                  }}
                  className="h-[52px] w-full appearance-none rounded-2xl border-[1.5px] border-mute/50 bg-canvas pl-3.5 pr-11 !text-[17px] font-bold text-ink"
                >
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3.5 top-4 h-5 w-5" />
              </div>
            )}
            {points.length > 1 && (
              <>
                <p className="mb-1 text-[17px]" role="status">
                  {monthDay(day)}：<b className="text-xl font-extrabold">{text}</b>
                </p>
                <TimeChart
                  from={days[0]}
                  to={days[days.length - 1]}
                  days={days}
                  selected={day}
                  onSelect={setPicked}
                  label={`${exercise.name}的最大力量，左右移動看每一次`}
                  valueText={`${monthDay(day)}：${text}`}
                  readings={points}
                  line={points}
                  colour="stroke-chartMove"
                  endText={
                    days[days.length - 1] === today ? '今天' : monthDay(days[days.length - 1])
                  }
                />
              </>
            )}
            <div className="mt-3">
              <Choices
                label="用什麼單位看"
                options={[
                  { key: 'kg', label: '公斤' },
                  { key: 'times', label: '體重的幾倍' },
                ]}
                value={relative}
                onChange={setRelative}
              />
            </div>
          </div>
        )
      }
    />
  );
};
