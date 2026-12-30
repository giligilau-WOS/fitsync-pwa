import React, { useRef, useState } from 'react';
import { Dumbbell, Flame } from 'lucide-react';
import { CARDIO_TYPES, CardioActivityType, CardioEntry, StrengthSetEntry } from '../types/fitness';
import { CardioHistory, StrengthHistory } from '../components/WorkoutHistory';
import { useDateFollowingToday } from '../utils/localDate';

interface WorkoutPageProps {
  strengthSets: StrengthSetEntry[];
  onOpenWorkout: () => void;
  onChangeStrength: (before: StrengthSetEntry, after: StrengthSetEntry | null) => void;
  cardioEntries: CardioEntry[];
  onAddCardio: (entry: CardioEntry) => void;
  onChangeCardio: (before: CardioEntry, after: CardioEntry | null) => void;
}

export const WorkoutPage: React.FC<WorkoutPageProps> = ({
  strengthSets,
  onOpenWorkout,
  onChangeStrength,
  cardioEntries,
  onAddCardio,
  onChangeCardio,
}) => {
  const [subMode, setSubMode] = useState<'strength' | 'cardio'>('strength');
  const [workoutSavedMsg, setWorkoutSavedMsg] = useState<string | null>(null);

  // Cardio form
  const { date: cardioDate, setDate: setCardioDate, today } = useDateFollowingToday();
  const [cardioType, setCardioType] = useState<CardioActivityType>('慢跑');
  const [cardioTime, setCardioTime] = useState('19:30');
  const [cardioDuration, setCardioDuration] = useState('');
  const [cardioActiveKcal, setCardioActiveKcal] = useState('');
  const [cardioAvgHr, setCardioAvgHr] = useState('');
  const [editingCardio, setEditingCardio] = useState<CardioEntry | null>(null);
  const cardioFormRef = useRef<HTMLFormElement>(null);
  const [cardioDistance, setCardioDistance] = useState('');
  const [cardioNotes, setCardioNotes] = useState('');

  const resetCardioForm = () => {
    setEditingCardio(null);
    setCardioDuration('');
    setCardioActiveKcal('');
    setCardioAvgHr('');
    setCardioDistance('');
    setCardioNotes('');
  };

  const startEditCardio = (c: CardioEntry) => {
    setEditingCardio(c);
    setCardioType(c.activityType);
    setCardioDate(c.date);
    setCardioTime(c.time);
    setCardioDuration(String(c.durationMin));
    setCardioActiveKcal(String(c.activeKcal));
    setCardioAvgHr(c.avgHr ? String(c.avgHr) : '');
    setCardioDistance(c.distanceKm ? String(c.distanceKm) : '');
    setCardioNotes(c.notes ?? '');
    cardioFormRef.current?.scrollIntoView({ block: 'start' });
  };

  const handleSaveCardio = (e: React.FormEvent) => {
    e.preventDefault();
    const entry: CardioEntry = {
      ...editingCardio, // keep fields the form does not show
      id: editingCardio?.id ?? `c_${Date.now()}`,
      date: cardioDate,
      time: cardioTime,
      activityType: cardioType,
      durationMin: Number(cardioDuration) || 0,
      activeKcal: Number(cardioActiveKcal) || 0,
      avgHr: cardioAvgHr ? Number(cardioAvgHr) : undefined,
      distanceKm: cardioDistance ? Number(cardioDistance) : undefined,
      source: editingCardio?.source ?? 'manual',
      notes: cardioNotes || undefined,
    };
    if (editingCardio) {
      onChangeCardio(editingCardio, entry);
      setCardioDate(today);
    } else {
      onAddCardio(entry);
    }
    resetCardioForm();
    setWorkoutSavedMsg(`${editingCardio ? '已修改' : '已新增'}「${cardioType}」${entry.durationMin} 分鐘紀錄！`);
    setTimeout(() => setWorkoutSavedMsg(null), 3000);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Sub-mode Toggle */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-borderSubtle bg-surface p-1.5">
        <button
          onClick={() => setSubMode('strength')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-base font-bold transition ${
            subMode === 'strength'
              ? 'bg-strength text-canvas shadow'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Dumbbell className="h-4 w-4" />
          重訓
        </button>
        <button
          onClick={() => setSubMode('cardio')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-base font-bold transition ${
            subMode === 'cardio'
              ? 'bg-cardio text-canvas shadow'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Flame className="h-4 w-4" />
          有氧
        </button>
      </div>

      {workoutSavedMsg && (
        <div className="rounded-xl border border-fat/30 bg-fat/15 px-4 py-2.5 text-sm font-semibold text-fat">
          {workoutSavedMsg}
        </div>
      )}

      {subMode === 'strength' ? (
        <div className="space-y-4">
          <button
            onClick={onOpenWorkout}
            className="min-h-[60px] w-full rounded-2xl bg-move text-lg font-bold text-onFill active:opacity-80"
          >
            開始重訓
          </button>
          <StrengthHistory sets={strengthSets} onChange={onChangeStrength} />
        </div>
      ) : (
        /* Cardio Logging Mode */
        <div className="space-y-4">
          <div className="flex w-full items-center justify-between rounded-2xl border border-cardio/30 bg-cardio/10 p-4 text-left">
            <div>
              <p className="text-base font-bold text-white">有氧紀錄同步說明</p>
              <p className="mt-0.5 text-sm text-slate-300">
                可在此快速新增，或用 Gemini 整理 Apple Watch 數據寫入 Google Sheets「Cardio_Log」後同步。
              </p>
            </div>
          </div>

          <form
            ref={cardioFormRef}
            onSubmit={handleSaveCardio}
            className="scroll-mt-24 rounded-2xl border border-borderSubtle bg-surface p-4 space-y-4">
            <h3 className="text-base font-bold text-white">{editingCardio ? '修改有氧紀錄' : '手動新增有氧紀錄'}</h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {CARDIO_TYPES.map((type) => (
                <button
                  type="button"
                  key={type}
                  onClick={() => setCardioType(type)}
                  className={`rounded-xl py-2.5 text-sm font-bold transition ${
                    cardioType === type
                      ? 'bg-cardio text-canvas'
                      : 'bg-elevated text-slate-300 hover:bg-borderSubtle'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm text-slate-400">日期</label>
                <input
                  type="date"
                  value={cardioDate}
                  onChange={(e) => setCardioDate(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-slate-400">時間</label>
                <input
                  type="time"
                  value={cardioTime}
                  onChange={(e) => setCardioTime(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-slate-400">運動時間 (分鐘)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={cardioDuration}
                  onChange={(e) => setCardioDuration(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base font-bold text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-slate-400">動態消耗 (kcal)</label>
                <input
                  type="number"
                  value={cardioActiveKcal}
                  onChange={(e) => setCardioActiveKcal(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base font-bold text-cardio"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-slate-400">平均心率 (bpm, 選填)</label>
                <input
                  type="number"
                  value={cardioAvgHr}
                  onChange={(e) => setCardioAvgHr(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-slate-400">距離 (km, 選填)</label>
                <input
                  type="number"
                  step="0.1"
                  value={cardioDistance}
                  onChange={(e) => setCardioDistance(e.target.value)}
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm text-slate-400">備註（例如：雙打幾場、坡度阻力）</label>
              <input
                type="text"
                value={cardioNotes}
                onChange={(e) => setCardioNotes(e.target.value)}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-cardio py-3 text-base font-bold text-canvas hover:opacity-90 active:scale-[0.99]"
            >
              {editingCardio ? '儲存修改' : '儲存有氧紀錄'}
            </button>
            {editingCardio && (
              <button
                type="button"
                onClick={() => {
                  resetCardioForm();
                  setCardioDate(today);
                }}
                className="w-full py-1 text-sm font-semibold text-slate-400"
              >
                取消
              </button>
            )}
          </form>

          <CardioHistory
            entries={cardioEntries}
            onEdit={startEditCardio}
            onDelete={(c) => {
              if (editingCardio?.id === c.id) resetCardioForm();
              onChangeCardio(c, null);
            }}
          />
        </div>
      )}
    </div>
  );
};
