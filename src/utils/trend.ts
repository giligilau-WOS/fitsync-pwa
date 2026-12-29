export interface Trend {
  perDay: number;
  /** Trend-line values at the first and last reading. */
  start: number;
  end: number;
  spanDays: number;
  startDate: string;
  endDate: string;
  /** Distinct days with a reading. */
  readings: number;
}

const DAY_MS = 86400000;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Theil–Sen trend line (median of all pairwise slopes) over the last `windowDays`,
 * so one or two water-weight days barely move the result. Several readings on the
 * same day are averaged. Null when there are fewer than 2 days.
 */
export function computeTrend(
  points: { date: string; value: number }[],
  windowDays = 30,
): Trend | null {
  const byDay = new Map<string, number[]>();
  for (const p of points) {
    if (p.value > 0) byDay.set(p.date, [...(byDay.get(p.date) ?? []), p.value]);
  }
  const all = [...byDay.entries()]
    .map(([date, v]) => ({
      date,
      day: Math.round(new Date(date).getTime() / DAY_MS),
      value: v.reduce((a, b) => a + b, 0) / v.length,
    }))
    .sort((a, b) => a.day - b.day);
  if (all.length < 2) return null;

  const last = all[all.length - 1];
  const days = all.filter((d) => last.day - d.day <= windowDays);
  if (days.length < 2) return null;

  const slopes: number[] = [];
  for (let i = 0; i < days.length; i++) {
    for (let j = i + 1; j < days.length; j++) {
      slopes.push((days[j].value - days[i].value) / (days[j].day - days[i].day));
    }
  }
  const perDay = median(slopes);
  const first = days[0];
  const start = median(days.map((d) => d.value - perDay * (d.day - first.day)));
  const spanDays = last.day - first.day;
  return {
    perDay,
    start,
    end: start + perDay * spanDays,
    spanDays,
    startDate: first.date,
    endDate: last.date,
    readings: days.length,
  };
}
