import { expect, it } from 'vitest';
import { CardioEntry, StrengthSetEntry } from '../types/fitness';
import { ALL_CARDIO, STRENGTH, cardioView, sessionKinds, sessionLog, sessionTitle } from '../utils/moves';
import { Records } from '../utils/today';

const cardio = (more: Partial<CardioEntry>): CardioEntry => ({
  id: String(Math.random()), date: '2026-05-20', time: '19:00', activityType: '慢跑',
  durationMin: 40, activeKcal: 260, source: 'manual', ...more,
});
const text = (list: { label: string; value: string; unit?: string }[]) =>
  list.map((f) => [f.label, f.value, f.unit].filter(Boolean).join(' '));

it('reads the measurements a watch screenshot leaves in the notes', () => {
  const v = cardioView(cardio({
    activityType: '室外自行車', durationMin: 30, distanceKm: 7.5, avgHr: 108, maxHr: 121, avgPace: '4\'00"', rpe: 3,
    notes: '室外自行車｜某市｜20°C 濕度80%｜爬升8m｜均速15.1km/h｜Z1 29:30｜心率範圍90-121',
  }));
  expect(text(v.main)).toEqual(['距離 7.5 公里', '平均速度 15.1 公里/時', '平均心率 108 下/分']);
  expect(v.zones).toEqual([1770, 0, 0, 0, 0]);
  expect(v.effort).toBe('幾乎整段都很輕鬆');
  expect(text(v.more)).toEqual(['費力程度 3/10', '爬升 8 公尺', '心率範圍 90–121']);
  expect(v.notes).toBe('某市，20°C 濕度80%');
});

it('shows pace for a run, and the time in every heart rate zone', () => {
  const v = cardioView(cardio({
    distanceKm: 3.5, avgHr: 140, maxHr: 160, avgPace: '11\'25"',
    notes: '18°C 濕度70%｜功率140W｜步頻142｜振幅7.5cm｜觸地320ms｜Z1 10:00 / Z2 09:00 / Z3 18:30 / Z4 02:30',
  }));
  expect(text(v.main)).toEqual(['距離 3.5 公里', '每公里 11\'25"', '平均心率 140 下/分']);
  expect(v.zones).toEqual([600, 540, 1110, 150, 0]);
  expect(v.effort).toBe('有點喘的時間最長');
  expect(text(v.more)).toEqual([
    '最高心率 160 下/分', '功率 140 瓦', '步頻 142', '上下振幅 7.5 公分', '觸地時間 320 毫秒',
  ]);
  expect(v.notes).toBe('18°C 濕度70%');
});

it('works out what is missing, and leaves other notes alone', () => {
  expect(text(cardioView(cardio({ distanceKm: 5 })).main)).toEqual(['距離 5 公里', '每公里 8\'00"']);
  expect(text(cardioView(cardio({ activityType: '室內健身車', distanceKm: 14 })).main)[1]).toBe('平均速度 21.0 公里/時');
  expect(text(cardioView(cardio({ activityType: '游泳', distanceKm: 1 })).main)).toEqual(['距離 1 公里']);
  const plain = cardioView(cardio({ activityType: '羽球', notes: '雙打 6 場，膝蓋有點緊' }));
  expect(plain).toEqual({ main: [], zones: null, effort: '', more: [], notes: '雙打 6 場，膝蓋有點緊' });
  expect(cardioView(cardio({ notes: 'Z2 9分30秒、Z5 1:00:10' })).zones).toEqual([0, 570, 0, 0, 3610]);
});

const set = (date: string, sessionId: string, more: Partial<StrengthSetEntry> = {}) =>
  ({ id: `${date}${sessionId}${Math.random()}`, date, sessionId, exerciseId: 'a', exerciseName: '胸推', setNumber: 1,
    weightKg: 40, reps: 10, volumeKg: 400, primaryMuscle: '胸', secondaryMuscles: [], ...more }) as StrengthSetEntry;
const records: Records = {
  body: [], diet: [], water: [],
  cardio: [
    cardio({ id: 'c3', date: '2026-05-20', distanceKm: 4 }),
    cardio({ id: 'c1', date: '2026-04-01', distanceKm: 3 }),
    cardio({ id: 'c2', date: '2026-05-10', activityType: '室外自行車', distanceKm: 12, durationMin: 50.4, activeKcal: 0 }),
  ],
  strength: [set('2026-05-19', 's1'), set('2026-05-19', 's1')],
};

it('puts the latest sessions next to each other', () => {
  expect(sessionKinds(records)).toEqual([ALL_CARDIO, '慢跑', '室外自行車', STRENGTH]);
  const all = sessionLog(records, ALL_CARDIO, '2026-05-21');
  expect(all.insight.title).toBe('近 30 天有氧 2 次，共 90 分鐘');
  expect(all.sessions.map((s) => s.id)).toEqual(['c1', 'c2', 'c3']);
  expect(all.measures.map((m) => m.label)).toEqual(['時間', '消耗']); // no distance across sports
  expect(sessionTitle(all.sessions[1])).toEqual({ title: '5/10 室外自行車', amount: '50 分鐘' });
  const runs = sessionLog(records, '慢跑', '2026-05-21');
  expect(runs.measures.map((m) => m.label)).toEqual(['時間', '距離', '消耗']);
  const lifts = sessionLog(records, STRENGTH, '2026-05-21');
  expect(lifts.insight.title).toBe('近 30 天重訓 1 次，共 2 組');
  expect(lifts.measures.map((m) => m.of(lifts.sessions[0]))).toEqual([800, 2]);
});

it('shows an older session with the ones before it', () => {
  const runs = Array.from({ length: 9 }, (_, i) => cardio({ id: `r${i}`, date: `2026-05-1${i}` }));
  const log = (id?: string) => sessionLog({ ...records, cardio: runs }, '慢跑', '2026-05-21', id);
  const ids = (id?: string) => log(id).sessions.map((s) => s.id).join();
  expect(ids()).toBe('r3,r4,r5,r6,r7,r8');
  expect(ids('r4')).toBe(ids());
  expect(ids('r1')).toBe('r0,r1');
  expect(log('r1').insight.term).toBe('5/11 和之前 2 次，點一條看那一次');
  expect(ids('gone')).toBe(ids());
});

it('says what is missing', () => {
  expect(sessionKinds({ ...records, cardio: [], strength: [] })).toEqual([]);
  expect(sessionLog(records, undefined, '2026-05-21').sessions).toEqual([]);
  expect(sessionLog(records, '慢跑', '2026-08-01').insight.title).toBe('近 30 天沒有慢跑的紀錄');
});
