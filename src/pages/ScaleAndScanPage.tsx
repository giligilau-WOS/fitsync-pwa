import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { BodyMetricEntry, latestMeasured, normalizeTime } from '../types/fitness';
import { bodyKey } from '../services/pendingMerge';
import { buildBodyEntry } from '../utils/bodyEntry';
import { estimateHeightM } from '../utils/advancedMetrics';
import { useDateFollowingToday } from '../utils/localDate';
import { parseOkokCsvText } from '../services/localStore';

interface ScaleAndScanPageProps {
  bodyMetrics: BodyMetricEntry[];
  heightCm?: number;
  onAddBodyMetric: (entry: BodyMetricEntry) => void;
  onChangeBodyMetric: (before: BodyMetricEntry, after: BodyMetricEntry | null) => void;
  onImportBodyMetrics: (entries: BodyMetricEntry[]) => void;
  onOpenSettings: () => void;
}

type MetricKey = Exclude<keyof BodyMetricEntry, 'id' | 'date' | 'time'>;

const METRIC_OPTIONS: { key: MetricKey; label: string; unit: string; color: string }[] = [
  { key: 'weightKg', label: '體重', unit: 'kg', color: 'rgb(var(--fat))' },
  { key: 'bodyFatPct', label: '脂肪率', unit: '%', color: 'rgb(var(--cardio))' },
  { key: 'fatMassKg', label: '脂肪重量', unit: 'kg', color: 'rgb(var(--cardio))' },
  { key: 'skeletalMuscleKg', label: '骨骼肌重量', unit: 'kg', color: 'rgb(var(--strength))' },
  { key: 'muscleMassKg', label: '肌肉重量', unit: 'kg', color: 'rgb(var(--strength))' },
  { key: 'visceralFat', label: '內臟脂肪率', unit: '', color: 'rgb(var(--alert))' },
  { key: 'waterPct', label: '水分比例', unit: '%', color: 'rgb(var(--cyan))' },
  { key: 'bmrKcal', label: '基礎代謝率', unit: 'kcal', color: 'rgb(var(--amber))' },
  { key: 'leanBodyMassKg', label: '去脂體重', unit: 'kg', color: '#A78BFA' },
  { key: 'proteinPct', label: '蛋白質', unit: '%', color: 'rgb(var(--fat))' },
  { key: 'bmi', label: 'BMI', unit: '', color: 'rgb(var(--mute))' },
  { key: 'bodyAge', label: '身體年齡', unit: '歲', color: 'rgb(var(--alert))' },
];

const shown = (value: number, unit: string) => (value > 0 ? `${value}${unit}` : '--');

