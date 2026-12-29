import React, { useState } from 'react';
import {
  Cloud,
  Download,
  RefreshCw,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { AppSettings } from '../types/fitness';
import { exportAllDataAsJson } from '../services/localStore';
import { localDateString } from '../utils/localDate';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  pendingCount: number;
  onSaveSettings: (next: AppSettings) => void;
  onSyncPull: () => Promise<void>;
  onSyncPushPending: () => Promise<void>;
  onResetDemo: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  pendingCount,
  onSaveSettings,
  onSyncPull,
  onSyncPushPending,
  onResetDemo,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  // The draft can be older than the last sync, so keep the live sync state.
  const saveDraft = () =>
    onSaveSettings({ ...draft, lastSyncedAt: settings.lastSyncedAt, syncMode: settings.syncMode });

  const handleReset = () => {
    const pendingWarning =
      pendingCount > 0 ? `\n\n注意：有 ${pendingCount} 筆尚未上傳的紀錄會永久消失。` : '';
    const ok = window.confirm(
      `確定要清空這台裝置上的所有紀錄嗎？Google 試算表的資料不受影響。${pendingWarning}`,
    );
    if (!ok) return;
    onResetDemo();
    setMessage('已清空本機紀錄（不影響 Google Sheet 雲端資料）。');
  };

  const handleSave = () => {
    saveDraft();
    setMessage('設定已儲存於本機裝置。');
    setTimeout(() => setMessage(null), 2500);
  };

  const handlePull = async () => {
    setSyncing(true);
    setMessage(null);
    try {
      saveDraft();
      await onSyncPull();
      setMessage('已從 Google Sheets 成功同步最新資料！');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '同步失敗');
    } finally {
      setSyncing(false);
    }
  };

  const handlePush = async () => {
    setSyncing(true);
    setMessage(null);
    try {
      saveDraft();
      await onSyncPushPending();
      setMessage('待同步資料已成功寫入 Google Sheets！');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '寫入失敗');
    } finally {
      setSyncing(false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([exportAllDataAsJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fitsync-backup-${localDateString()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-borderSubtle bg-surface p-5 shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">同步與目標設定</h2>
            <p className="text-xs text-slate-400">設定僅保存於此裝置瀏覽器，不經過任何第三方伺服器</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl bg-elevated p-2 text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Google Sheets */}
          <div className="rounded-2xl border border-borderSubtle bg-canvas/50 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-fat">
              <Cloud className="h-4 w-4" />
              Google Sheets 雲端資料庫
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">試算表 ID (Spreadsheet ID)</label>
              <input
                type="text"
                placeholder="貼上 Google 試算表網址 /d/ 後面的 ID"
                value={draft.spreadsheetId}
                onChange={(e) => setDraft({ ...draft, spreadsheetId: e.target.value })}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-xs text-white focus:border-strength focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Google OAuth Client ID（跨裝置讀寫同步用）
              </label>
              <input
                type="text"
                placeholder="xxxxx.apps.googleusercontent.com"
                value={draft.googleClientId}
                onChange={(e) => setDraft({ ...draft, googleClientId: e.target.value })}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-xs text-white focus:border-strength focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                提示：若僅需單向「拉取」資料，也可免填 Client ID，直接將試算表設為「知道連結的任何人皆可檢視」即可一鍵更新。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                onClick={handlePull}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-fat/20 px-3 py-2 text-xs font-semibold text-fat hover:bg-fat/30 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                拉取最新試算表
              </button>
              <button
                onClick={handlePush}
                disabled={syncing || pendingCount === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-strength/20 px-3 py-2 text-xs font-semibold text-strength hover:bg-strength/30 disabled:opacity-40"
              >
                上傳待同步 ({pendingCount})
              </button>
            </div>
            {settings.lastSyncedAt && (
              <p className="text-[11px] text-slate-500">
                上次同步：{new Date(settings.lastSyncedAt).toLocaleString('zh-TW')}
              </p>
            )}
          </div>

          {/* Goals */}
          <div className="grid grid-cols-3 gap-3 rounded-2xl border border-borderSubtle bg-canvas/50 p-4">
            <div>
              <label className="mb-1 block text-xs text-slate-400">目標體重 (kg)</label>
              <input
                type="number"
                step="0.5"
                value={draft.targetWeightKg}
                onChange={(e) => setDraft({ ...draft, targetWeightKg: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm font-semibold text-white focus:border-strength focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">目標體脂 (%)</label>
              <input
                type="number"
                step="0.5"
                value={draft.targetBodyFatPct}
                onChange={(e) => setDraft({ ...draft, targetBodyFatPct: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm font-semibold text-white focus:border-strength focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">身高 cm (選填)</label>
              <input
                type="number"
                step="0.5"
                placeholder="自動推算"
                value={draft.heightCm ?? ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    heightCm: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm font-semibold text-white focus:border-strength focus:outline-none"
              />
            </div>
            <p className="col-span-3 text-[11px] text-slate-500">
              身高用於計算 FFMI / FMI；若留空，系統會自動從體重與 BMI 反推。
            </p>
            <div className="col-span-3 grid grid-cols-2 gap-3 border-t border-borderSubtle/60 pt-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">每日熱量目標 (kcal)</label>
                <input
                  type="number"
                  step="50"
                  value={draft.dailyCalorieGoal}
                  onChange={(e) =>
                    setDraft({ ...draft, dailyCalorieGoal: Number(e.target.value) || 0 })
                  }
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm font-semibold text-fat focus:border-strength focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">每日蛋白質目標 (g)</label>
                <input
                  type="number"
                  step="5"
                  value={draft.dailyProteinGoalG}
                  onChange={(e) =>
                    setDraft({ ...draft, dailyProteinGoalG: Number(e.target.value) || 0 })
                  }
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm font-semibold text-strength focus:border-strength focus:outline-none"
                />
              </div>
            </div>
          </div>

          {message && (
            <div className="rounded-xl bg-strength/15 px-3 py-2 text-xs font-medium text-strength">
              {message}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex gap-2">
              <button
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-xs font-medium text-slate-200 hover:bg-borderSubtle"
              >
                <Download className="h-3.5 w-3.5" />
                匯出備份
              </button>
              <button
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-alert/30 bg-alert/10 px-3 py-2 text-xs font-medium text-alert hover:bg-alert/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                清空本機紀錄
              </button>
            </div>
            <button
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-strength px-4 py-2 text-xs font-bold text-canvas hover:opacity-90"
            >
              <Save className="h-3.5 w-3.5" />
              儲存設定
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
