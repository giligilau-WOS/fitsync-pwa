import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  RefreshCw,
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
import { BodyMetricEntry, latestMeasured } from '../types/fitness';
import { estimateHeightM } from '../utils/advancedMetrics';
import { useDateFollowingToday } from '../utils/localDate';
import { parseOkokCsvText } from '../services/localStore';

interface ScaleAndScanPageProps {
  bodyMetrics: BodyMetricEntry[];
  heightCm?: number;
  onAddBodyMetric: (entry: BodyMetricEntry) => void;
  onImportBodyMetrics: (entries: BodyMetricEntry[]) => void;
  onOpenSettings: () => void;
}

type MetricKey = Exclude<keyof BodyMetricEntry, 'id' | 'date' | 'time'>;

const METRIC_OPTIONS: { key: MetricKey; label: string; unit: string; color: string }[] = [
  { key: 'weightKg', label: '體重', unit: 'kg', color: '#10B981' },
  { key: 'bodyFatPct', label: '脂肪率', unit: '%', color: '#F97316' },
  { key: 'fatMassKg', label: '脂肪重量', unit: 'kg', color: '#F97316' },
  { key: 'skeletalMuscleKg', label: '骨骼肌重量', unit: 'kg', color: '#38BDF8' },
  { key: 'muscleMassKg', label: '肌肉重量', unit: 'kg', color: '#38BDF8' },
  { key: 'visceralFat', label: '內臟脂肪率', unit: '', color: '#F43F5E' },
  { key: 'waterPct', label: '水分比例', unit: '%', color: '#06B6D4' },
  { key: 'bmrKcal', label: '基礎代謝率', unit: 'kcal', color: '#EAB308' },
  { key: 'leanBodyMassKg', label: '去脂體重', unit: 'kg', color: '#A78BFA' },
  { key: 'proteinPct', label: '蛋白質', unit: '%', color: '#34D399' },
  { key: 'bmi', label: 'BMI', unit: '', color: '#94A3B8' },
  { key: 'bodyAge', label: '身體年齡', unit: '歲', color: '#FB7185' },
];

const shown = (value: number, unit: string) => (value > 0 ? `${value}${unit}` : '--');

export const ScaleAndScanPage: React.FC<ScaleAndScanPageProps> = ({
  bodyMetrics,
  heightCm,
  onAddBodyMetric,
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
  const { date, setDate } = useDateFollowingToday();
  const [time, setTime] = useState('06:30');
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

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const w = Number(weightKg);
    if (!w || w <= 0) {
      setErrorMsg('請填入有效的體重數值。');
      return;
    }
    const bf = Number(bodyFatPct) || 0;
    const muscle = Number(skeletalMuscleKg) || 0;
    const water = Number(waterPct) || 0;
    const round1 = (n: number) => Number(n.toFixed(1));
    const fatMassKg = round1((w * bf) / 100);
    const { heightM } = estimateHeightM(bodyMetrics, heightCm);
    // 0 = not measured. Only fill in what follows from the numbers typed here.
    const entry: BodyMetricEntry = {
      id: `body_${date}_${time.replace(':', '')}`,
      date,
      time,
      weightKg: w,
      bmi: heightM > 0 ? round1(w / (heightM * heightM)) : 0,
      bodyFatPct: bf,
      fatMassKg,
      skeletalMusclePct: round1((muscle / w) * 100),
      skeletalMuscleKg: muscle,
      muscleRatioPct: 0,
      muscleMassKg: 0,
      visceralFat: 0,
      waterPct: water,
      waterKg: round1((w * water) / 100),
      bmrKcal: Number(bmrKcal) || 0,
      obesityPct: 0,
      boneMassKg: 0,
      proteinPct: 0,
      leanBodyMassKg: bf > 0 ? round1(w - fatMassKg) : 0,
      bodyAge: 0,
    };
    onAddBodyMetric(entry);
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
            <p className="mt-0.5 text-xs text-slate-400">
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-borderSubtle bg-canvas/70 px-3 py-2 text-xs font-bold text-slate-200 hover:border-fat/50 hover:text-fat"
            >
              <FileSpreadsheet className="h-4 w-4 text-fat" />
              匯入 CSV
            </button>
            <button
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 rounded-xl bg-fat/20 px-3 py-2 text-xs font-bold text-fat hover:bg-fat/30"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              試算表同步
            </button>
          </div>
        </div>

        <form onSubmit={handleManualSubmit} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs text-slate-400">日期</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">時間</label>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">體重 (kg)</label>
            <input
              type="number"
              step="0.05"
              value={weightKg}
              placeholder={lastValueHint('weightKg')}
              onChange={(e) => setWeightKg(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-sm font-bold text-fat"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">體脂率 (%)</label>
            <input
              type="number"
              step="0.1"
              value={bodyFatPct}
              placeholder={lastValueHint('bodyFatPct')}
              onChange={(e) => setBodyFatPct(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-sm font-bold text-cardio"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">骨骼肌重量 (kg)</label>
            <input
              type="number"
              step="0.1"
              value={skeletalMuscleKg}
              placeholder={lastValueHint('skeletalMuscleKg')}
              onChange={(e) => setSkeletalMuscleKg(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-sm font-bold text-strength"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">水分比例 (%)</label>
            <input
              type="number"
              step="0.1"
              value={waterPct}
              placeholder={lastValueHint('waterPct')}
              onChange={(e) => setWaterPct(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">基礎代謝 (kcal)</label>
            <input
              type="number"
              step="0.1"
              value={bmrKcal}
              placeholder={lastValueHint('bmrKcal')}
              onChange={(e) => setBmrKcal(e.target.value)}
              className="w-full rounded-xl border border-borderSubtle bg-canvas/80 px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-fat py-2.5 text-xs font-bold text-canvas hover:opacity-90 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              新增紀錄
            </button>
          </div>
        </form>

        {errorMsg && (
          <div className="rounded-xl border border-alert/30 bg-alert/10 px-3 py-2 text-xs text-alert">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-fat/30 bg-fat/15 px-3 py-2 text-xs font-semibold text-fat">
            <CheckCircle2 className="h-4 w-4" />
            {successMsg}
          </div>
        )}
      </div>

      {/* 19-metric Trend Explorer */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">19 項體組成指標趨勢</h3>
          <span className="text-xs font-bold" style={{ color: activeMetricInfo.color }}>
            最新：{latestMeasured(sortedBody, selectedMetric)?.[selectedMetric] ?? '--'} {activeMetricInfo.unit}
          </span>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
          {METRIC_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              onClick={() => setSelectedMetric(opt.key)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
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
              <p className="text-sm font-semibold text-slate-300">尚無體組成數據</p>
              <p className="mt-1 text-xs text-slate-500">請從上方手動新增、匯入 OKOK CSV，或同步 Google Sheet</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={metricSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => String(d).slice(5)}
                  stroke="#64748B"
                  fontSize={11}
                />
                <YAxis domain={['auto', 'auto']} stroke="#64748B" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#131A26',
                    borderColor: '#263246',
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

      {/* Latest 19-metric breakdown grid */}
      {latest && (
        <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">OKOK38604394 完整 19 項最新數值</h3>
            <span className="text-[11px] text-slate-400">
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
                <p className="text-[10px] text-slate-400">{label}</p>
                <p className="mt-0.5 text-sm font-bold text-slate-100">{val}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
