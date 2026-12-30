import { CardioActivityType, readCardioType } from '../data/cardio';
import { CardioEntry, StrengthSetEntry } from '../types/fitness';
import { Figure, Insight } from './insights';
import { monthDay, shiftDay } from './localDate';
import { Records } from './today';
import { groupSets, setText, shortName } from './workout';

// ---- One cardio session --------------------------------------------------------------------

export interface CardioView {
  /** Distance, pace or speed, and heart rate. */
  main: Figure[];
  /** Seconds in heart rate zones 1 to 5; null when not recorded. */
  zones: number[] | null;
  /** How hard it was, in one line. */
  effort: string;
  more: Figure[];
  /** What is left of the notes. */
  notes: string;
}

/** What each heart rate zone feels like. */
export const ZONE_FEEL = ['很輕鬆', '輕鬆', '有點喘', '很喘', '非常喘'];

/** 「Z1 10:52」, 「Z3 1:02:03」 or 「Z2 9分30秒」 */
const ZONE = /Z([1-5])\s*[:：]?\s*(?:(\d+):(\d{2})(?::(\d{2}))?|(\d+)\s*分鐘?(?:\s*(\d+)\s*秒)?)/gi;
/** A measurement in the notes: 「爬升7m」, 「均速 14.4 km/h」, 「心率範圍92-122」 */
const MEASURED = /^([\u4e00-\u9fff]{2,5})\s*[:：]?\s*(\d[\d.,:'"′″–~-]*)\s*([a-z%°/]{0,6})$/i;
const UNITS: Record<string, string> = {
  m: '公尺', km: '公里', cm: '公分', w: '瓦', ms: '毫秒', 'km/h': '公里/時', bpm: '下/分',
};
const NAMES: Record<string, string> = { 觸地: '觸地時間', 振幅: '上下振幅', 均速: '平均速度' };

const ON_FOOT: CardioActivityType[] = ['慢跑', '跑步機', '健走', '健行'];
const ON_WHEELS: CardioActivityType[] = ['室外自行車', '室內健身車', '直排輪'];

function paceText(c: CardioEntry): string {
  if (c.avgPace) return c.avgPace;
  const seconds = Math.round((c.durationMin * 60) / c.distanceKm!);
  return `${Math.floor(seconds / 60)}'${String(seconds % 60).padStart(2, '0')}"`;
}

function effortText(zones: number[]): string {
  const most = Math.max(...zones);
  const share = most / zones.reduce((a, b) => a + b, 0);
  const feel = ZONE_FEEL[zones.indexOf(most)];
  if (share >= 0.9) return `幾乎整段都${feel}`;
  return share >= 0.5 ? `大部分時間${feel}` : `${feel}的時間最長`;
}

/** Takes a session apart, including the measurements that are only written in its notes. */
export function cardioView(c: CardioEntry): CardioView {
  const zones = [0, 0, 0, 0, 0];
  const measured: Figure[] = [];
  const rest: string[] = [];
  for (const part of (c.notes ?? '').split(/[｜|\n]/)) {
    const text = part
      .replace(ZONE, (_, zone, a, b, s, min, sec) => {
        const seconds = min
          ? Number(min) * 60 + Number(sec ?? 0)
          : s
            ? Number(a) * 3600 + Number(b) * 60 + Number(s)
            : Number(a) * 60 + Number(b);
        zones[Number(zone) - 1] += seconds;
        return '';
      })
      .replace(/^[\s/，、]+|[\s/，、]+$/g, '');
    if (!text || readCardioType('', text) === c.activityType) continue;
    const m = text.match(MEASURED);
    if (!m) rest.push(text);
    else {
      const [, name, value, unit] = m;
      measured.push({
        label: NAMES[name] ?? name,
        value: value.replace('-', '–'),
        unit: UNITS[unit.toLowerCase()] ?? unit,
      });
    }
  }

  const take = (label: string) => {
    const i = measured.findIndex((f) => f.label === label);
    return i < 0 ? undefined : measured.splice(i, 1)[0];
  };
  const main: Figure[] = [];
  const speed = take('平均速度');
  if (c.distanceKm) {
    main.push({ label: '距離', value: String(Number(c.distanceKm.toFixed(2))), unit: '公里' });
  }
  if (c.distanceKm && c.durationMin > 0 && ON_FOOT.includes(c.activityType)) {
    take('配速');
    main.push({ label: '每公里', value: paceText(c) });
    if (speed) measured.push(speed);
  } else if (speed) {
    main.push(speed);
  } else if (c.distanceKm && c.durationMin > 0 && ON_WHEELS.includes(c.activityType)) {
    const kmh = (c.distanceKm / c.durationMin) * 60;
    main.push({ label: '平均速度', value: kmh.toFixed(1), unit: '公里/時' });
  }
  if (c.avgHr) main.push({ label: '平均心率', value: String(Math.round(c.avgHr)), unit: '下/分' });

  const hasRange = measured.some((f) => f.label === '心率範圍');
  const more: Figure[] = [
    ...(c.maxHr && !hasRange
      ? [{ label: '最高心率', value: String(Math.round(c.maxHr)), unit: '下/分' }]
      : []),
    ...(c.rpe ? [{ label: '費力程度', value: `${c.rpe}/10` }] : []),
    ...measured,
  ];
  const any = zones.some((s) => s > 0);
  return {
    main,
    zones: any ? zones : null,
    effort: any ? effortText(zones) : '',
    more,
    notes: rest.join('，'),
  };
}

// ---- The latest sessions side by side ------------------------------------------------------

export const ALL_CARDIO = '所有有氧';
export const STRENGTH = '重訓';

/** A session to look at, together with the ones before it. */
export interface SessionRef {
  kind: string;
  id: string;
}

export const cardioRef = (c: CardioEntry): SessionRef => ({ kind: c.activityType, id: c.id });
export const strengthRef = ([s]: StrengthSetEntry[]): SessionRef => ({
  kind: STRENGTH,
  id: `${s.date}_${s.sessionId}`,
});

export interface Session {
  id: string;
  date: string;
  name: string;
  cardio?: CardioEntry;
  sets?: StrengthSetEntry[];
}

export interface SessionMeasure {
  key: string;
  label: string;
  unit: string;
  of: (s: Session) => number;
}

const MEASURES: SessionMeasure[] = [
  { key: 'minutes', label: '時間', unit: '分鐘', of: (s) => s.cardio?.durationMin ?? 0 },
  { key: 'distance', label: '距離', unit: '公里', of: (s) => s.cardio?.distanceKm ?? 0 },
  { key: 'kcal', label: '消耗', unit: '大卡', of: (s) => s.cardio?.activeKcal ?? 0 },
  { key: 'hr', label: '平均心率', unit: '下/分', of: (s) => s.cardio?.avgHr ?? 0 },
  { key: 'volume', label: '總重量', unit: '公斤', of: (s) => sum(s.sets ?? [], (x) => x.volumeKg) },
  { key: 'sets', label: '組數', unit: '組', of: (s) => s.sets?.length ?? 0 },
];
const sum = <T>(list: T[], of: (x: T) => number) => list.reduce((total, x) => total + of(x), 0);

/** What can be compared: all cardio, each kind that was recorded, and weights. */
export function sessionKinds(records: Records): string[] {
  const types = [...new Set(records.cardio.map((c) => c.activityType))];
  const count = (type: string) => records.cardio.filter((c) => c.activityType === type).length;
  types.sort((a, b) => count(b) - count(a));
  return [
    ...(types.length > 1 ? [ALL_CARDIO] : []),
    ...types,
    ...(records.strength.length > 0 ? [STRENGTH] : []),
  ];
}

/** Sessions of one kind, oldest first. */
function sessionsOf(records: Records, kind: string): Session[] {
  if (kind === STRENGTH) {
    const sessions = new Map<string, StrengthSetEntry[]>();
    for (const s of records.strength) {
      const key = strengthRef([s]).id;
      sessions.set(key, [...(sessions.get(key) ?? []), s]);
    }
    return [...sessions.entries()]
      .map(([id, sets]) => ({ id, date: sets[0].date, name: STRENGTH, sets }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  return records.cardio
    .filter((c) => kind === ALL_CARDIO || c.activityType === kind)
    .map((c) => ({ id: c.id, date: c.date, name: c.activityType, cardio: c }))
    .sort((a, b) => `${a.date} ${a.cardio.time}`.localeCompare(`${b.date} ${b.cardio.time}`));
}

const SHOWN = 6;
const DAYS = 30;

/** `including` is a session that has to be among the ones shown. */
export function sessionLog(
  records: Records,
  kind: string | undefined,
  today: string,
  including?: string,
) {
  const all = kind ? sessionsOf(records, kind) : [];
  const from = shiftDay(today, 1 - DAYS);
  const recent = all.filter((s) => s.date >= from && s.date <= today);
  const index = all.findIndex((s) => s.id === including);
  const older = index >= 0 && index < all.length - SHOWN;
  const end = older ? index + 1 : all.length;
  const sessions = all.slice(Math.max(0, end - SHOWN), end);
  const mixed = new Set(sessions.map((s) => s.name)).size > 1;
  const total =
    kind === STRENGTH
      ? `${sum(recent, (s) => s.sets!.length)} 組`
      : `${Math.round(sum(recent, (s) => s.cardio!.durationMin)).toLocaleString()} 分鐘`;
  const insight: Insight = !kind
    ? { title: '還沒有運動紀錄', term: '記一次運動，就會畫在這裡' }
    : {
        title:
          recent.length > 0
            ? `近 ${DAYS} 天${kind === ALL_CARDIO ? '有氧' : kind} ${recent.length} 次，共 ${total}`
            : `近 ${DAYS} 天沒有${kind === ALL_CARDIO ? '做有氧' : `${kind}的紀錄`}`,
        term: `${older ? `${monthDay(all[index].date)} 和之前` : '最近'} ${sessions.length} 次，點一條看那一次`,
      };
  return {
    insight,
    sessions,
    // Kilometres of different sports say nothing next to each other.
    measures: MEASURES.filter(
      (m) => !(m.key === 'distance' && mixed) && sessions.some((s) => m.of(s) > 0),
    ),
  };
}

/** 「12/29 室外自行車」 and how much of it. */
export function sessionTitle({ date, name, cardio, sets }: Session): { title: string; amount: string } {
  const amount = cardio
    ? [
        `${Math.round(cardio.durationMin)} 分鐘`,
        cardio.activeKcal > 0 && `${Math.round(cardio.activeKcal).toLocaleString()} 大卡`,
      ]
        .filter(Boolean)
        .join('，')
    : `${sets!.length} 組，共 ${Math.round(sum(sets!, (s) => s.volumeKg)).toLocaleString()} 公斤`;
  return { title: `${monthDay(date)} ${name}`, amount };
}

/** The exercises of a workout, one per line. */
export const exerciseRows = (sets: StrengthSetEntry[]): Figure[] =>
  groupSets(sets)
    .flat()
    .map((x) => ({
      label: shortName(x.exerciseName),
      note: x.sets.map((s) => setText(s, s)).join('、'),
      value: String(x.sets.length),
      unit: '組',
    }));
