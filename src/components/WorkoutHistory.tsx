import React, { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { CardioEntry, StrengthSetEntry, calculateEstimated1RM } from '../types/fitness';
import { pairTag, shortName } from '../utils/workout';

const PAGE = 5;
const ICON_BUTTON =
  'flex h-11 w-11 shrink-0 items-center justify-center text-slate-500 hover:text-slate-200';

const ShowMore: React.FC<{ hidden: number; onClick: () => void }> = ({ hidden, onClick }) =>
  hidden > 0 ? (
    <button onClick={onClick} className="w-full py-2.5 text-sm font-semibold text-strength">
      顯示更早的紀錄（{hidden}）
    </button>
  ) : null;

export const CardioHistory: React.FC<{
  entries: CardioEntry[];
  onEdit: (entry: CardioEntry) => void;
  onDelete: (entry: CardioEntry) => void;
}> = ({ entries, onEdit, onDelete }) => {
  const [limit, setLimit] = useState(PAGE);
  const sorted = [...entries].sort((a, b) =>
    `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`),
  );
  if (sorted.length === 0) return null;
  return (
    <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
      <h3 className="text-base font-bold text-white">有氧紀錄</h3>
      <ul className="divide-y divide-borderSubtle">
        {sorted.slice(0, limit).map((c) => (
          <li key={c.id} className="flex items-center py-1.5">
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-slate-100">
                {c.activityType} {c.durationMin} 分鐘
              </p>
              <p className="text-sm text-slate-400">
                {c.date} {c.time} · {c.activeKcal} kcal
              </p>
            </div>
            <button onClick={() => onEdit(c)} aria-label="修改有氧紀錄" className={ICON_BUTTON}>
              <Pencil className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                if (window.confirm(`刪除 ${c.date} 的${c.activityType} ${c.durationMin} 分鐘？`))
                  onDelete(c);
              }}
              aria-label="刪除有氧紀錄"
              className={ICON_BUTTON}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <ShowMore hidden={sorted.length - limit} onClick={() => setLimit(limit + 20)} />
    </section>
  );
};

const SetRow: React.FC<{
  set: StrengthSetEntry;
  onChange: (before: StrengthSetEntry, after: StrengthSetEntry | null) => void;
}> = ({ set, onChange }) => {
  const [draft, setDraft] = useState<{ weight: string; reps: string } | null>(null);
  const unit = set.isTimeBased ? '秒' : '下';

  if (draft) {
    const weightKg = Number(draft.weight);
    const reps = Number(draft.reps);
    const valid = weightKg >= 0 && reps > 0;
    return (
      <li className="flex items-center gap-2 py-2 text-base text-slate-300">
        <input
          type="number"
          step="0.5"
          aria-label="重量 (kg)"
          value={draft.weight}
          onChange={(e) => setDraft({ ...draft, weight: e.target.value })}
          className="h-11 w-20 rounded-xl bg-elevated px-3 text-base text-white"
        />
        kg
        <input
          type="number"
          aria-label={set.isTimeBased ? '秒數' : '次數'}
          value={draft.reps}
          onChange={(e) => setDraft({ ...draft, reps: e.target.value })}
          className="h-11 w-16 rounded-xl bg-elevated px-3 text-base text-white"
        />
        {unit}
        <button
          disabled={!valid}
          onClick={() => {
            onChange(set, {
              ...set,
              weightKg,
              reps,
              estimated1Rm: calculateEstimated1RM(weightKg, reps, set.isTimeBased),
              volumeKg: set.isTimeBased ? 0 : Number((weightKg * reps).toFixed(1)),
            });
            setDraft(null);
          }}
          className="ml-auto h-11 rounded-xl bg-strength px-3 text-sm font-bold text-canvas disabled:opacity-40"
        >
          儲存
        </button>
        <button onClick={() => setDraft(null)} className="h-11 px-1 text-sm text-slate-400">
          取消
        </button>
      </li>
    );
  }
  return (
    <li className="flex items-center text-base">
      <span className="min-w-0 flex-1 truncate text-slate-300">
        {pairTag(set.notes) && (
          <span className="mr-1.5 rounded-md bg-pair px-1.5 py-0.5 text-[13px] font-bold text-onPair">
            超級組{pairTag(set.notes)}
          </span>
        )}
        {shortName(set.exerciseName)} 第 {set.setNumber} 組
      </span>
      <span className="font-semibold text-slate-100">
        {set.weightKg > 0 ? `${set.weightKg} kg × ` : ''}
        {set.reps} {unit}
      </span>
      <button
        onClick={() => setDraft({ weight: String(set.weightKg), reps: String(set.reps) })}
        aria-label="修改這一組"
        className={ICON_BUTTON}
      >
        <Pencil className="h-4 w-4" />
      </button>
      <button
        onClick={() => {
          if (window.confirm(`刪除「${set.exerciseName} 第 ${set.setNumber} 組」？`))
            onChange(set, null);
        }}
        aria-label="刪除這一組"
        className={ICON_BUTTON}
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
};

export const StrengthHistory: React.FC<{
  sets: StrengthSetEntry[];
  onChange: (before: StrengthSetEntry, after: StrengthSetEntry | null) => void;
}> = ({ sets, onChange }) => {
  const [limit, setLimit] = useState(PAGE);
  const bySession = new Map<string, StrengthSetEntry[]>();
  for (const s of sets) {
    const key = `${s.date}_${s.sessionId}`;
    bySession.set(key, [...(bySession.get(key) ?? []), s]);
  }
  const sessions = [...bySession.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  if (sessions.length === 0) return null;
  return (
    <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
      <h3 className="text-base font-bold text-white">重訓紀錄</h3>
      <div className="divide-y divide-borderSubtle">
        {sessions.slice(0, limit).map(([key, list]) => (
          <details key={key}>
            <summary className="cursor-pointer py-3 text-base font-semibold text-slate-100">
              {list[0].date} {[...new Set(list.map((s) => s.primaryMuscle))].join('、')}
              <span className="ml-2 text-sm font-normal text-slate-400">{list.length} 組</span>
            </summary>
            <ul className="pb-2">
              {list.map((s) => (
                <SetRow key={s.id} set={s} onChange={onChange} />
              ))}
            </ul>
          </details>
        ))}
      </div>
      <ShowMore hidden={sessions.length - limit} onClick={() => setLimit(limit + 20)} />
    </section>
  );
};
