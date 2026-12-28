import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Upload,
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
import {
  BodyMetricEntry,
  CARDIO_TYPES,
  CardioActivityType,
  CardioEntry,
} from '../types/fitness';
import { analyzeScreenshotWithGemini, ScanResult } from '../services/geminiVision';
import { parseOkokCsvText } from '../services/localStore';

interface ScaleAndScanPageProps {
  bodyMetrics: BodyMetricEntry[];
  geminiApiKey: string;
  onAddBodyMetric: (entry: BodyMetricEntry) => void;
  onImportBodyMetrics: (entries: BodyMetricEntry[]) => void;
  onAddCardio: (entry: CardioEntry) => void;
  onOpenSettings: () => void;
}

const METRIC_OPTIONS: { key: keyof BodyMetricEntry; label: string; unit: string; color: string }[] = [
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

export const ScaleAndScanPage: React.FC<ScaleAndScanPageProps> = ({
  bodyMetrics,
  geminiApiKey,
  onAddBodyMetric,
  onImportBodyMetrics,
  onAddCardio,
  onOpenSettings,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selectedMetric, setSelectedMetric] = useState<keyof BodyMetricEntry>('weightKg');
  const activeMetricInfo = METRIC_OPTIONS.find((m) => m.key === selectedMetric) || METRIC_OPTIONS[0];

  const sortedBody = useMemo(
    () => [...bodyMetrics].sort((a, b) => a.date.localeCompare(b.date)),
    [bodyMetrics],
  );
  const latest = sortedBody[sortedBody.length - 1];

  const handleImageFile = async (file: File) => {
    setScanError(null);
    setSuccessMsg(null);
    setScanResult(null);
    setPreviewUrl(URL.createObjectURL(file));

    if (!geminiApiKey.trim()) {
      setScanError('尚未設定 Gemini API Key，請先點擊右上角齒輪填入後即可自動辨識截圖。');
      return;
    }

    setScanning(true);
    try {
      const result = await analyzeScreenshotWithGemini(file, geminiApiKey);
      setScanResult(result);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : '辨識過程發生錯誤');
    } finally {
      setScanning(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          handleImageFile(file);
          break;
        }
      }
    }
  };

  const handleCsvUpload = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseOkokCsvText(text);
      if (parsed.length === 0) {
        setScanError('CSV 內找不到符合 OKOK 19 欄位格式的資料列。');
        return;
      }
      onImportBodyMetrics(parsed);
      setSuccessMsg(`成功匯入 ${parsed.length} 筆 OKOK 體組成紀錄！`);
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch {
      setScanError('讀取 CSV 檔案失敗。');
    }
  };

  const handleConfirmScanCardio = () => {
    if (!scanResult || scanResult.kind !== 'cardio') return;
    const d = scanResult.data;
    const entry: CardioEntry = {
      id: `c_ocr_${Date.now()}`,
      date: d.date || new Date().toISOString().slice(0, 10),
      time: d.time || '19:30',
      activityType: (d.activityType as CardioActivityType) || '其他',
      durationMin: Number(d.durationMin) || 0,
      activeKcal: Number(d.activeKcal) || 0,
      totalKcal: d.totalKcal ? Number(d.totalKcal) : undefined,
      avgHr: d.avgHr ? Number(d.avgHr) : undefined,
      maxHr: d.maxHr ? Number(d.maxHr) : undefined,
      distanceKm: d.distanceKm ? Number(d.distanceKm) : undefined,
      avgPace: d.avgPace,
      source: 'gemini_ocr',
    };
    onAddCardio(entry);
    setScanResult(null);
    setPreviewUrl(null);
    setSuccessMsg(`已儲存 AI 辨識有氧紀錄：${entry.activityType} ${entry.durationMin} 分鐘！`);
  };

  const handleConfirmScanBody = () => {
    if (!scanResult || scanResult.kind !== 'body') return;
    const d = scanResult.data;
    const date = d.date || new Date().toISOString().slice(0, 10);
    const time = d.time || '06:00';
    const entry: BodyMetricEntry = {
      id: `body_${date}_${time.replace(':', '')}`,
      date,
      time,
      weightKg: Number(d.weightKg) || latest?.weightKg || 0,
      bmi: Number(d.bmi) || 0,
      bodyFatPct: Number(d.bodyFatPct) || 0,
      fatMassKg: Number(d.fatMassKg) || 0,
      skeletalMusclePct: Number(d.skeletalMusclePct) || 0,
      skeletalMuscleKg: Number(d.skeletalMuscleKg) || 0,
      muscleRatioPct: Number(d.muscleRatioPct) || 0,
      muscleMassKg: Number(d.muscleMassKg) || 0,
      visceralFat: Number(d.visceralFat) || 0,
      waterPct: Number(d.waterPct) || 0,
      waterKg: Number(d.waterKg) || 0,
      bmrKcal: Number(d.bmrKcal) || 0,
      obesityPct: Number(d.obesityPct) || 0,
      boneMassKg: Number(d.boneMassKg) || 0,
      proteinPct: Number(d.proteinPct) || 0,
      leanBodyMassKg: Number(d.leanBodyMassKg) || 0,
      bodyAge: Number(d.bodyAge) || 0,
    };
    onAddBodyMetric(entry);
    setScanResult(null);
    setPreviewUrl(null);
    setSuccessMsg(`已儲存 AI 辨識體組成紀錄：${entry.weightKg} kg！`);
  };

  return (
    <div className="space-y-4 pb-6" onPaste={handlePaste}>
      {/* AI Screenshot Scanner Card */}
      <div className="rounded-2xl border border-cardio/30 bg-gradient-to-br from-surface to-elevated p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-cardio/15 px-2.5 py-0.5 text-[11px] font-bold text-cardio">
              <Sparkles className="h-3.5 w-3.5" />
              Gemini 2.5 Flash 截圖辨識
            </div>
            <h2 className="mt-2 text-base font-bold text-white">上傳 Apple Watch / OKOK 截圖</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              支援手機拍照、相簿上傳，或電腦直接按 Ctrl+V 貼上截圖，辨識後可微調再寫入 Google Sheets。
            </p>
          </div>
          {!geminiApiKey && (
            <button
              onClick={onOpenSettings}
              className="shrink-0 rounded-xl border border-cardio/40 bg-cardio/15 px-3 py-1.5 text-[11px] font-bold text-cardio"
            >
              設定 Key
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleImageFile(f);
          }}
        />

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-2 rounded-xl bg-cardio py-3 text-sm font-bold text-canvas hover:opacity-90 active:scale-[0.98]"
          >
            <Camera className="h-4 w-4" />
            選擇 / 拍攝截圖
          </button>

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
            className="flex items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-canvas/70 py-3 text-xs font-bold text-slate-200 hover:border-fat/50 hover:text-fat"
          >
            <FileSpreadsheet className="h-4 w-4 text-fat" />
            匯入 OKOK CSV
          </button>
        </div>

        {scanning && (
          <div className="flex items-center gap-2 rounded-xl bg-canvas/70 p-3 text-xs text-strength">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在呼叫 Gemini 辨識截圖欄位…
          </div>
        )}

        {scanError && (
          <div className="rounded-xl border border-alert/30 bg-alert/10 px-3 py-2 text-xs text-alert">
            {scanError}
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-fat/30 bg-fat/15 px-3 py-2 text-xs font-semibold text-fat">
            <CheckCircle2 className="h-4 w-4" />
            {successMsg}
          </div>
        )}

        {previewUrl && !scanResult && !scanning && (
          <img
            src={previewUrl}
            alt="預覽截圖"
            className="max-h-56 w-full rounded-xl border border-borderSubtle object-contain bg-canvas"
          />
        )}

        {/* Editable OCR Result Form */}
        {scanResult && scanResult.kind === 'cardio' && (
          <div className="rounded-2xl border border-strength/30 bg-canvas/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-strength">辨識結果：有氧運動（可編輯）</span>
              <span className="text-[11px] text-slate-400">{scanResult.confidenceNote}</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="text-slate-400">類型</label>
                <select
                  value={scanResult.data.activityType || '其他'}
                  onChange={(e) =>
                    setScanResult({
                      ...scanResult,
                      data: { ...scanResult.data, activityType: e.target.value as CardioActivityType },
                    })
                  }
                  className="mt-1 w-full rounded-lg bg-elevated px-2.5 py-2 text-white"
                >
                  {CARDIO_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-slate-400">日期</label>
                <input
                  type="date"
                  value={scanResult.data.date || ''}
                  onChange={(e) =>
                    setScanResult({ ...scanResult, data: { ...scanResult.data, date: e.target.value } })
                  }
                  className="mt-1 w-full rounded-lg bg-elevated px-2.5 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400">時間 (分鐘)</label>
                <input
                  type="number"
                  value={scanResult.data.durationMin ?? ''}
                  onChange={(e) =>
                    setScanResult({
                      ...scanResult,
                      data: { ...scanResult.data, durationMin: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg bg-elevated px-2.5 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400">動態卡路里 (kcal)</label>
                <input
                  type="number"
                  value={scanResult.data.activeKcal ?? ''}
                  onChange={(e) =>
                    setScanResult({
                      ...scanResult,
                      data: { ...scanResult.data, activeKcal: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg bg-elevated px-2.5 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400">平均心率 (bpm)</label>
                <input
                  type="number"
                  value={scanResult.data.avgHr ?? ''}
                  onChange={(e) =>
                    setScanResult({
                      ...scanResult,
                      data: { ...scanResult.data, avgHr: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg bg-elevated px-2.5 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400">距離 (km)</label>
                <input
                  type="number"
                  step="0.1"
                  value={scanResult.data.distanceKm ?? ''}
                  onChange={(e) =>
                    setScanResult({
                      ...scanResult,
                      data: { ...scanResult.data, distanceKm: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg bg-elevated px-2.5 py-2 text-white"
                />
              </div>
            </div>
            <button
              onClick={handleConfirmScanCardio}
              className="w-full rounded-xl bg-fat py-2.5 text-xs font-bold text-canvas"
            >
              確認寫入紀錄
            </button>
          </div>
        )}

        {scanResult && scanResult.kind === 'body' && (
          <div className="rounded-2xl border border-fat/30 bg-canvas/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-fat">辨識結果：OKOK 體組成（可編輯）</span>
              <span className="text-[11px] text-slate-400">{scanResult.confidenceNote}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="text-slate-400">體重 kg</label>
                <input
                  type="number"
                  step="0.05"
                  value={scanResult.data.weightKg ?? ''}
                  onChange={(e) =>
                    setScanResult({ ...scanResult, data: { ...scanResult.data, weightKg: Number(e.target.value) } })
                  }
                  className="mt-1 w-full rounded-lg bg-elevated px-2 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400">體脂 %</label>
                <input
                  type="number"
                  step="0.1"
                  value={scanResult.data.bodyFatPct ?? ''}
                  onChange={(e) =>
                    setScanResult({ ...scanResult, data: { ...scanResult.data, bodyFatPct: Number(e.target.value) } })
                  }
                  className="mt-1 w-full rounded-lg bg-elevated px-2 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400">骨骼肌 kg</label>
                <input
                  type="number"
                  step="0.1"
                  value={scanResult.data.skeletalMuscleKg ?? ''}
                  onChange={(e) =>
                    setScanResult({
                      ...scanResult,
                      data: { ...scanResult.data, skeletalMuscleKg: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg bg-elevated px-2 py-1.5 text-white"
                />
              </div>
            </div>
            <button
              onClick={handleConfirmScanBody}
              className="w-full rounded-xl bg-fat py-2.5 text-xs font-bold text-canvas"
            >
              確認寫入紀錄
            </button>
          </div>
        )}
      </div>

      {/* 19-metric Trend Explorer */}
      <div className="rounded-2xl border border-borderSubtle bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">19 項體組成指標趨勢</h3>
          <span className="text-xs font-bold" style={{ color: activeMetricInfo.color }}>
            最新：{latest ? String(latest[selectedMetric]) : '--'} {activeMetricInfo.unit}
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
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sortedBody} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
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
              ['BMI', `${latest.bmi}`],
              ['脂肪率', `${latest.bodyFatPct}%`],
              ['脂肪重量', `${latest.fatMassKg} kg`],
              ['骨骼肌率', `${latest.skeletalMusclePct}%`],
              ['骨骼肌重量', `${latest.skeletalMuscleKg} kg`],
              ['肌肉比例', `${latest.muscleRatioPct}%`],
              ['肌肉重量', `${latest.muscleMassKg} kg`],
              ['內臟脂肪率', `${latest.visceralFat}`],
              ['水分比例', `${latest.waterPct}%`],
              ['水含量', `${latest.waterKg} kg`],
              ['基礎代謝率', `${latest.bmrKcal} kcal`],
              ['肥胖度', `${latest.obesityPct}%`],
              ['骨量', `${latest.boneMassKg} kg`],
              ['蛋白質', `${latest.proteinPct}%`],
              ['去脂體重', `${latest.leanBodyMassKg} kg`],
              ['身體年齡', `${latest.bodyAge} 歲`],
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
