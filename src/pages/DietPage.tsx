import React, { useMemo, useState } from 'react';
import { CheckCircle2, Droplets, Plus, RefreshCw, Trash2, Utensils } from 'lucide-react';
import {
  DietConfidence,
  DietEntry,
  MEAL_TYPES,
  MealType,
  WaterEntry,
  WaterTap,
  normalizeTime,
} from '../types/fitness';
import { listWaterTaps } from '../services/pendingMerge';
import { localTimeString, useDateFollowingToday } from '../utils/localDate';

interface DietPageProps {
  dietEntries: DietEntry[];
  waterEntries: WaterEntry[];
  dailyCalorieGoal: number;
  dailyProteinGoalG: number;
  latestWeightKg: number;
  onAddDiet: (entry: DietEntry) => void;
  onAddWater: (date: string, time: string, ml: number) => void;
  onRemoveWater: (tap: WaterTap) => void;
  onRefresh: () => void;
  isSyncing?: boolean;
}

const CONFIDENCE_STYLE: Record<DietConfidence, string> = {
  高: 'bg-fat/15 text-fat',
  中: 'bg-amber-500/15 text-amber-300',
  低: 'bg-alert/15 text-alert',
};

export const DietPage: React.FC<DietPageProps> = ({
  dietEntries,
  waterEntries,
  dailyCalorieGoal,
  dailyProteinGoalG,
  latestWeightKg,
  onAddDiet,
  onAddWater,
  onRemoveWater,
  onRefresh,
  isSyncing = false,
}) => {
  const { date: selectedDate, setDate: setSelectedDate, today } = useDateFollowingToday();
  const availableDates = useMemo(() => {
    const set = new Set(dietEntries.map((d) => d.date));
    set.add(today);
    set.add(selectedDate);
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [dietEntries, today, selectedDate]);

  const [waterTime, setWaterTime] = useState(''); // '' = now
  const [showForm, setShowForm] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Manual entry form state
  const [mealType, setMealType] = useState<MealType>('午餐');
  const [time, setTime] = useState('12:30');
  const [foodName, setFoodName] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [sodium, setSodium] = useState('');
  const [fiber, setFiber] = useState('');
  const [sugar, setSugar] = useState('');
  const [notes, setNotes] = useState('');

  const dayEntries = useMemo(
    () =>
      dietEntries
        .filter((d) => d.date === selectedDate)
        // Earliest first; records saved by older versions may hold unpadded times like 9:19.
        .sort((a, b) => normalizeTime(a.time).localeCompare(normalizeTime(b.time))),
    [dietEntries, selectedDate],
  );

  const totals = useMemo(() => {
    return dayEntries.reduce(
      (acc, d) => ({
        kcal: acc.kcal + d.caloriesKcal,
        protein: acc.protein + d.proteinG,
        carbs: acc.carbs + d.carbsG,
        fat: acc.fat + d.fatG,
        fiber: acc.fiber + (d.fiberG || 0),
        sugar: acc.sugar + (d.sugarG || 0),
        sodium: acc.sodium + (d.sodiumMg || 0),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 },
    );
  }, [dayEntries]);

  const kcalPct = dailyCalorieGoal > 0 ? Math.min(100, Math.round((totals.kcal / dailyCalorieGoal) * 100)) : 0;
  const proteinPct = dailyProteinGoalG > 0 ? Math.min(100, Math.round((totals.protein / dailyProteinGoalG) * 100)) : 0;
  const proteinPerKg = latestWeightKg > 0 ? (totals.protein / latestWeightKg).toFixed(2) : null;
  const remainKcal = Math.round(dailyCalorieGoal - totals.kcal);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!foodName.trim() || !calories) return;
    const entry: DietEntry = {
      id: `d_${selectedDate.replace(/-/g, '')}_${time.replace(':', '')}_${Date.now().toString().slice(-3)}`,
      date: selectedDate,
      time,
      mealType,
      foodName: foodName.trim(),
      caloriesKcal: Number(calories) || 0,
      proteinG: Number(protein) || 0,
      carbsG: Number(carbs) || 0,
      fatG: Number(fat) || 0,
      fiberG: fiber ? Number(fiber) : undefined,
      sugarG: sugar ? Number(sugar) : undefined,
      sodiumMg: sodium ? Number(sodium) : undefined,
      confidence: '高',
      source: 'manual',
      notes: notes.trim() || undefined,
    };
    onAddDiet(entry);
    setFoodName('');
    setCalories('');
    setProtein('');
    setCarbs('');
    setFat('');
    setSodium('');
    setFiber('');
    setSugar('');
    setNotes('');
    setShowForm(false);
    setSuccessMsg(`已新增「${entry.foodName}」(${entry.caloriesKcal} kcal)！`);
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Header / Date Picker & Sync */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderSubtle bg-surface px-4 py-3">
        <div className="flex items-center gap-2">
          <Utensils className="h-4 w-4 text-cardio" />
          <select
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-lg bg-elevated px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none"
          >
            {availableDates.map((d) => (
              <option key={d} value={d}>
                {d} {d === today ? '（今天）' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-2">
          <button
            onClick={onRefresh}
            disabled={isSyncing}
            className="inline-flex items-center gap-1 rounded-xl border border-fat/40 bg-fat/15 px-3 py-1.5 text-xs font-bold text-fat hover:bg-fat/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            更新
          </button>
          <button
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl bg-cardio px-3 py-1.5 text-xs font-bold text-canvas hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            手動新增
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-fat/30 bg-fat/15 px-3.5 py-2.5 text-xs font-semibold text-fat">
          <CheckCircle2 className="h-4 w-4" />
          {successMsg}
        </div>
      )}

      {/* Daily Summary Card */}
      <div className="rounded-2xl border border-borderSubtle bg-gradient-to-br from-surface to-elevated p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-slate-400">當日攝取熱量</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-white">{Math.round(totals.kcal).toLocaleString()}</span>
              <span className="text-xs text-slate-400">/ {dailyCalorieGoal.toLocaleString()} kcal</span>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-400">剩餘額度</p>
            <p className={`mt-1 text-lg font-extrabold ${remainKcal >= 0 ? 'text-fat' : 'text-alert'}`}>
              {remainKcal >= 0 ? `${remainKcal} kcal` : `超標 ${Math.abs(remainKcal)} kcal`}
            </p>
          </div>
        </div>

        {/* Calorie Progress Bar */}
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-canvas">
          <div
            className={`h-full rounded-full transition-all ${totals.kcal <= dailyCalorieGoal ? 'bg-fat' : 'bg-alert'}`}
            style={{ width: `${kcalPct}%` }}
          />
        </div>

        {/* Macros */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-canvas/60 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>蛋白質</span>
              <span className="text-strength font-bold">{proteinPct}%</span>
            </div>
            <p className="mt-1 text-base font-bold text-strength">
              {totals.protein.toFixed(0)} <span className="text-[11px] font-normal text-slate-400">/ {dailyProteinGoalG}g</span>
            </p>
            <p className="text-[10px] text-slate-500">
              {proteinPerKg ? `${proteinPerKg} g/kg 體重` : '建議 1.4–2.0 g/kg'}
            </p>
          </div>

          <div className="rounded-xl bg-canvas/60 p-3">
            <p className="text-[11px] text-slate-400">碳水化合物</p>
            <p className="mt-1 text-base font-bold text-amber-300">
              {totals.carbs.toFixed(0)} <span className="text-[11px] font-normal text-slate-400">g</span>
            </p>
            <p className="text-[10px] text-slate-500">纖維 {totals.fiber.toFixed(1)} g</p>
          </div>

          <div className="rounded-xl bg-canvas/60 p-3">
            <p className="text-[11px] text-slate-400">脂肪</p>
            <p className="mt-1 text-base font-bold text-cardio">
              {totals.fat.toFixed(0)} <span className="text-[11px] font-normal text-slate-400">g</span>
            </p>
            <p className="text-[10px] text-slate-500">糖 {totals.sugar.toFixed(1)} g</p>
          </div>
        </div>

        {/* Sodium Water Retention Watch */}
        <div
          className={`flex items-center justify-between rounded-xl px-3.5 py-2 text-xs ${
            totals.sodium >= 2300
              ? 'border border-amber-500/30 bg-amber-500/15 text-amber-300'
              : 'bg-canvas/60 text-slate-300'
          }`}
        >
          <span>當日累積鈉含量</span>
          <span className="font-bold">
            {Math.round(totals.sodium).toLocaleString()} mg
            {totals.sodium >= 2300 && '（偏高，留意隔日水腫）'}
          </span>
        </div>
      </div>

      {/* Quick Water Intake Card */}
      {(() => {
        const waterDay = waterEntries.find((w) => w.date === selectedDate);
        const currentWater = waterDay?.totalMl || 0;
        const { taps, otherMl } = listWaterTaps(waterDay);
        const addWater = (ml: number) => {
          const now = selectedDate === today ? localTimeString() : '';
          onAddWater(selectedDate, waterTime || now, ml);
          setWaterTime('');
        };
        const removeWater = (tap: WaterTap) => {
          const label = `${tap.time} ${tap.deltaMl} ml`.trim();
          if (window.confirm(`刪除這筆飲水「${label}」？`)) onRemoveWater(tap);
        };
        const waterGoalMl = latestWeightKg > 0 ? Math.round((latestWeightKg * 30) / 100) * 100 : 2500;
        const waterPct = Math.min(100, Math.round((currentWater / waterGoalMl) * 100));

        return (
          <div className="rounded-2xl border border-cyan-500/30 bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-cyan-500/15 p-2 text-cyan-400">
                  <Droplets className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{selectedDate === today ? '今日飲水量' : `${selectedDate} 飲水量`}</h3>
                  <p className="text-[10px] text-slate-400">
                    建議 {waterGoalMl.toLocaleString()} ml（運動日可再 +500–800 ml）
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-lg font-extrabold text-cyan-400">
                  {currentWater.toLocaleString()} <span className="text-[11px] font-normal text-slate-400">ml</span>
                </p>
                <p className="text-[10px] text-slate-500">{waterPct}% 達標</p>
              </div>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
              <div
                className="h-full rounded-full bg-cyan-400 transition-all"
                style={{ width: `${waterPct}%` }}
              />
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {[
                { label: '-250', delta: -250, style: 'bg-elevated text-slate-400 hover:text-white' },
                { label: '+250', delta: 250, style: 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/25' },
                { label: '+500', delta: 500, style: 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30' },
                { label: '+1000', delta: 1000, style: 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/50 hover:bg-cyan-500/40' },
                { label: '+1200', delta: 1200, style: 'bg-cyan-400 text-canvas font-extrabold hover:opacity-90' },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => addWater(btn.delta)}
                  className={`rounded-xl py-2.5 text-xs font-bold transition active:scale-95 ${btn.style}`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <label className="flex items-center justify-between gap-3 text-xs text-slate-400">
              <span>
                喝水時間
                <span className="ml-1 text-slate-500">
                  {selectedDate === today ? '（不填就是現在）' : '（選填）'}
                </span>
              </span>
              <input
                type="time"
                value={waterTime}
                onChange={(e) => setWaterTime(e.target.value)}
                className="h-10 w-32 rounded-xl bg-elevated px-3 text-base text-white"
              />
            </label>

            {(taps.length > 0 || otherMl !== 0) && (
              <ul className="divide-y divide-borderSubtle border-t border-borderSubtle">
                {taps.map((tap) => (
                  <li key={tap.id} className="flex items-center gap-3 text-sm">
                    <span className="w-14 tabular-nums text-slate-400">{tap.time || '--:--'}</span>
                    <span className="flex-1 font-semibold text-slate-100">
                      {tap.deltaMl.toLocaleString()} ml
                    </span>
                    <button
                      type="button"
                      onClick={() => removeWater(tap)}
                      aria-label={`刪除 ${tap.time} ${tap.deltaMl} ml`}
                      className="-mr-2 flex h-11 w-11 items-center justify-center text-slate-500 hover:text-alert"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
                {otherMl !== 0 && (
                  <li className="flex h-11 items-center gap-3 text-sm">
                    <span className="w-14 text-slate-500">--:--</span>
                    <span className="text-slate-400">
                      {otherMl.toLocaleString()} ml（{otherMl > 0 ? '沒有記錄時間' : '其他調整'}）
                    </span>
                  </li>
                )}
              </ul>
            )}
          </div>
        );
      })()}

      {/* Compact Manual Entry Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="rounded-2xl border border-cardio/30 bg-surface p-4 space-y-3">
          <h3 className="text-sm font-bold text-white">手動新增一餐</h3>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            {MEAL_TYPES.map((m) => (
              <button
                type="button"
                key={m}
                onClick={() => setMealType(m)}
                className={`rounded-lg py-1.5 text-xs font-bold ${
                  mealType === m ? 'bg-cardio text-canvas' : 'bg-elevated text-slate-300'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-2">
              <label className="mb-1 block text-[11px] text-slate-400">餐點名稱</label>
              <input
                type="text"
                placeholder="例如：無糖乳清 1 匙"
                value={foodName}
                onChange={(e) => setFoodName(e.target.value)}
                required
                className="w-full rounded-xl bg-elevated px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">時間</label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-xl bg-elevated px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">熱量 (kcal)*</label>
              <input
                type="number"
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                required
                className="w-full rounded-xl bg-elevated px-3 py-2 text-xs font-bold text-fat"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">蛋白質 (g)</label>
              <input
                type="number"
                step="0.1"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                className="w-full rounded-xl bg-elevated px-3 py-2 text-xs font-bold text-strength"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">碳水 (g)</label>
              <input
                type="number"
                step="0.1"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                className="w-full rounded-xl bg-elevated px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">脂肪 (g)</label>
              <input
                type="number"
                step="0.1"
                value={fat}
                onChange={(e) => setFat(e.target.value)}
                className="w-full rounded-xl bg-elevated px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">鈉 (mg, 選填)</label>
              <input
                type="number"
                value={sodium}
                onChange={(e) => setSodium(e.target.value)}
                className="w-full rounded-xl bg-elevated px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">纖維 / 糖 (g, 選填)</label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  placeholder="纖維"
                  value={fiber}
                  onChange={(e) => setFiber(e.target.value)}
                  className="w-full rounded-xl bg-elevated px-2 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  step="0.1"
                  placeholder="糖"
                  value={sugar}
                  onChange={(e) => setSugar(e.target.value)}
                  className="w-full rounded-xl bg-elevated px-2 py-2 text-xs text-white"
                />
              </div>
            </div>
          </div>
          <input
            type="text"
            placeholder="備註（選填，例如：半飯去皮）"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl bg-elevated px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-cardio py-2.5 text-xs font-bold text-canvas hover:opacity-90"
          >
            儲存此餐紀錄
          </button>
        </form>
      )}

      {/* Meal List */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">{selectedDate} 餐點明細（{dayEntries.length}）</h3>
          <span className="text-[11px] text-slate-400">拍照給 Gemini 寫入 `Diet_Log` 後按更新</span>
        </div>

        {dayEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-borderSubtle bg-canvas/40 py-8 text-center">
            <p className="text-sm font-semibold text-slate-300">這一天尚無飲食紀錄</p>
            <p className="mt-1 text-xs text-slate-500">
              可拍照交給 Gemini 填入 Google Sheet「Diet_Log」，或按上方「手動新增」補登
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {dayEntries.map((item) => (
              <div key={item.id} className="rounded-xl bg-elevated/70 p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-cardio/20 px-2 py-0.5 text-[10px] font-bold text-cardio">
                        {item.mealType}
                      </span>
                      <span className="text-sm font-bold text-white">{item.foodName}</span>
                      {item.confidence && (
                        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${CONFIDENCE_STYLE[item.confidence]}`}>
                          可信度：{item.confidence}
                        </span>
                      )}
                    </div>
                    {item.portionNote && (
                      <p className="mt-1 text-[11px] text-slate-400">{item.portionNote}</p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-extrabold text-white">{Math.round(item.caloriesKcal)} kcal</p>
                    <p className="text-[10px] text-slate-500">{item.time}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                  <span className="text-strength font-semibold">蛋白 {item.proteinG}g</span>
                  <span className="text-amber-300">碳水 {item.carbsG}g</span>
                  <span className="text-cardio">脂肪 {item.fatG}g</span>
                  {item.sodiumMg !== undefined && <span className="text-slate-400">鈉 {item.sodiumMg}mg</span>}
                  {item.fiberG !== undefined && <span className="text-slate-400">纖維 {item.fiberG}g</span>}
                  {item.sugarG !== undefined && <span className="text-slate-400">糖 {item.sugarG}g</span>}
                </div>
                {item.notes && <p className="text-[10px] text-slate-500">備註：{item.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