export const ScaleAndScanPage: React.FC<ScaleAndScanPageProps> = ({
  bodyMetrics,
  heightCm,
  onAddBodyMetric,
  onChangeBodyMetric,
  onImportBodyMetrics,
  onOpenSettings,
}) => {
  const csvInputRef = useRef<HTMLInputElement>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('weightKg');
  const activeMetricInfo = METRIC_OPTIONS.find((m) => m.key === selectedMetric) || METRIC_OPTIONS[0];

  const sortedBody = useMemo(
    () => [...bodyMetrics].sort((a, b) => a.date.localeCompare(b.date)),
    [bodyMetrics],
  );
  const latest = sortedBody[sortedBody.length - 1];

  // Quick manual entry state
  // Fields start empty so an old reading is never saved as a new measurement.
  const { date, setDate, today } = useDateFollowingToday();
  const [time, setTime] = useState('06:30');
  const [editing, setEditing] = useState<BodyMetricEntry | null>(null);
  const [historyLimit, setHistoryLimit] = useState(5);
  const [weightKg, setWeightKg] = useState('');
  const [bodyFatPct, setBodyFatPct] = useState('');
  const [skeletalMuscleKg, setSkeletalMuscleKg] = useState('');
  const [waterPct, setWaterPct] = useState('');
  const [bmrKcal, setBmrKcal] = useState('');

  const lastValueHint = (key: MetricKey) => {
    const last = latestMeasured(sortedBody, key);
    return last ? `上次 ${last[key]}` : key === 'weightKg' ? '' : '選填';
  };
  const metricSeries = sortedBody.filter((b) => b[selectedMetric] > 0);

  const handleCsvUpload = async (file: File) => {
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = parseOkokCsvText(text);
      if (parsed.length === 0) {
        setErrorMsg('CSV 內找不到符合 OKOK 19 欄位格式的資料列。');
        return;
      }
      onImportBodyMetrics(parsed);
      setSuccessMsg(`成功匯入 ${parsed.length} 筆 OKOK 體組成紀錄！`);
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch {
      setErrorMsg('讀取 CSV 檔案失敗。');
    }
  };

  const startEdit = (b: BodyMetricEntry) => {
    const text = (n: number) => (n > 0 ? String(n) : '');
    setEditing(b);
    setErrorMsg(null);
    setDate(b.date);
    setTime(normalizeTime(b.time) || '00:00');
    setWeightKg(text(b.weightKg));
    setBodyFatPct(text(b.bodyFatPct));
    setSkeletalMuscleKg(text(b.skeletalMuscleKg));
    setWaterPct(text(b.waterPct));
    setBmrKcal(text(b.bmrKcal));
    window.scrollTo({ top: 0 });
  };

  const cancelEdit = () => {
    setEditing(null);
    setDate(today);
    for (const clear of [setWeightKg, setBodyFatPct, setSkeletalMuscleKg, setWaterPct, setBmrKcal])
      clear('');
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const w = Number(weightKg);
    if (!w || w <= 0) {
      setErrorMsg('請填入有效的體重數值。');
      return;
    }
    const key = bodyKey({ date, time });
    const sameTime = sortedBody.find((b) => bodyKey(b) === key && b !== editing);
    if (editing && sameTime) {
      setErrorMsg('這個日期和時間已有另一筆紀錄，請改用其他時間。');
      return;
    }
    if (
      sameTime &&
      !window.confirm(`${date} ${time} 已有 ${sameTime.weightKg} kg，要改成 ${w} kg 嗎？`)
    ) {
      return;
    }
    const base = editing ?? sameTime;
    // Editing shows every value, so an emptied field is cleared; otherwise blank means unchanged.
    const read = (text: string, old = 0) => Number(text) || (editing ? 0 : old);
    const { heightM } = estimateHeightM(bodyMetrics, heightCm);
    const entry = buildBodyEntry(
      {
        date,
        time,
        weightKg: w,
        bodyFatPct: read(bodyFatPct, base?.bodyFatPct),
        skeletalMuscleKg: read(skeletalMuscleKg, base?.skeletalMuscleKg),
        waterPct: read(waterPct, base?.waterPct),
        bmrKcal: read(bmrKcal, base?.bmrKcal),
      },
      heightM,
      base,
    );
    if (base) onChangeBodyMetric(base, entry);
    else onAddBodyMetric(entry);
    setEditing(null);
    if (editing) setDate(today);
    setWeightKg('');
    setBodyFatPct('');
    setSkeletalMuscleKg('');
    setWaterPct('');
    setBmrKcal('');
    setSuccessMsg(`已儲存體重紀錄：${entry.date} ${entry.weightKg} kg！`);
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Manual Entry + OKOK CSV Import + Google Sheet Sync */}
      <div className="rounded-2xl border border-fat/30 bg-gradient-to-br from-surface to-elevated p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">體重數據管理與匯入</h2>
            <p className="mt-0.5 text-sm text-slate-400">
              可自行透過 Gemini 整理進 Google Sheets 後一鍵同步，或直接在此手動輸入 / 匯入 OKOK CSV。
            </p>
          </div>
          <div className="flex gap-2">
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,.tsv,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleCsvUpload(f);
              }}
            />
            <button
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-borderSubtle bg-canvas/70 px-3 py-2 text-sm font-bold text-slate-200 hover:border-fat/50 hover:text-fat"
            >
              <FileSpreadsheet className="h-4 w-4 text-fat" />
              匯入 CSV
            </button>
            <button
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 rounded-xl bg-fat/20 px-3 py-2 text-sm font-bold text-fat hover:bg-fat/30"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              試算表同步
            </button>
          </div>
        </div>

        <form onSubmit={handleManualSubmit} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-sm text-slate-400">日期</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-400">時間</label>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-400">體重 (kg)</label>
            <input
              type="number"
              step="0.05"
              value={weightKg}
              placeholder={lastValueHint('weightKg')}
              onChange={(e) => setWeightKg(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-base font-bold text-fat"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-400">體脂率 (%)</label>
            <input
              type="number"
              step="0.1"
              value={bodyFatPct}
              placeholder={lastValueHint('bodyFatPct')}
              onChange={(e) => setBodyFatPct(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-base font-bold text-cardio"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-400">骨骼肌重量 (kg)</label>
            <input
              type="number"
              step="0.1"
              value={skeletalMuscleKg}
              placeholder={lastValueHint('skeletalMuscleKg')}
              onChange={(e) => setSkeletalMuscleKg(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-base font-bold text-strength"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-400">水分比例 (%)</label>
            <input
              type="number"
              step="0.1"
              value={waterPct}
              placeholder={lastValueHint('waterPct')}
              onChange={(e) => setWaterPct(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-base text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-400">基礎代謝 (kcal)</label>
            <input
              type="number"
              step="0.1"
              value={bmrKcal}
              placeholder={lastValueHint('bmrKcal')}
              onChange={(e) => setBmrKcal(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-base text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-fat py-2.5 text-sm font-bold text-canvas hover:opacity-90 active:scale-[0.98]"
            >
              {!editing && <Plus className="h-4 w-4" />}
              {editing ? '儲存修改' : '新增紀錄'}
            </button>
          </div>
        </form>

        {editing && (
          <button onClick={cancelEdit} className="w-full py-1 text-sm font-semibold text-slate-400">
            取消修改 {editing.date} {editing.time}
          </button>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-alert/30 bg-alert/10 px-3 py-2 text-sm text-alert">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-fat/30 bg-fat/15 px-3 py-2 text-sm font-semibold text-fat">
            <CheckCircle2 className="h-4 w-4" />
            {successMsg}
          </div>
        )}
      </div>

      {/* 19-metric Trend Explorer */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white">19 項體組成指標趨勢</h3>
          <span className="text-sm font-bold" style={{ color: activeMetricInfo.color }}>
            最新：{latestMeasured(sortedBody, selectedMetric)?.[selectedMetric] ?? '--'} {activeMetricInfo.unit}
          </span>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
          {METRIC_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              onClick={() => setSelectedMetric(opt.key)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-sm font-semibold transition ${
                selectedMetric === opt.key
                  ? 'bg-elevated text-white border border-strength/50'
                  : 'bg-canvas text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="h-56 w-full">
          {sortedBody.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-borderSubtle bg-canvas/40 text-center">
              <p className="text-base font-semibold text-slate-300">尚無體組成數據</p>
              <p className="mt-1 text-sm text-slate-500">請從上方手動新增、匯入 OKOK CSV，或同步 Google Sheet</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={metricSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => String(d).slice(5)}
                  stroke="rgb(var(--mute))"
                  fontSize={13}
                />
                <YAxis domain={['auto', 'auto']} stroke="rgb(var(--mute))" fontSize={13} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgb(var(--surface))',
                    borderColor: 'rgb(var(--line))',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey={selectedMetric}
                  name={`${activeMetricInfo.label} (${activeMetricInfo.unit})`}
                  stroke={activeMetricInfo.color}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* History with edit / delete */}
      {sortedBody.length > 0 && (
        <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
          <h3 className="text-base font-bold text-white">體重紀錄</h3>
          <ul className="divide-y divide-borderSubtle">
            {[...sortedBody]
              .reverse()
              .slice(0, historyLimit)
              .map((b, idx) => (
                <li key={`${b.id}_${idx}`} className="flex items-center py-1.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-slate-100">
                      {b.weightKg} kg
                      {b.bodyFatPct > 0 && (
                        <span className="ml-2 text-sm font-normal text-slate-400">
                          體脂 {b.bodyFatPct}%
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-slate-400">
                      {b.date} {b.time}
                    </p>
                  </div>
                  <button
                    onClick={() => startEdit(b)}
                    aria-label={`修改 ${b.date} 體重`}
                    className="flex h-11 w-11 items-center justify-center text-slate-500 hover:text-slate-200"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      if (!window.confirm(`刪除 ${b.date} ${b.time} 的 ${b.weightKg} kg？`)) return;
                      if (editing) cancelEdit();
                      onChangeBodyMetric(b, null);
                    }}
                    aria-label={`刪除 ${b.date} 體重`}
                    className="flex h-11 w-11 items-center justify-center text-slate-500 hover:text-alert"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
          </ul>
          {sortedBody.length > historyLimit && (
            <button
              onClick={() => setHistoryLimit(historyLimit + 20)}
              className="w-full py-2.5 text-sm font-semibold text-strength"
            >
              顯示更早的紀錄（{sortedBody.length - historyLimit}）
            </button>
          )}
        </section>
      )}

      {/* Latest 19-metric breakdown grid */}
      {latest && (
        <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white">OKOK38604394 完整 19 項最新數值</h3>
            <span className="text-[13px] text-slate-400">
              {latest.date} {latest.time}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {[
              ['體重', `${latest.weightKg} kg`],
              ['BMI', shown(latest.bmi, '')],
              ['脂肪率', shown(latest.bodyFatPct, '%')],
              ['脂肪重量', shown(latest.fatMassKg, ' kg')],
              ['骨骼肌率', shown(latest.skeletalMusclePct, '%')],
              ['骨骼肌重量', shown(latest.skeletalMuscleKg, ' kg')],
              ['肌肉比例', shown(latest.muscleRatioPct, '%')],
              ['肌肉重量', shown(latest.muscleMassKg, ' kg')],
              ['內臟脂肪率', shown(latest.visceralFat, '')],
              ['水分比例', shown(latest.waterPct, '%')],
              ['水含量', shown(latest.waterKg, ' kg')],
              ['基礎代謝率', shown(latest.bmrKcal, ' kcal')],
              ['肥胖度', latest.obesityPct ? `${latest.obesityPct}%` : '--'],
              ['骨量', shown(latest.boneMassKg, ' kg')],
              ['蛋白質', shown(latest.proteinPct, '%')],
              ['去脂體重', shown(latest.leanBodyMassKg, ' kg')],
              ['身體年齡', shown(latest.bodyAge, ' 歲')],
            ].map(([label, val]) => (
              <div key={label} className="rounded-xl bg-elevated/70 px-3 py-2">
                <p className="text-[13px] text-slate-400">{label}</p>
                <p className="mt-0.5 text-base font-bold text-slate-100">{val}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
