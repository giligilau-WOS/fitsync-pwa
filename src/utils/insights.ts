import {
  ALL_MUSCLES,
  AppSettings,
  BodyMetricEntry,
  MuscleGroup,
  calculateEffectiveSets,
  calculateNextDayDeltas,
  isKnownMuscle,
  measuredDelta,
  waterGoalMl,
} from '../types/fitness';
import {
  computeAerobicEfficiencySeries,
  computeNutritionCrossAnalysis,
  computeRecompSummary,
  computeRelativeStrengthSeries,
} from './advancedMetrics';
import {
  DEFAULT_THRESHOLDS,
  computeEatingWindowAnalysis,
  computeFuelingVsPerformance,
  computeTrainingFatigueAndRecovery,
  computeTrueTdeeInsight,
  computeWaterWeightReasons,
} from './crossDomainInsights';
import { monthDay, shiftDay } from './localDate';
import { Records } from './today';
import { computeTrend } from './trend';
import { shortName } from './workout';

/** A figure with what it means. */
export interface Figure {
  label: string;
  value: string;
  unit?: string;
  note?: string;
}

export interface Table {
  head: string[];
  rows: { key: string; cells: string[]; strong?: number }[];
}

/** One item on the data pages: the conclusion first, then the figures behind it. */
export interface Insight {
  title: string;
  /** What is being looked at, and over which period. */
  term: string;
  /** Set while there is too little data; the title then says what is missing. */
  waiting?: { pct: number };
  warning?: string;
  hero?: Figure;
  rows?: Figure[];
  advice?: string;
  table?: Table;
  /** One line for the overview. */
  brief?: string;
}

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((new Date(to).getTime() - new Date(from).getTime()) / DAY_MS);

const whole = (n: number) => Math.round(n).toLocaleString();
/** At most one decimal, without a trailing ".0". */
const short = (n: number) => String(Number(n.toFixed(1)));
export const signed = (n: number, digits = 1) => {
  const text = Math.abs(n).toFixed(digits);
  return Number(text) === 0 ? text : `${n < 0 ? '−' : '+'}${text}`;
};
/** Estimates are not exact to the calorie, so they are not shown that way. */
export const nearest10 = (n: number) => Math.round(n / 10) * 10;
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
const pct = (share: number) => Math.round(Math.min(1, Math.max(0, share)) * 100);

const waiting = (title: string, term: string, share: number): Insight => ({
  title,
  term,
  waiting: { pct: pct(share) },
});

const WEEKS = ['', '一', '兩', '三', '四'];
const spanText = (days: number) =>
  `${WEEKS[Math.max(1, Math.round(days / 7))] ?? Math.round(days / 7)}週`;

// ---- Body ----------------------------------------------------------------------------------

export type BodyMetric = Exclude<keyof BodyMetricEntry, 'id' | 'date' | 'time'>;

export const BODY_METRICS: { key: BodyMetric; label: string; unit: string }[] = [
  { key: 'weightKg', label: '體重', unit: '公斤' },
  { key: 'bodyFatPct', label: '體脂率', unit: '%' },
  { key: 'skeletalMuscleKg', label: '骨骼肌', unit: '公斤' },
  { key: 'fatMassKg', label: '脂肪重量', unit: '公斤' },
  { key: 'muscleMassKg', label: '肌肉重量', unit: '公斤' },
  { key: 'leanBodyMassKg', label: '去脂體重', unit: '公斤' },
  { key: 'visceralFat', label: '內臟脂肪', unit: '' },
  { key: 'waterPct', label: '水分比例', unit: '%' },
  { key: 'waterKg', label: '水含量', unit: '公斤' },
  { key: 'bmrKcal', label: '基礎代謝', unit: '大卡' },
  { key: 'proteinPct', label: '蛋白質比例', unit: '%' },
  { key: 'skeletalMusclePct', label: '骨骼肌率', unit: '%' },
  { key: 'muscleRatioPct', label: '肌肉比例', unit: '%' },
  { key: 'boneMassKg', label: '骨量', unit: '公斤' },
  { key: 'bmi', label: 'BMI', unit: '' },
  { key: 'obesityPct', label: '肥胖度', unit: '%' },
  { key: 'bodyAge', label: '身體年齡', unit: '歲' },
];

export type Range = 30 | 90 | 'all';

export interface DayValue {
  date: string;
  value: number;
}

