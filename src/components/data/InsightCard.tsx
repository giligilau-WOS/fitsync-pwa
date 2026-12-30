import React, { useState } from 'react';
import { Figure, Insight, Table } from '../../utils/insights';

export const WIDE_BUTTON =
  'min-h-[52px] w-full rounded-2xl bg-elevated px-4 text-[17px] font-bold active:opacity-80';

/** Keeps a number and its unit on the same line of a headline. */
export const unbroken = (text: string) => text.replace(/ /g, '\u00a0');

/** Reading size of one button in a row of choices. */
const CHOICE = 'min-h-[48px] rounded-2xl px-4 text-[17px] font-bold';

export const Choices = <T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) => (
  <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
    {options.map((o) => (
      <button
        key={o.key}
        aria-pressed={o.key === value}
        onClick={() => onChange(o.key)}
        className={`${CHOICE} ${o.key === value ? 'bg-ink text-canvas' : 'bg-elevated'}`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

export const Progress: React.FC<{ pct: number }> = ({ pct }) => (
  <div
    role="progressbar"
    aria-label="資料累積進度"
    aria-valuenow={pct}
    aria-valuemin={0}
    aria-valuemax={100}
    className="mt-3 h-3.5 overflow-hidden rounded-full bg-elevated"
  >
    <div className="h-full rounded-full bg-ink" style={{ width: `${Math.max(3, pct)}%` }} />
  </div>
);

const Hero: React.FC<{ figure: Figure }> = ({ figure }) => (
  <div className="pb-2 pt-3">
    <p className="text-base text-mute">{figure.label}</p>
    <p className="whitespace-nowrap text-[52px] font-extrabold leading-[1.1] tabular-nums tracking-tight max-[372px]:text-[46px]">
      {figure.value}
      {figure.unit && (
        <small className="ml-1.5 text-xl font-bold tracking-normal">{figure.unit}</small>
      )}
    </p>
    {figure.note && <p className="mt-1 text-[15px] text-mute">{figure.note}</p>}
  </div>
);

export const Figures: React.FC<{ rows: Figure[] }> = ({ rows }) => (
  <dl>
    {rows.map((r) => (
      <div
        key={r.label}
        className="flex min-h-[54px] items-center justify-between gap-3 border-t border-borderSubtle py-2"
      >
        <dt className="min-w-0 text-[17px]">
          {r.label}
          {r.note && <span className="block text-[15px] leading-snug text-mute">{r.note}</span>}
        </dt>
        <dd className="shrink-0 whitespace-nowrap text-[26px] font-extrabold leading-tight tabular-nums">
          {r.value}
          {r.unit && <small className="ml-1 text-base font-medium text-mute">{r.unit}</small>}
        </dd>
      </div>
    ))}
  </dl>
);

const FIRST_ROWS = 5;

/** Wide text goes to the last column of a three-column table, so it may wrap there. */
const DataTable: React.FC<{ table: Table; onRow?: (key: string) => void }> = ({ table, onRow }) => {
  const [limit, setLimit] = useState(FIRST_ROWS);
  const hidden = table.rows.length - limit;
  return (
    <>
      <table className="mt-3 w-full border-collapse text-[17px] tabular-nums max-[372px]:text-base">
        <thead>
          <tr className="border-b border-borderSubtle text-[15px] text-mute max-[372px]:text-sm">
            {table.head.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`whitespace-nowrap py-2 font-semibold ${i === 0 ? 'text-left' : 'pl-2 text-right'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.slice(0, limit).map((row) => (
            <tr
              key={row.key}
              onClick={onRow && (() => onRow(row.key))}
              className={`border-b border-borderSubtle ${onRow ? 'cursor-pointer active:bg-elevated' : ''}`}
            >
              {row.cells.map((cell, i) => (
                <td
                  key={i}
                  className={`h-[50px] py-1.5 leading-snug ${i === 0 ? 'text-left' : 'pl-2 text-right'} ${
                    row.strong === i ? 'font-extrabold text-amber-300' : ''
                  }`}
                >
                  {i === 0 && onRow ? (
                    <button className="min-h-[44px] font-bold underline underline-offset-4">
                      {cell}
                    </button>
                  ) : (
                    cell
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hidden > 0 && (
        <button
          onClick={() => setLimit(limit + 10)}
          className="mt-1 min-h-[48px] w-full text-[17px] font-bold"
        >
          看更早的
        </button>
      )}
    </>
  );
};

/** The conclusion, one big figure, the other figures one per line, and the details last. */
export const InsightCard: React.FC<{
  id: string;
  insight: Insight;
  /** Keep the table behind a button. */
  folded?: boolean;
  tableNote?: string;
  onRow?: (key: string) => void;
  /** Shown between the conclusion and the figures. */
  picture?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ id, insight, folded, tableNote, onRow, picture, children }) => {
  const [open, setOpen] = useState(!folded);
  const { waiting, warning, hero, rows, advice, table } = insight;
  return (
    <section
      id={`data-${id}`}
      className="data-anchor border-t border-borderSubtle py-6 first:border-t-0 first:pt-2"
    >
      <h2 className="headline text-2xl font-extrabold leading-tight">{unbroken(insight.title)}</h2>
      <p className="mt-1 text-[15px] text-mute">{insight.term}</p>
      {waiting && <Progress pct={waiting.pct} />}
      {warning && (
        <p className="mt-3 rounded-2xl bg-warn px-3.5 py-2.5 text-base font-semibold text-onWarn">
          {warning}
        </p>
      )}
      {picture}
      {hero && <Hero figure={hero} />}
      {rows && rows.length > 0 && (
        <div className={hero ? '' : 'mt-3'}>
          <Figures rows={rows} />
        </div>
      )}
      {advice && <p className="mt-2 text-[17px] leading-relaxed">{advice}</p>}
      {table && open && (
        <>
          <DataTable table={table} onRow={onRow} />
          {tableNote && <p className="mt-2 text-[15px] text-mute">{tableNote}</p>}
        </>
      )}
      {table && folded && (
        <button
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`mt-3.5 ${WIDE_BUTTON}`}
        >
          {open ? '收起明細' : '看明細'}
        </button>
      )}
      {children}
    </section>
  );
};
