import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CardioEntry } from '../../types/fitness';
import { ZONE_FEEL, cardioView } from '../../utils/moves';

const minutesText = (seconds: number) =>
  seconds === 0 ? '0 分' : seconds < 60 ? '不到 1 分' : `${Math.round(seconds / 60)} 分`;

/** One cardio session to read at a glance: large figures, then the time in each heart rate zone. */
export const CardioDetail: React.FC<{
  entry: CardioEntry;
  /** Keep the smaller figures behind a button. */
  folded?: boolean;
  /** Buttons, shown before the smaller figures. */
  children?: React.ReactNode;
}> = ({ entry, folded, children }) => {
  const [open, setOpen] = useState(!folded);
  const details = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (folded && open) details.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [folded, open]);
  const { main, zones, effort, more, notes } = useMemo(() => cardioView(entry), [entry]);
  const longest = Math.max(...(zones ?? [0]));
  return (
    <div className="grid gap-3.5">
      {main.length > 0 && (
        <dl className="grid grid-flow-col justify-between gap-2">
          {main.map((f) => (
            <div key={f.label}>
              <dt className="text-[15px] text-mute">{f.label}</dt>
              <dd className="whitespace-nowrap text-[28px] font-extrabold leading-tight tabular-nums max-[372px]:text-2xl">
                {f.value}
                {f.unit && <small className="block text-[15px] font-medium text-mute">{f.unit}</small>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {zones && (
        <div>
          <p className="text-lg font-extrabold leading-tight">{effort}</p>
          <p className="mb-2 mt-0.5 text-[15px] text-mute">心率區間，1 最輕鬆，5 最喘</p>
          <ul className="grid gap-1">
            {zones.map((seconds, i) => (
              <li key={i} className={`flex items-center gap-2 text-base ${seconds ? '' : 'text-mute'}`}>
                <span className="w-[76px] shrink-0">
                  <b className="mr-1.5 tabular-nums">{i + 1}</b>
                  {ZONE_FEEL[i]}
                </span>
                <span className="h-5 min-w-0 flex-1">
                  <span
                    className="block h-full rounded-r bg-chartMove"
                    style={{ width: `${(seconds / longest) * 100}%`, minWidth: seconds ? 3 : 0 }}
                  />
                </span>
                <b className="shrink-0 whitespace-nowrap text-right tabular-nums">{minutesText(seconds)}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      {children}
      {folded && (more.length > 0 || notes) && (
        <button
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="-my-2 min-h-[44px] justify-self-start text-base font-bold underline underline-offset-4"
        >
          {open ? '收起細項' : '看細項'}
        </button>
      )}
      {open && (more.length > 0 || notes) && (
        <div ref={details} className="grid scroll-my-6 gap-3.5">
          {more.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
              {more.map((f) => (
                <div key={f.label}>
                  <dt className="text-[15px] text-mute">{f.label}</dt>
                  <dd className="text-[17px] font-bold tabular-nums">
                    {f.value}
                    {f.unit && <span className="ml-1 text-[15px] font-medium text-mute">{f.unit}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {notes && <p className="break-words text-[15px] text-mute">{notes}</p>}
        </div>
      )}
    </div>
  );
};
