import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { monthDay } from '../../utils/localDate';
import {
  Session,
  SessionRef,
  SessionMeasure,
  exerciseRows,
  sessionKinds,
  sessionLog,
  sessionTitle,
} from '../../utils/moves';
import { Records } from '../../utils/today';
import { CardioDetail } from './CardioDetail';
import { Choices, Figures, InsightCard, WIDE_BUTTON } from './InsightCard';

const PLOT = 150;

/** One column per session with its value on top, so no axis is needed. */
const Columns: React.FC<{
  sessions: Session[];
  measure: SessionMeasure;
  selected: string;
  onSelect: (id: string) => void;
}> = ({ sessions, measure, selected, onSelect }) => {
  const max = Math.max(...sessions.map(measure.of), 1);
  return (
    <div role="group" aria-label={`最近幾次的${measure.label}`} className="flex">
      {sessions.map((s) => {
        const value = measure.of(s);
        const text = value > 0 ? value.toLocaleString(undefined, { maximumFractionDigits: value < 10 ? 2 : 1 }) : '沒記';
        const on = s.id === selected;
        return (
          <button
            key={s.id}
            aria-pressed={on}
            aria-label={`${monthDay(s.date)} ${s.name}，${text}${value > 0 ? ` ${measure.unit}` : ''}`}
            onClick={() => onSelect(s.id)}
            className="flex min-w-0 max-w-[76px] flex-1 flex-col items-center justify-end whitespace-nowrap tabular-nums"
            style={{ height: PLOT + 62 }}
          >
            <span className={value > 0 ? 'text-[15px] font-bold max-[372px]:text-sm' : 'text-sm text-mute'}>{text}</span>
            <span
              className={`mt-1 block w-8 rounded-t bg-chartMove ${on ? '' : 'opacity-60'}`}
              style={{ height: value > 0 ? Math.max(4, (value / max) * PLOT) : 0 }}
            />
            <span className="w-full border-t-2 border-borderSubtle pt-1.5">
              <span
                className={`rounded-full px-1.5 py-0.5 text-sm max-[372px]:px-1 max-[372px]:text-[13px] ${on ? 'bg-ink font-bold text-canvas' : 'text-mute'}`}
              >
                {monthDay(s.date)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
};

/** The latest sessions of one kind next to each other, and everything about the one picked. */
export const SessionLog: React.FC<{
  records: Records;
  today: string;
  /** Session to start with. */
  first?: SessionRef;
  onOpenDay: (date: string) => void;
}> = ({ records, today, first, onOpenDay }) => {
  const kinds = useMemo(() => sessionKinds(records), [records]);
  const [chosen, setChosen] = useState(first?.kind);
  const [measureKey, setMeasureKey] = useState('');
  const [picked, setPicked] = useState(first?.id);
  const kind = chosen && kinds.includes(chosen) ? chosen : kinds[0];
  const { insight, sessions, measures } = useMemo(
    () => sessionLog(records, kind, today, kind === first?.kind ? first?.id : undefined),
    [records, kind, today, first],
  );
  const measure = measures.find((m) => m.key === measureKey) ?? measures[0];
  const session = sessions.find((s) => s.id === picked) ?? sessions[sessions.length - 1];
  const heading = session && sessionTitle(session);

  return (
    <InsightCard id="log" insight={insight}>
      {session && (
        <>
          {kinds.length > 1 && (
            <div className="relative mt-3">
              <select
                aria-label="看哪種運動"
                value={kind}
                onChange={(e) => {
                  setChosen(e.target.value);
                  setPicked(undefined);
                }}
                className="h-[52px] w-full appearance-none rounded-2xl border-[1.5px] border-mute/50 bg-canvas pl-3.5 pr-11 !text-[17px] font-bold text-ink"
              >
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3.5 top-4 h-5 w-5" />
            </div>
          )}
          {measure && (
            <>
              <div className="mb-3 mt-3">
                <Choices
                  label="比什麼"
                  options={measures}
                  value={measure.key}
                  onChange={setMeasureKey}
                />
              </div>
              <p className="text-[15px] text-mute">單位：{measure.unit}</p>
              <Columns
                sessions={sessions}
                measure={measure}
                selected={session.id}
                onSelect={setPicked}
              />
            </>
          )}
          <div className="mt-4 rounded-[20px] bg-elevated p-4">
            <h3 className="text-xl font-extrabold leading-tight">{heading.title}</h3>
            <p className="mb-3 mt-0.5 text-[17px]">{heading.amount}</p>
            {session.cardio && <CardioDetail entry={session.cardio} />}
            {session.sets && <Figures rows={exerciseRows(session.sets)} />}
          </div>
          <button onClick={() => onOpenDay(session.date)} className={`mt-3 ${WIDE_BUTTON}`}>
            打開這一天，可以修改
          </button>
        </>
      )}
    </InsightCard>
  );
};
