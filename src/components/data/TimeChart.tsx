import React, { useLayoutEffect, useRef, useState } from 'react';
import { DayValue } from '../../utils/insights';
import { monthDay } from '../../utils/localDate';

const HEIGHT = 248;
const BARS_HEIGHT = 104;
const TOP = 12;
const BOTTOM = 32; // dates under the chart
const LEFT = 8;
const RIGHT = 52; // values beside the chart

const dayNumber = (date: string) => Math.round(new Date(date).getTime() / 86_400_000);

/** Width on screen, so text is drawn at its real size instead of being scaled with the picture. */
function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Round axis values around the data, four gaps at most. */
export function axisTicks(min: number, max: number): number[] {
  const raw = Math.max(max - min, Math.abs(max) * 0.02, 0.05) / 3;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= raw * 0.999)!;
  const ticks: number[] = [];
  // A value that never changed gets a line in the middle.
  const flat = max - min < step / 100 ? 1 : 0;
  for (let i = Math.floor(min / step) - flat; i <= Math.ceil(max / step) + flat; i++) {
    ticks.push(Number((i * step).toFixed(6)));
  }
  return ticks;
}

interface AreaProps {
  from: string;
  to: string;
  /** Days that can be picked, in order. */
  days: string[];
  selected: string;
  onSelect: (date: string) => void;
  label: string;
  /** What is recorded on the selected day. */
  valueText: string;
  height: number;
  children: (x: (date: string) => number, width: number) => React.ReactNode;
}

/** Picks the nearest day with a finger, the mouse or the arrow keys. Swiping up still scrolls. */
const Area: React.FC<AreaProps> = ({
  from,
  to,
  days,
  selected,
  onSelect,
  label,
  valueText,
  height,
  children,
}) => {
  const [ref, width] = useWidth();
  const first = dayNumber(from);
  const total = Math.max(1, dayNumber(to) - first);
  const x = (date: string) => LEFT + ((dayNumber(date) - first) / total) * (width - LEFT - RIGHT);
  const index = Math.max(0, days.indexOf(selected));

  const pick = (e: React.PointerEvent) => {
    const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = days[0];
    for (const d of days) if (Math.abs(x(d) - at) < Math.abs(x(best) - at)) best = d;
    if (best && best !== selected) onSelect(best);
  };

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, days.length - 1)}
      aria-valuenow={index}
      aria-valuetext={valueText}
      onPointerDown={pick}
      onPointerMove={pick}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = days[index + step];
        if (next) onSelect(next);
      }}
      className="touch-pan-y select-none rounded-lg"
      style={{ height }}
    >
      {width > 0 && (
        <svg width={width} height={height} className="block">
          {children(x, width)}
        </svg>
      )}
    </div>
  );
};

type SharedProps = Pick<
  AreaProps,
  'from' | 'to' | 'days' | 'selected' | 'onSelect' | 'label' | 'valueText'
>;

/** Readings as dots, with a line through their averages. One unit per chart. */
export const TimeChart: React.FC<
  SharedProps & {
    readings: DayValue[];
    line: DayValue[];
    colour: string;
    /** Text of the last day, e.g. 今天. */
    endText: string;
  }
> = ({ readings, line, colour, endText, ...area }) => {
  const values = [...readings, ...line].map((p) => p.value);
  const ticks = axisTicks(Math.min(...values), Math.max(...values));
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const y = (value: number) => TOP + ((high - value) / (high - low)) * (HEIGHT - TOP - BOTTOM);
  const digits = Math.max(0, -Math.floor(Math.log10(ticks[1] - ticks[0]) + 1e-9));
  const picked = readings.find((p) => p.date === area.selected);
  const radius = readings.length > 45 ? 3 : 4.5;

  return (
    <Area {...area} height={HEIGHT}>
      {(x, width) => (
        <>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={LEFT}
                x2={width - RIGHT + 4}
                y1={y(t)}
                y2={y(t)}
                className="stroke-borderSubtle"
              />
              <text
                x={width}
                y={y(t) + 5}
                textAnchor="end"
                className="fill-mute text-[15px] tabular-nums"
              >
                {t.toLocaleString(undefined, {
                  minimumFractionDigits: digits,
                  maximumFractionDigits: digits,
                })}
              </text>
            </g>
          ))}
          <text x={LEFT} y={HEIGHT - 6} className="fill-mute text-[15px]">
            {monthDay(area.from)}
          </text>
          <text
            x={width - RIGHT + 4}
            y={HEIGHT - 6}
            textAnchor="end"
            className="fill-mute text-[15px]"
          >
            {endText}
          </text>
          <line
            x1={x(area.selected)}
            x2={x(area.selected)}
            y1={TOP}
            y2={HEIGHT - BOTTOM}
            strokeWidth={1.5}
            className="stroke-mute"
          />
          {readings.map((p) => (
            <circle
              key={p.date}
              cx={x(p.date)}
              cy={y(p.value)}
              r={radius}
              className="fill-mute"
              opacity={0.6}
            />
          ))}
          <path
            d={`M${line.map((p) => `${x(p.date).toFixed(1)} ${y(p.value).toFixed(1)}`).join('L')}`}
            fill="none"
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={colour}
          />
          {picked && (
            <circle
              cx={x(picked.date)}
              cy={y(picked.value)}
              r={7}
              strokeWidth={2.5}
              className="fill-ink stroke-canvas"
            />
          )}
        </>
      )}
    </Area>
  );
};

/** Amounts per day, on the same dates as the chart above it. */
export const TimeBars: React.FC<SharedProps & { values: DayValue[] }> = ({ values, ...area }) => {
  const max = Math.max(...values.map((v) => v.value), 1);
  const base = BARS_HEIGHT - 4;
  const slots = Math.max(1, dayNumber(area.to) - dayNumber(area.from));
  return (
    <Area {...area} height={BARS_HEIGHT}>
      {(x, width) => {
        const slot = (width - LEFT - RIGHT) / slots;
        const w = Math.max(2, Math.min(14, slot - 2));
        return (
          <>
            {values.map((v) => {
              const h = Math.max(3, (v.value / max) * (base - 6));
              const r = Math.min(4, w / 2, h);
              const left = x(v.date) - w / 2;
              return (
                <path
                  key={v.date}
                  d={`M${left} ${base}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`}
                  className="fill-chartMove"
                  opacity={v.date === area.selected ? 1 : 0.75}
                />
              );
            })}
            <line
              x1={LEFT}
              x2={width - RIGHT + 4}
              y1={base + 1}
              y2={base + 1}
              strokeWidth={2}
              className="stroke-borderSubtle"
            />
            <line
              x1={x(area.selected)}
              x2={x(area.selected)}
              y1={0}
              y2={base}
              strokeWidth={1.5}
              className="stroke-mute"
            />
          </>
        );
      }}
    </Area>
  );
};