/** Daily readings of one metric, and their 7-day average, for the days `from` to `to`. */
export function bodySeries(
  body: BodyMetricEntry[],
  metric: BodyMetric,
  from: string,
  to: string,
): { readings: DayValue[]; averages: DayValue[] } {
  const byDay = new Map<string, number[]>();
  for (const b of body) {
    if (b[metric] > 0) byDay.set(b.date, [...(byDay.get(b.date) ?? []), b[metric]]);
  }
  const all = [...byDay.entries()]
    .map(([date, list]) => ({ date, value: average(list) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const averages = all.map(({ date }) => {
    const start = shiftDay(date, -6);
    return {
      date,
      value: average(all.filter((x) => x.date >= start && x.date <= date).map((x) => x.value)),
    };
  });
  const shown = (x: DayValue) => x.date >= from && x.date <= to;
  return { readings: all.filter(shown), averages: averages.filter(shown) };
}

/** First day on the chart. */
export function rangeStart(body: BodyMetricEntry[], range: Range, today: string): string {
  if (range !== 'all') return shiftDay(today, 1 - range);
  const first = body.map((b) => b.date).sort()[0] ?? today;
  const month = shiftDay(today, -29);
  return first < month ? first : month;
}

/** What the chart of one metric shows. */
export function metricInsight(
  body: BodyMetricEntry[],
  metric: BodyMetric,
  range: Range,
  targetWeightKg: number,
  today: string,
): Insight {
  const { label, unit } = BODY_METRICS.find((m) => m.key === metric)!;
  const { readings, averages } = bodySeries(body, metric, rangeStart(body, range, today), today);
  const first = readings[0];
  const last = readings[readings.length - 1];
  if (!last) {
    const ever = body.some((b) => b[metric] > 0);
    return waiting(ever ? `這段時間沒有量${label}` : `還沒有${label}的紀錄`, '量過就會畫在這裡', 0);
  }
  const span = daysBetween(first.date, last.date);
  const term = `${monthDay(first.date)} 到 ${monthDay(last.date)}，量了 ${readings.length} 天`;
  const trend = computeTrend(readings, 30);
  if (span < 7 || !trend) {
    return waiting(
      span < 7 ? `再量 ${7 - span} 天${label}，就能看出趨勢` : '再多量幾次，就能看出趨勢',
      term,
      span / 7,
    );
  }

  // A month is short enough for a straight line; longer periods compare the averages at the ends.
  const start = range === 30 ? trend.start : averages[0].value;
  const end = range === 30 ? trend.end : averages[averages.length - 1].value;
  const change = end - start;
  const size = short(Math.abs(change));
  const period = spanText(span);

  if (metric === 'weightKg') {
    const perWeek = (change / span) * 7;
    const brief = `每週大約 ${signed(perWeek)} 公斤`;
    if (Math.abs(change) < 0.3) return { title: `${period}來體重差不多`, term, brief };
    const wanted = targetWeightKg > 0 ? Math.sign(targetWeightKg - start) : -1;
    const fast = perWeek < -0.01 * start;
    const verdict =
      Math.sign(change) !== wanted ? '' : fast && change < 0 ? '，有點快' : '，方向正確';
    return { title: `${period}${change < 0 ? '少' : '多'}了 ${size} 公斤${verdict}`, term, brief };
  }
  if (metric === 'skeletalMuscleKg') {
    const title =
      Math.abs(change) < 0.3
        ? '骨骼肌守住了，沒有明顯變化'
        : change > 0
          ? `骨骼肌多了 ${size} 公斤`
          : `骨骼肌少了 ${size} 公斤`;
    return { title, term };
  }
  const enough = unit === '大卡' ? 10 : 0.3;
  const text = (n: number) => (unit === '大卡' ? whole(n) : short(n));
  const space = unit === '%' || unit === '' ? unit : ` ${unit}`;
  return {
    title:
      Math.abs(change) < enough
        ? `${label}差不多，大約 ${text(end)}${space}`
        : `${label}從 ${text(start)} ${change < 0 ? '降到' : '升到'} ${text(end)}${space}`,
    term,
  };
}

/** e.g. "明年 4 月底" */
function whenText(date: string, today: string): string {
  const years = Number(date.slice(0, 4)) - Number(today.slice(0, 4));
  const day = Number(date.slice(8));
  const year = years === 0 ? '' : years === 1 ? '明年 ' : `${date.slice(0, 4)} 年 `;
  return `${year}${Number(date.slice(5, 7))} 月${day <= 10 ? '初' : day <= 20 ? '中' : '底'}`;
}

type Recomp = ReturnType<typeof computeRecompSummary>;

function goalInsight(
  recomp: Recomp,
  latestKg: number,
  settings: AppSettings,
  today: string,
): Insight {
  const target = settings.targetWeightKg;
  const term = '達標預測，用最近 30 天的體重算';
  if (!recomp.hasMultiDayTrend) {
    const left = 7 - Math.min(7, recomp.daysSpan);
    return waiting(
      left > 0 ? `再量 ${left} 天體重，就能預測達標日期` : '再多量幾次體重，就能預測達標日期',
      term,
      recomp.daysSpan / 7,
    );
  }
  const rows: Figure[] = [{ label: '目標體重', value: short(target), unit: '公斤' }];
  if (recomp.projectedWeightAtTargetBf !== null) {
    rows.push({
      label: `體脂 ${settings.targetBodyFatPct}% 時的體重`,
      value: short(recomp.projectedWeightAtTargetBf),
      unit: '公斤',
      note: '肌肉都沒有掉的話',
    });
  }
  if (target > 0 && latestKg <= target) {
    return { title: `已經到 ${short(target)} 公斤的目標了`, term, rows, brief: '接下來守住就好' };
  }
  if (recomp.etaDays === null || recomp.etaDate === null) {
    return { title: '體重還沒有往下，先不預測日期', term, rows };
  }
  if (recomp.etaDays > 730) {
    return { title: `照這個速度，到 ${short(target)} 公斤要兩年以上`, term, rows };
  }
  const left = Math.max(1, daysBetween(today, recomp.etaDate));
  const wait =
    left > 14 ? { value: whole(left / 7), unit: '週' } : { value: String(left), unit: '天' };
  return {
    title: `照這個速度，${whenText(recomp.etaDate, today)}到 ${short(target)} 公斤`,
    term,
    brief: `還要大約 ${wait.value} ${wait.unit}`,
    hero: { label: '還要大約', ...wait },
    rows,
  };
}

function qualityInsight(body: BodyMetricEntry[], recomp: Recomp): Insight {
  const term = '減重品質，體脂計的估計值，看大方向就好';
  const withFat = body.filter((b) => b.fatMassKg > 0);
  if (withFat.length === 0) {
    return waiting('量體重時一起記體脂率，就能看減掉的是不是脂肪', term, 0);
  }
  const weight = computeTrend(withFat.map((b) => ({ date: b.date, value: b.weightKg })));
  const fat = computeTrend(withFat.map((b) => ({ date: b.date, value: b.fatMassKg })));
  const span = weight?.spanDays ?? 0;
  if (!weight || !fat || span < 7) {
    return waiting(`再量 ${7 - span} 天體脂率，就能看減掉的是不是脂肪`, term, span / 7);
  }
  const rows: Figure[] = recomp.hasMultiDayTrend
    ? [
        {
          label: '每週速度',
          value: signed(recomp.weeklyWeightRateKg),
          unit: '公斤',
          note: `體重的 ${short(Math.abs(recomp.weeklyWeightRatePct))}%`,
        },
      ]
    : [];
  const share = recomp.fatLossQualityPct;
  if (share === null) {
    return { title: '體重沒有明顯下降，先不算脂肪比例', term, rows };
  }
  const lost = weight.start - weight.end;
  const title =
    share <= 0
      ? '體重少了，但脂肪沒有少'
      : share >= 100
        ? `減掉的 ${short(lost)} 公斤，幾乎都是脂肪`
        : `減掉的 ${short(lost)} 公斤，大約 ${short((lost * share) / 100)} 公斤是脂肪`;
  const shown = Math.min(100, Math.round(share));
  return {
    title,
    term,
    brief: shown >= 75 ? `脂肪占 ${shown}%，很理想` : `脂肪占 ${shown}%，75% 以上更理想`,
    hero: {
      label: '脂肪占的比例',
      value: String(shown),
      unit: '%',
      note: shown >= 75 ? '75% 以上就很理想' : '75% 以上更理想。蛋白質吃夠、保持重訓會有幫助',
    },
    rows,
  };
}

const REASONS: Record<string, string> = {
  高鈉水腫: '吃得鹹',
  高碳肝醣儲水: '碳水多',
  重訓儲水: '有重訓',
  流汗脫水: '流汗多',
};
function reasonText(tags: string[]): string {
  const dayBefore = tags.flatMap((t) => REASONS[t] ?? []);
  if (dayBefore.length > 0) return `前一天${dayBefore.join('、')}`;
  return tags.includes('真實減脂傾向') ? '可能真的變瘦' : '正常波動';
}

function waterInsight(records: Records, today: string): Insight {
  const term = '體重為什麼上上下下';
  const list = computeWaterWeightReasons(
    records.body,
    records.diet,
    records.cardio,
    records.strength,
  );
  const latest = list[0];
  if (!latest) {
    return waiting('連續兩天量體重，就能看變化的原因', term, records.body.length > 0 ? 0.5 : 0);
  }
  const { weightDeltaKg: kg, tags } = latest;
  const day = latest.date === today ? '今天' : monthDay(latest.date);
  const size = Math.abs(kg).toFixed(1);
  const more = kg > 0 ? '多' : '少';
  const title =
    size === '0.0'
      ? `${day}的體重和前一天一樣`
      : tags.includes('正常波動')
        ? `${day}${more} ${size} 公斤，是正常波動`
        : tags.includes('真實減脂傾向')
          ? `${day}少的 ${size} 公斤，可能真的變瘦了`
          : `${day}${more}的 ${size} 公斤，多半是水分`;
  return {
    title,
    term,
    table: {
      head: ['日期', '變化', '可能原因'],
      rows: list.map((r) => ({
        key: r.date,
        cells: [monthDay(r.date), signed(r.weightDeltaKg), reasonText(r.tags)],
      })),
    },
  };
}

function shapeInsight(body: BodyMetricEntry[], recomp: Recomp): Insight {
  const term = '體態指標';
  const rows: Figure[] = [];
  if (recomp.latestFfmi > 0) {
    rows.push({
      label: '去脂指數 FFMI',
      value: recomp.latestFfmi.toFixed(1),
      note: '代表肌肉量，守住就好',
    });
  }
  if (recomp.latestFmi > 0) {
    rows.push({
      label: '脂肪指數 FMI',
      value: recomp.latestFmi.toFixed(1),
      note: '代表脂肪量，慢慢往下',
    });
  }
  if (recomp.latestHydrationPct > 0) {
    rows.push({
      label: '去脂水合率',
      value: recomp.latestHydrationPct.toFixed(1),
      unit: '%',
      note: '72–74% 時，體脂率比較準',
    });
  }
  if (recomp.latestMfr <= 0 && rows.length === 0) {
    return waiting('記體脂率和骨骼肌，就能算體態指標', term, 0);
  }

  const change = (key: 'skeletalMuscleKg' | 'fatMassKg') => {
    const trend = computeTrend(body.map((b) => ({ date: b.date, value: b[key] })));
    return trend && trend.spanDays >= 7 ? trend.end - trend.start : null;
  };
  const muscle = change('skeletalMuscleKg');
  const fat = change('fatMassKg');
  let title = '最近一次的體態指標';
  if (muscle !== null && fat !== null) {
    const kept = muscle >= -0.3;
    title =
      fat <= -0.3
        ? kept
          ? `${muscle >= 0.3 ? '肌肉增加了' : '肌肉守住了'}，脂肪在降`
          : '脂肪在降，肌肉也掉了一些'
        : kept
          ? `${muscle >= 0.3 ? '肌肉增加了' : '肌肉守住了'}，脂肪${fat >= 0.3 ? '多了一點' : '差不多'}`
          : '肌肉掉了一些，留意蛋白質和重訓';
  }
  return {
    title,
    term:
      recomp.heightM > 0
        ? `${term}，用身高 ${Math.round(recomp.heightM * 100)} 公分算`
        : `${term}，在設定填身高可以看更多`,
    warning: recomp.isLatestHydrationOutlier
      ? '這次的去脂水合率偏離平常範圍，體脂率可能不準，看幾天的平均比較好。'
      : undefined,
    hero:
      recomp.latestMfr > 0
        ? {
            label: '肌脂比',
            value: recomp.latestMfr.toFixed(2),
            note: '骨骼肌 ÷ 脂肪，越高越好',
          }
        : undefined,
    rows,
  };
}

// ---- Food ----------------------------------------------------------------------------------

function burnInsight(
  records: Records,
  losing: boolean,
): { insight: Insight; burn: ReturnType<typeof computeTrueTdeeInsight> } {
  const burn = computeTrueTdeeInsight(records.body, records.diet, records.cardio);
  const term = '真實 TDEE，用吃的熱量和體重變化反推';
  const warning = burn.hasLowConfidenceWarning
    ? `有 ${Math.round(burn.lowConfidenceRatio * 100)}% 的餐點是不太確定的估算，數字看大方向就好。`
    : undefined;
  if (!burn.ready || burn.trueTdeeKcal === null || burn.avgDailyIntakeKcal === null) {
    const body = Math.max(0, burn.bodyDaysTarget - burn.bodyDaysSpan);
    const diet = Math.max(0, burn.dietDaysTarget - burn.dietDaysCount);
    const parts = [body > 0 && `量 ${body} 天體重`, diet > 0 && `記 ${diet} 天餐點`].filter(
      Boolean,
    );
    const title =
      parts.length > 0
        ? `再${parts.join('、')}，就能算每天消耗多少`
        : '再多量幾次體重，就能算每天消耗多少';
    return { burn, insight: { ...waiting(title, term, burn.maturityPct / 100), warning } };
  }
  const used = nearest10(burn.trueTdeeKcal);
  const eaten = nearest10(burn.avgDailyIntakeKcal);
  const gap = used - eaten;
  const rows: Figure[] = [
    { label: '平均吃', value: whole(eaten), unit: '大卡' },
    { label: gap >= 0 ? '每天少' : '每天多', value: whole(Math.abs(gap)), unit: '大卡' },
  ];
  const base =
    burn.avgBmrKcal === null ? null : nearest10(burn.avgBmrKcal + (burn.avgDailyCardioKcal ?? 0));
  if (base !== null) rows.push({ label: '基礎代謝＋有氧', value: whole(base), unit: '大卡' });
  const neat = base === null ? null : used - base;
  if (neat !== null && neat >= 0) {
    rows.push({
      label: '日常活動 NEAT',
      value: whole(neat),
      unit: '大卡',
      note: neat < 150 ? '偏低，坐久了起來走走' : '走路、站著、做家事',
    });
  }
  const brief = `平均吃 ${whole(eaten)}，每天${gap >= 0 ? '少' : '多'}大約 ${whole(Math.abs(gap))}`;
  return {
    burn,
    insight: {
      title:
        gap >= 100
          ? `吃得比消耗少${losing ? '，方向正確' : ''}`
          : gap > -100
            ? '吃的和消耗差不多，體重會持平'
            : '吃得比消耗多',
      term,
      warning,
      hero: { label: '每天大約消耗', value: whole(used), unit: '大卡' },
      rows,
      advice:
        neat !== null && neat < 0
          ? '算出來比基礎代謝和有氧加起來還低，可能有餐點漏記了。'
          : undefined,
      brief,
    },
  };
}

const EATING_DAYS = 28;

function eatingInsight(records: Records, today: string): Insight & { tooLong: boolean } {
  const goal = DEFAULT_THRESHOLDS.eatingWindowGoalHours;
  const from = shiftDay(today, -EATING_DAYS);
  const eating = computeEatingWindowAnalysis(
    records.diet.filter((d) => d.date >= from),
    records.body,
    today,
  );
  const term = `進食時間，最近四週，目標 ${goal} 小時內`;
  if (!eating.hasData) {
    return { ...waiting('一天記兩餐以上，隔天就會開始算', term, 0), tooLong: false };
  }
  const avg = eating.avgWindowHours;
  return {
    title:
      avg <= goal
        ? `每天在 ${short(avg)} 小時內吃完，做到了`
        : `每天進食的時間${avg <= goal + 2 ? '有點長' : '偏長'}`,
    term,
    tooLong: avg > goal,
    brief: `平均 ${short(avg)} 小時，${eating.daysAnalyzed} 天裡 ${eating.goalMetDays} 天達標`,
    hero: { label: '第一餐到最後一餐平均', value: short(avg), unit: '小時' },
    rows: [
      {
        label: `做到 ${goal} 小時內`,
        value: String(eating.goalMetDays),
        unit: '天',
        note: `共 ${eating.daysAnalyzed} 天`,
      },
      { label: '沒吃東西的時間', value: short(eating.avgFastingHours), unit: '小時' },
      { label: '21:30 後還在吃', value: String(eating.lateMealDays), unit: '天' },
    ],
    table: {
      head: ['日期', '第一餐到最後一餐', '小時'],
      rows: eating.rows.map((r) => ({
        key: r.date,
        cells: [monthDay(r.date), `${r.firstMealTime}–${r.lastMealTime}`, r.windowHours.toFixed(1)],
        strong: r.isLateMeal || !r.withinGoal ? 2 : undefined,
      })),
    },
  };
}

const DRINK_DAYS = 14;

function drinkingInsight(records: Records, latestKg: number, today: string): Insight {
  const goal = waterGoalMl(latestKg);
  const from = shiftDay(today, -DRINK_DAYS);
  const term = `近 ${DRINK_DAYS} 天有記的喝水量，不含今天`;
  // Today is not over, and a day without a record does not mean nothing was drunk.
  const days = records.water
    .filter((w) => w.date >= from && w.date < today && w.totalMl > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (days.length < 3) {
    return waiting(`再記 ${3 - days.length} 天喝水，就能看平均`, term, days.length / 3);
  }
  const reached = days.filter((w) => w.totalMl >= goal).length;
  const mean = average(days.map((w) => w.totalMl));
  const more = Math.ceil((goal - mean) / 100) * 100;
  return {
    title:
      reached === days.length
        ? `有記的 ${days.length} 天都喝夠了`
        : reached === 0
          ? `有記的 ${days.length} 天都沒喝夠`
          : `有記的 ${days.length} 天裡，${reached} 天喝夠了`,
    term,
    hero: {
      label: '平均一天喝',
      value: whole(nearest10(mean)),
      unit: 'ml',
      note: `目標 ${whole(goal)} ml${latestKg > 0 ? '，每公斤體重 30 ml' : ''}`,
    },
    advice: more > 0 ? `平均每天再多喝 ${whole(more)} ml 就夠了。` : undefined,
    table: {
      head: ['日期', '喝水 ml', '和目標比'],
      rows: days.map((w) => ({
        key: w.date,
        cells: [
          monthDay(w.date),
          whole(w.totalMl),
          w.totalMl >= goal ? '喝夠了' : `少 ${whole(goal - w.totalMl)}`,
        ],
      })),
    },
  };
}

function carbInsight(records: Records): Insight {
  const cut = DEFAULT_THRESHOLDS.lowCarbCutoffG;
  const term = `碳水和運動表現，一天 ${cut} g 以上算吃夠`;
  const {
    ready,
    pairedDaysCount,
    lowCarb: low,
    highCarb: high,
  } = computeFuelingVsPerformance(records.diet, records.cardio, records.strength, records.body);
  if (!ready) {
    return waiting(
      `再記 ${4 - pairedDaysCount} 天有運動的餐點，就能比較`,
      term,
      pairedDaysCount / 4,
    );
  }
  if (low.count === 0 || high.count === 0) {
    return {
      title: `運動的日子碳水都${low.count === 0 ? '吃夠了' : '偏少'}，沒得比較`,
      term,
      advice: '兩種日子都有，才看得出差別。',
    };
  }
  let title = '碳水吃夠和偏少的日子，表現在這裡比較';
  const compare = (what: string, better: string, lowValue: number, highValue: number) => {
    const diff = Math.round((highValue / lowValue - 1) * 100);
    if (diff >= 5) return `碳水吃夠的日子，${what}${better} ${diff}%`;
    return diff > -5 ? `碳水吃多吃少，${what}差不多` : `碳水偏少的日子，${what}沒有變差`;
  };
  if (low.avgStrengthVol && high.avgStrengthVol) {
    title = compare('重訓量', '多', low.avgStrengthVol, high.avgStrengthVol);
  } else if (low.avgMetersPerBeat && high.avgMetersPerBeat) {
    title = compare('慢跑效率', '高', low.avgMetersPerBeat, high.avgMetersPerBeat);
  }
  const line = (key: string, a: number | null, b: number | null, text: (n: number) => string) =>
    a === null && b === null
      ? []
      : [{ key, cells: [key, a === null ? '沒有' : text(a), b === null ? '沒有' : text(b)] }];
  return {
    title,
    term,
    table: {
      head: ['', `吃夠 ${high.count} 天`, `偏少 ${low.count} 天`],
      rows: [
        ...line('重訓公斤', high.avgStrengthVol, low.avgStrengthVol, whole),
        ...line('慢跑效率', high.avgMetersPerBeat, low.avgMetersPerBeat, (n) => n.toFixed(2)),
        ...line('費力程度', high.avgRpe, low.avgRpe, short),
      ],
    },
    advice: Math.min(low.count, high.count) < 4 ? '天數還少，先當參考。' : undefined,
  };
}

/** Days with less than this are taken as not fully logged. */
const FULL_DAY_KCAL = 800;

function foodDaysInsight(
  records: Records,
  settings: AppSettings,
  today: string,
): Insight & { shortG: number } {
  const days = computeNutritionCrossAnalysis(records.diet, records.body, records.cardio);
  const term = '最近 7 個記得完整的日子，不含今天';
  const full = days.filter((d) => d.date < today && d.intakeKcal >= FULL_DAY_KCAL).slice(0, 7);
  const table: Table = {
    head: ['日期', '大卡', '蛋白質', '鈉 mg', '差額'],
    rows: days.map((d) => ({
      key: d.date,
      cells: [
        d.date === today ? '今天' : monthDay(d.date),
        whole(d.intakeKcal),
        whole(d.proteinG),
        d.sodiumMg > 0 ? whole(d.sodiumMg) : '沒記',
        d.estimatedBalanceKcal === null ? '沒記' : signed(d.estimatedBalanceKcal, 0),
      ],
      strong: d.sodiumMg >= DEFAULT_THRESHOLDS.highSodiumMg ? 3 : undefined,
    })),
  };
  if (full.length < 3) {
    return {
      ...waiting(
        `再記 ${3 - full.length} 天完整的餐點，就能看平均`,
        '蛋白質、鈉和熱量',
        full.length / 3,
      ),
      table: days.length > 0 ? table : undefined,
      shortG: 0,
    };
  }
  const protein = average(full.map((d) => d.proteinG));
  const perKg = full.flatMap((d) => (d.proteinPerKg === null ? [] : [d.proteinPerKg]));
  const gap = settings.dailyProteinGoalG - protein;
  const week = shiftDay(today, -6);
  const measured = days.filter((d) => d.date >= week && d.sodiumMg > 0);
  const salty = measured.filter((d) => d.sodiumMg >= DEFAULT_THRESHOLDS.highSodiumMg).length;
  return {
    title: gap >= 5 ? `蛋白質平均每天少 ${whole(gap)} g` : `蛋白質平均 ${whole(protein)} g，吃夠了`,
    term,
    hero: {
      label: '蛋白質平均',
      value: whole(protein),
      unit: 'g',
      note: `目標 ${whole(settings.dailyProteinGoalG)} g${
        perKg.length > 0 ? `，每公斤體重 ${average(perKg).toFixed(1)} g（建議 1.4–2）` : ''
      }`,
    },
    rows: [
      { label: '平均吃', value: whole(average(full.map((d) => d.intakeKcal))), unit: '大卡' },
      ...(measured.length > 0
        ? [
            {
              label: '太鹹的日子',
              value: String(salty),
              unit: '天',
              note: '近 7 天，鈉超過 2,300 mg，隔天容易水腫',
            },
          ]
        : []),
    ],
    table,
    shortG: gap,
  };
}

// ---- Training ------------------------------------------------------------------------------

type Fatigue = ReturnType<typeof computeTrainingFatigueAndRecovery>;

export interface RecoveryTile {
  muscle: MuscleGroup;
  days: number | null;
  text: string;
  ready: boolean;
}

function recoveryInsight(fatigue: Fatigue): Insight & { tiles: RecoveryTile[] } {
  const TEXT = { 建議安排: '可以練', 恢復中: '恢復中', 剛練完: '剛練完', 尚無紀錄: '還沒練過' };
  const tiles = fatigue.recovery.map((r) => ({
    muscle: r.muscle,
    days: r.daysSince,
    text: TEXT[r.status],
    ready: r.status === '建議安排',
  }));
  const term = '肌群恢復，距離上次練的天數';
  if (tiles.every((t) => t.days === null)) {
    return { ...waiting('做一次重訓，就會開始算恢復天數', term, 0), tiles };
  }
  const ready = tiles.filter((t) => t.ready).sort((a, b) => b.days! - a.days!);
  const untrained = tiles.filter((t) => t.days === null);
  const names = (list: RecoveryTile[]) =>
    list
      .slice(0, 3)
      .map((t) => t.muscle)
      .join('、');
  return {
    title:
      ready.length > 0
        ? `今天適合練${names(ready)}`
        : untrained.length > 0
          ? `練過的還在恢復，可以練${names(untrained)}`
          : '肌群都還在恢復，今天可以休息',
    term,
    tiles,
  };
}

function balanceInsight(fatigue: Fatigue): Insight {
  const { pushSets7d: push, pullSets7d: pull, pushPullRatio: ratio } = fatigue;
  const { pushPullMin: min, pushPullMax: max } = DEFAULT_THRESHOLDS;
  const term = `推拉比，近 7 天，目標 ${min}–${max}`;
  const rows: Figure[] = [
    { label: '推（胸、肩）', value: short(push), unit: '組', note: '順帶練到的算半組' },
    { label: '拉（背）', value: short(pull), unit: '組' },
  ];
  if (push === 0 && pull === 0) {
    return { title: '這 7 天沒有練胸、肩、背', term };
  }
  if (ratio === null) {
    const title = '這 7 天只有推的動作';
    return {
      title,
      term,
      rows,
      brief: '補上划船或下拉，保護肩膀',
      advice: '補上划船或下拉，保護肩膀。',
    };
  }
  const missing = Math.ceil(push / max - pull);
  const brief =
    ratio > max
      ? `推 ${short(push)} 組，拉 ${short(pull)} 組。拉多做 ${missing} 組就回到目標`
      : `推 ${short(push)} 組，拉 ${short(pull)} 組`;
  return {
    title: ratio > max ? '推的動作比拉的多' : ratio < min ? '拉的動作比推的多' : '推和拉很平均',
    term,
    brief,
    hero: { label: '推 ÷ 拉', value: ratio.toFixed(2) },
    rows,
    advice:
      ratio > max
        ? `拉的動作多做 ${missing} 組就回到目標。用胸推配划船的超級組，平常就會推拉各半。`
        : ratio < min
          ? '拉多一點對體態和肩膀很友善，不用急著補。'
          : undefined,
  };
}

function setsInsight(
  records: Records,
  settings: AppSettings,
  today: string,
): Insight & { bars: { muscle: MuscleGroup; sets: number }[]; few: number } {
  const { weeklySetGoalMin: min, weeklySetGoalMax: max } = settings;
  const from = shiftDay(today, -6);
  const recent = records.strength.filter((s) => s.date >= from && s.date <= today);
  const sets = calculateEffectiveSets(recent);
  const unknown = new Set(
    recent.flatMap((s) => [s.primaryMuscle, ...s.secondaryMuscles]).filter((m) => !isKnownMuscle(m)),
  );
  const bars = ALL_MUSCLES.map((muscle) => ({ muscle, sets: sets[muscle] }));
  const few = bars.filter((b) => b.sets < min).sort((a, b) => a.sets - b.sets);
  const names = (list: typeof bars) => {
    const all = list.map((b) => b.muscle);
    return all.length < 2 ? all.join('') : `${all.slice(0, -1).join('、')}和${all[all.length - 1]}`;
  };
  return {
    title: bars.every((b) => b.sets === 0)
      ? recent.length === 0
        ? '這 7 天沒有重訓'
        : '這 7 天的重訓看不出練了哪裡'
      : few.length === 0
        ? '每個肌群都練夠了'
        : few.length <= 3
          ? `${names(few)}這週練得比較少`
          : `${few.length} 個肌群還沒到目標`,
    term: `近 7 天各肌群有效組數，底色是目標 ${min}–${max} 組`,
    advice:
      unknown.size > 0
        ? `試算表裡的肌群「${[...unknown].join('、')}」認不出來，沒有算進去。改成${ALL_MUSCLES.join('、')}其中一個就會算。`
        : undefined,
    bars,
    few: few.length,
  };
}

function loadInsight(fatigue: Fatigue): Insight {
  const term = '訓練負荷比 ACWR，理想 0.8–1.3';
  if (!fatigue.acwrReady || fatigue.acwrRatio === null) {
    const left = fatigue.targetDays - fatigue.daysSpan;
    if (left <= 0) return { title: '四週沒有運動紀錄，動了就會重新算', term };
    return waiting(
      fatigue.daysSpan === 0
        ? '記一次運動，就會開始累積'
        : `運動再累積 ${left} 天，就能看訓練量會不會太多`,
      term,
      fatigue.daysSpan / fatigue.targetDays,
    );
  }
  const TITLES: Record<string, string> = {
    理想區間: '訓練量和平常差不多，不用減量',
    偏低: '這週練得比平常少',
    偏高注意: '這週練得比平常多，留意疲勞',
    過度訓練警示: '這週練得比平常多很多，先休息一兩天',
  };
  return {
    title: TITLES[fatigue.acwrStatus] ?? '訓練量',
    term,
    hero: { label: '近 7 天 ÷ 平常一週', value: fatigue.acwrRatio.toFixed(2) },
    rows: [
      {
        label: '近 7 天的負荷',
        value: whole(fatigue.acuteLoad7d),
        note: `平常一週 ${whole(fatigue.chronicWeeklyAvg)}`,
      },
    ],
    advice: '有氧用分鐘 × 費力程度算，重訓一組算 10 分。',
  };
}

export interface StrengthOption {
  id: string;
  name: string;
}

/** Exercises with a weight, the latest trained first. */
export function weightedExercises(records: Records): StrengthOption[] {
  const last = new Map<string, { name: string; date: string }>();
  for (const s of records.strength) {
    if (!(s.estimated1Rm > 0)) continue;
    const known = last.get(s.exerciseId);
    if (!known || s.date > known.date) {
      last.set(s.exerciseId, { name: shortName(s.exerciseName), date: s.date });
    }
  }
  return [...last.entries()]
    .sort((a, b) => b[1].date.localeCompare(a[1].date))
    .map(([id, x]) => ({ id, name: x.name }));
}

const STRENGTH_DAYS = 90;

/** Estimated one-rep maximum of one exercise over the last three months. */
export function strengthInsight(
  records: Records,
  exercise: StrengthOption | undefined,
  perBodyWeight: boolean,
  today: string,
): Insight & { points: DayValue[]; unit: string } {
  const term = '預估最大力量 1RM，最近三個月';
  const unit = perBodyWeight ? '倍體重' : '公斤';
  if (!exercise) {
    return { ...waiting('記有重量的動作，就能看力氣的進步', term, 0), points: [], unit };
  }
  const from = shiftDay(today, 1 - STRENGTH_DAYS);
  const all = computeRelativeStrengthSeries(records.strength, records.body, exercise.id);
  const recent = all.filter((p) => p.fullDate >= from);
  const series = recent.length > 0 ? recent : all.slice(-1);
  const points = series.flatMap((p) => {
    const value = perBodyWeight ? p.relative1Rm : p.estimated1Rm;
    return value === null ? [] : [{ date: p.fullDate, value }];
  });
  const first = series[0];
  const last = series[series.length - 1];
  const gained = last.estimated1Rm - first.estimated1Rm;
  const muscles = series.filter((p) => p.skeletalMuscleKg);
  const rows: Figure[] = [];
  if (muscles.length > 1) {
    const [a, b] = [muscles[0].skeletalMuscleKg!, muscles[muscles.length - 1].skeletalMuscleKg!];
    rows.push({ label: '同期間的骨骼肌', value: `${short(a)} → ${short(b)}`, unit: '公斤' });
  }
  return {
    title:
      series.length === 1
        ? `${exercise.name}大約能做 ${short(last.estimated1Rm)} 公斤一下`
        : Math.abs(gained) < 0.5
          ? `${exercise.name}和 ${monthDay(first.fullDate)} 差不多`
          : `${exercise.name}比 ${monthDay(first.fullDate)} ${gained > 0 ? '進步' : '少'} ${short(Math.abs(gained))} 公斤`,
    term,
    points,
    unit,
    rows,
  };
}

function cardioInsight(records: Records): Insight {
  const series = computeAerobicEfficiencySeries(records.cardio, records.body).reverse();
  const term = '有氧效率，每次心跳跑幾公尺，越高越好';
  if (series.length === 0) return waiting('記一次有氧，就會顯示強度', '有氧效率與強度', 0);
  const table: Table = {
    head: ['運動', '分鐘', '大卡/分', '強度', '效率'],
    rows: series.slice(0, 20).map((c) => ({
      key: c.id,
      cells: [
        `${c.activityType} ${monthDay(c.date)}`,
        whole(c.durationMin),
        short(c.kcalPerMin),
        c.estimatedMets === null ? '沒有' : c.estimatedMets.toFixed(1),
        c.metersPerBeat === null ? '沒有' : c.metersPerBeat.toFixed(2),
      ],
    })),
  };
  const runs = series.filter((c) => c.activityType === '慢跑' && c.metersPerBeat !== null);
  if (runs.length === 0) {
    const last = series[0];
    return {
      title: `最近一次是${last.activityType} ${whole(last.durationMin)} 分鐘`,
      term: '有氧強度',
      hero: { label: '每分鐘消耗', value: short(last.kcalPerMin), unit: '大卡' },
      rows:
        last.estimatedMets === null
          ? []
          : [{ label: '強度 METs', value: last.estimatedMets.toFixed(1), note: '6 以上算費力' }],
      advice: '記慢跑的距離和平均心率，就能看心肺有沒有進步。',
      table,
    };
  }
  const now = runs[0].metersPerBeat!;
  const before = runs.slice(1, 5).map((r) => r.metersPerBeat!);
  const earlier = before.length > 0 ? average(before) : null;
  const change = earlier === null ? 0 : now / earlier - 1;
  return {
    title:
      earlier === null
        ? '慢跑的心肺效率，再跑一次就能比較'
        : change >= 0.02
          ? '慢跑的心肺效率在進步'
          : change > -0.02
            ? '慢跑的心肺效率差不多'
            : '這次慢跑比之前吃力一點',
    term,
    hero: { label: `${monthDay(runs[0].date)} 慢跑`, value: now.toFixed(2), unit: '公尺' },
    rows:
      earlier === null
        ? []
        : [{ label: `之前 ${before.length} 次平均`, value: earlier.toFixed(2), unit: '公尺' }],
    table,
  };
}

function nextDayInsight(records: Records): Insight {
  const term = '不同運動的隔天，體重平均變化';
  const NAMES: Record<string, string> = {
    羽球隔日: '羽球',
    慢跑隔日: '慢跑',
    重訓隔日: '重訓',
    單車橢圓隔日: '單車橢圓',
    其他有氧隔日: '其他有氧',
    休息日隔日: '沒運動',
  };
  const rows = calculateNextDayDeltas(records.body, records.cardio, records.strength).filter(
    (r) => r.count > 0,
  );
  if (rows.length === 0) return waiting('連續兩天量體重，就能看運動隔天的變化', term, 0);
  const most = rows
    .filter((r) => r.count >= 2 && r.category !== '休息日隔日')
    .sort((a, b) => a.avgWeightDelta - b.avgWeightDelta)[0];
  return {
    title:
      most && most.avgWeightDelta <= -0.1
        ? `${NAMES[most.category]}隔天體重掉最多，多半是水分`
        : '運動隔天的體重變化不大',
    term,
    table: {
      head: ['前一天', '次數', '體重', '水分', '脂肪'],
      rows: rows.map((r) => ({
        key: r.category,
        cells: [
          NAMES[r.category] ?? r.category,
          String(r.count),
          signed(r.avgWeightDelta),
          r.avgWaterPctDelta === null ? '沒記' : `${signed(r.avgWaterPctDelta)}%`,
          r.avgFatDelta === null ? '沒記' : signed(r.avgFatDelta),
        ],
      })),
    },
  };
}

// ---- Everything together -------------------------------------------------------------------

export type DataTab = 'main' | 'body' | 'food' | 'training';

/** One line on the overview; tapping it opens the item it came from. */
export interface OverviewLine {
  tab: DataTab;
  /** Key of the insight. */
  target: string;
  insight: Insight;
}

export function buildInsights(records: Records, settings: AppSettings, today: string) {
  const { body } = records;
  const recomp = computeRecompSummary(
    body,
    settings.targetWeightKg,
    settings.targetBodyFatPct,
    settings.heightCm,
  );
  const latest = [...body].sort((a, b) => a.date.localeCompare(b.date)).pop();
  const fatigue = computeTrainingFatigueAndRecovery(records.strength, records.cardio, today);
  const latestKg = latest?.weightKg ?? 0;
  const losing = settings.targetWeightKg > 0 && latestKg > settings.targetWeightKg;
  const { insight: burn, burn: burnFigures } = burnInsight(records, losing);

  const insights = {
    weight: metricInsight(body, 'weightKg', 30, settings.targetWeightKg, today),
    goal: goalInsight(recomp, latestKg, settings, today),
    quality: qualityInsight(body, recomp),
    water: waterInsight(records, today),
    shape: shapeInsight(body, recomp),
    burn,
    eating: eatingInsight(records, today),
    carbs: carbInsight(records),
    foodDays: foodDaysInsight(records, settings, today),
    drinking: drinkingInsight(records, latestKg, today),
    recovery: recoveryInsight(fatigue),
    balance: balanceInsight(fatigue),
    sets: setsInsight(records, settings, today),
    load: loadInsight(fatigue),
    cardio: cardioInsight(records),
    nextDay: nextDayInsight(records),
  };

  const burnTitle =
    burn.hero && !burn.waiting ? { ...burn, title: `每天大約消耗 ${burn.hero.value} 大卡` } : burn;
  const overview: OverviewLine[] = [
    { tab: 'body', target: 'weight', insight: insights.weight },
    { tab: 'body', target: 'goal', insight: insights.goal },
    { tab: 'body', target: 'quality', insight: insights.quality },
    { tab: 'food', target: 'burn', insight: burnTitle },
    ...(records.strength.length > 0
      ? [{ tab: 'training' as const, target: 'balance', insight: insights.balance }]
      : []),
    { tab: 'food', target: 'eating', insight: insights.eating },
    { tab: 'training', target: 'load', insight: insights.load },
  ];

  return {
    ...insights,
    /** Conclusions that can already be drawn, and what is still missing for the others. */
    ready: overview.filter((x) => !x.insight.waiting),
    pending: overview.filter((x) => x.insight.waiting),
    advice: pickAdvice({
      recomp,
      latestKg,
      losing,
      settings,
      fatigue,
      burn: burnFigures,
      insights,
    }),
  };
}

export type Insights = ReturnType<typeof buildInsights>;

export interface Advice {
  title: string;
  text: string;
}

/** Extra protein, as something to eat. */
function proteinFood(g: number): string {
  if (g < 15) return '大約是兩顆蛋，或一杯無糖豆漿。';
  if (g < 28) return '大約是一匙乳清，或三顆蛋。';
  if (g < 45) return '大約是一份雞胸肉（生重 150 g）。';
  return '分到每一餐，各多一份掌心大小的肉、魚或豆腐。';
}

/** The one thing most worth changing this week, null when there is nothing to say yet. */
function pickAdvice({
  recomp,
  latestKg,
  losing,
  settings,
  fatigue,
  burn,
  insights,
}: {
  recomp: Recomp;
  latestKg: number;
  losing: boolean;
  settings: AppSettings;
  fatigue: Fatigue;
  burn: ReturnType<typeof computeTrueTdeeInsight>;
  insights: {
    foodDays: ReturnType<typeof foodDaysInsight>;
    balance: Insight;
    sets: ReturnType<typeof setsInsight>;
    eating: ReturnType<typeof eatingInsight>;
  };
}): Advice | null {
  if (fatigue.acwrStatus === '過度訓練警示') {
    return {
      title: '先休息一兩天',
      text: `這週的訓練量是平常的 ${fatigue.acwrRatio} 倍，容易受傷。`,
    };
  }

  const ratePct = recomp.weeklyWeightRatePct;
  const kcalFor = (rate: number) =>
    Math.round(((Math.abs(rate) / 100) * latestKg * 7700) / 7 / 50) * 50;
  if (recomp.hasMultiDayTrend && ratePct < -1) {
    return {
      title: `每天可以多吃大約 ${whole(Math.max(100, kcalFor(ratePct + 0.8)))} 大卡`,
      text: `每週少了體重的 ${short(-ratePct)}%，超過 1% 容易掉肌肉。如果剛開始減重，前幾週多半是水分，可以再觀察。`,
    };
  }

  const { foodDays } = insights;
  if (foodDays.shortG >= 10) {
    return {
      title: `蛋白質每天再多 ${whole(foodDays.shortG)} g`,
      text: `平均 ${foodDays.hero!.value} g，目標 ${whole(settings.dailyProteinGoalG)} g。${proteinFood(foodDays.shortG)}`,
    };
  }

  if (losing && recomp.hasMultiDayTrend && ratePct > -0.1) {
    const goal = burn.trueTdeeKcal === null ? 0 : burn.trueTdeeKcal - kcalFor(0.5);
    // Eating below the basal rate is not a plan; moving more is.
    const eatLess =
      burn.ready &&
      burn.avgBmrKcal !== null &&
      goal >= burn.avgBmrKcal &&
      burn.avgDailyIntakeKcal! > goal;
    return {
      title: eatLess
        ? `每天吃到 ${whole(Math.round(goal / 50) * 50)} 大卡左右`
        : '每天多走 20 到 30 分鐘',
      text: eatLess
        ? `最近體重沒有往下。平均吃 ${whole(nearest10(burn.avgDailyIntakeKcal!))}，調整後每週大約少 ${short(latestKg * 0.005)} 公斤。`
        : '最近體重沒有往下。先多動一點，也看看有沒有漏記的餐點。',
    };
  }

  const { pushPullMax } = DEFAULT_THRESHOLDS;
  if (fatigue.pushSets7d > 0 && fatigue.pushSets7d > fatigue.pullSets7d * pushPullMax) {
    return { title: '多做幾組划船或下拉', text: insights.balance.brief ?? '' };
  }
  if (fatigue.pushSets7d + fatigue.pullSets7d > 0 && insights.sets.few > 0) {
    return { title: '把比較少練的肌群補上', text: `${insights.sets.title}。` };
  }
  if (insights.eating.tooLong) {
    return { title: '晚餐提早一點', text: `${insights.eating.brief}。` };
  }
  return recomp.hasMultiDayTrend || fatigue.pushSets7d > 0
    ? { title: '照這樣繼續就好', text: '體重、飲食和訓練都在軌道上。' }
    : null;
}

// ---- One day of food -----------------------------------------------------------------------

export interface FoodDay {
  figures: Figure[];
  meals: { id: string; name: string; kcal: string; time: string }[];
}

/** Totals of a day, including what the table has no room for. */
export function foodDay(records: Records, date: string): FoodDay {
  const meals = records.diet
    .filter((d) => d.date === date)
    .sort((a, b) => a.time.padStart(5, '0').localeCompare(b.time.padStart(5, '0')));
  const sum = (
    key: 'caloriesKcal' | 'proteinG' | 'carbsG' | 'fatG' | 'fiberG' | 'sugarG' | 'sodiumMg',
  ) => meals.reduce((total, d) => total + (d[key] ?? 0), 0);
  const day = computeNutritionCrossAnalysis(meals, records.body, records.cardio)[0];
  const today = records.body.find((b) => b.date === date);
  const next = records.body.find((b) => b.date === shiftDay(date, 1));
  const water = records.water.find((w) => w.date === date)?.totalMl ?? 0;
  const figure = (label: string, n: number, unit: string, note?: string): Figure[] =>
    n > 0 ? [{ label, value: whole(n), unit, note }] : [];
  const figures: Figure[] = [
    ...figure('熱量', sum('caloriesKcal'), '大卡'),
    ...(day?.estimatedBalanceKcal != null
      ? [
          {
            label: '差額',
            value: signed(day.estimatedBalanceKcal, 0),
            unit: '大卡',
            note: '吃的 −（基礎代謝＋有氧）',
          },
        ]
      : []),
    ...figure(
      '蛋白質',
      sum('proteinG'),
      'g',
      day?.proteinPerKg ? `每公斤體重 ${day.proteinPerKg.toFixed(1)} g` : undefined,
    ),
    ...figure('碳水', sum('carbsG'), 'g'),
    ...figure('脂肪', sum('fatG'), 'g'),
    ...figure('纖維', sum('fiberG'), 'g'),
    ...figure('糖', sum('sugarG'), 'g'),
    ...figure(
      '鈉',
      sum('sodiumMg'),
      'mg',
      sum('sodiumMg') >= DEFAULT_THRESHOLDS.highSodiumMg ? '偏高，隔天容易水腫' : undefined,
    ),
    ...figure('喝水', water, 'ml'),
  ];
  const delta = today && next ? measuredDelta(next, today, 'weightKg') : null;
  if (delta !== null) figures.push({ label: '隔天體重', value: signed(delta), unit: '公斤' });
  return {
    figures,
    meals: meals.map((d) => ({
      id: d.id,
      name: d.foodName || d.mealType,
      kcal: whole(d.caloriesKcal),
      time: d.time,
    })),
  };
}
