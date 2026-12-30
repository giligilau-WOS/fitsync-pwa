import React, { useEffect, useState } from 'react';
import {
  Cloud,
  Download,
  RefreshCw,
  RotateCcw,
  Save,
  Upload,
  X,
} from 'lucide-react';
import {
  AppSettings,
  BodyMetricEntry,
  CardioEntry,
  DietEntry,
  PendingSyncItem,
  StrengthSetEntry,
  WaterEntry,
} from '../types/fitness';
import { isWaterTap } from '../services/pendingMerge';
import { preloadGoogleLogin } from '../services/googleSheets';
import { exportAllDataAsJson, loadSettings } from '../services/localStore';
import { errorText } from '../utils/errorText';
import { localDateString } from '../utils/localDate';
import { UploadSetup } from './UploadSetup';

const MAX_PENDING_SHOWN = 20;

const THEMES: { value: AppSettings['theme']; label: string }[] = [
  { value: 'auto', label: '跟著手機' },
  { value: 'light', label: '淺色' },
  { value: 'dark', label: '深色' },
];
const CUPS = [500, 750, 1000, 1200].map((ml) => ({ value: ml, label: ml.toLocaleString() }));

const Choice = <T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) => (
  <div role="group" aria-label={label}>
    <p className="mb-1.5 text-[15px] font-bold">{label}</p>
    <div className="flex gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-[48px] flex-1 rounded-2xl text-base font-bold ${
            o.value === value ? 'bg-ink text-canvas' : 'bg-elevated'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  </div>
);

function describePending(item: PendingSyncItem): string {
  const action = item.op === 'delete' ? '刪除：' : item.op === 'update' ? '修改：' : '';
  return action + describeRecord(item);
}

function describeRecord(item: PendingSyncItem): string {
  const { date } = item.payload;
  switch (item.type) {
    case 'water': {
      const w = item.payload;
      if (!isWaterTap(w)) return `${date} 飲水 ${(w as WaterEntry).totalMl} ml`;
      if (w.undoOf) return `${date} 刪除飲水 ${w.time} ${-w.deltaMl} ml`;
      return `${date} ${w.time} 飲水 ${w.deltaMl} ml`;
    }
    case 'body':
      return `${date} 體重 ${(item.payload as BodyMetricEntry).weightKg} kg`;
    case 'diet':
      return `${date} ${(item.payload as DietEntry).foodName}`;
    case 'cardio': {
      const c = item.payload as CardioEntry;
      return `${date} ${c.activityType} ${c.durationMin} 分鐘`;
    }
    case 'strength': {
      const s = item.payload as StrengthSetEntry;
      return `${date} ${s.exerciseName} 第 ${s.setNumber} 組`;
    }
  }
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  pendingItems: PendingSyncItem[];
  onDiscardPending: (id: string) => void;
  onSaveSettings: (next: AppSettings) => void;
  onSyncPull: () => Promise<void>;
  onSyncPushPending: () => Promise<void>;
  onResetDemo: () => void;
  /** Returns a summary to show; throws when the file is not a backup. */
  onImportBackup: (text: string) => string;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  pendingItems,
  onDiscardPending,
  onSaveSettings,
  onSyncPull,
  onSyncPushPending,
  onResetDemo,
  onImportBackup,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const pendingCount = pendingItems.length;
  const connected = Boolean(settings.relayUrl);
  const canUpload = connected || draft.googleClientId.trim() !== '';
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && canUpload && !connected) preloadGoogleLogin();
  }, [isOpen, canUpload, connected]);

  // Keep the page behind from scrolling instead of the dialog.
  useEffect(() => {
    if (!isOpen) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const saveNow = (change: Partial<AppSettings>) => {
    setDraft((prev) => ({ ...prev, ...change }));
    onSaveSettings({ ...settings, ...change });
  };

  const handleDiscard = (item: PendingSyncItem) => {
    const ok = window.confirm(
      `不上傳「${describePending(item)}」？\n\n${
        item.op
          ? '這個變更不會寫入試算表，下次更新資料後會恢復成試算表的內容。'
          : '這筆不會寫入試算表，下次更新資料後也會從這台裝置消失。'
      }`,
    );
    if (ok) onDiscardPending(item.id);
  };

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
    setSyncMessage(null);
    try {
      saveDraft();
      await onSyncPull();
      setSyncMessage({ ok: true, text: '已從 Google Sheets 成功同步最新資料！' });
    } catch (err) {
      setSyncMessage({ ok: false, text: errorText(err) });
    } finally {
      setSyncing(false);
    }
  };

  const handleConnect = async (relay: { relayUrl: string; spreadsheetId: string }) => {
    saveNow(relay);
    setSyncing(true);
    setSyncMessage(null);
    try {
      await onSyncPull(); // uploads what is waiting first
      setSyncMessage({ ok: true, text: '連線成功，紀錄都已經同步。之後不用再登入。' });
    } catch (err) {
      setSyncMessage({ ok: false, text: `已經連線，但這次沒有同步完成：${errorText(err)}` });
    } finally {
      setSyncing(false);
    }
  };

  const handlePush = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      saveDraft();
      await onSyncPushPending();
      setSyncMessage({ ok: true, text: '待同步資料已成功寫入 Google Sheets！' });
    } catch (err) {
      setSyncMessage({ ok: false, text: errorText(err) });
    } finally {
      setSyncing(false);
    }
  };

  const handleImport = async (file: File) => {
    try {
      setMessage(onImportBackup(await file.text()));
      setDraft(loadSettings()); // may have been restored from the backup
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '匯入失敗');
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
      <div className="sheet-max-h flex w-full max-w-lg flex-col rounded-t-3xl border border-borderSubtle bg-surface shadow-2xl sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between p-5 pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">同步與目標設定</h2>
            <p className="text-sm text-slate-400">設定僅保存於此裝置瀏覽器，不經過任何第三方伺服器</p>
            <p className="text-sm text-slate-400">版本 {__APP_VERSION__}，畫面高 {window.innerHeight}/{window.screen.height}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="關閉設定"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-elevated text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="sheet-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">
        <div className="space-y-4">
          {/* Saved as soon as they are tapped */}
          <Choice
            label="外觀"
            options={THEMES}
            value={settings.theme}
            onChange={(theme) => saveNow({ theme })}
          />
          <Choice
            label="喝水按鈕，點一下記幾 ml"
            options={CUPS}
            value={settings.waterCupMl}
            onChange={(waterCupMl) => saveNow({ waterCupMl })}
          />

          {/* Google Sheets */}
          <div className="rounded-2xl border border-borderSubtle bg-canvas/50 p-4 space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fat">
              <Cloud className="h-4 w-4" />
              Google Sheets 雲端資料庫
            </div>
            <UploadSetup
              connected={connected}
              spreadsheetId={draft.spreadsheetId}
              busy={syncing}
              onConnect={handleConnect}
              onDisconnect={() => saveNow({ relayUrl: undefined })}
            />
            {/* Not needed while connected: the script belongs to one sheet and runs as the user. */}
            {!connected && (
            <>
            <div>
              <label className="mb-1 block text-sm text-slate-400">試算表 ID (Spreadsheet ID)</label>
              <input
                type="text"
                placeholder="貼上 Google 試算表網址 /d/ 後面的 ID"
                value={draft.spreadsheetId}
                onChange={(e) => setDraft({ ...draft, spreadsheetId: e.target.value })}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm text-white focus:border-strength focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-slate-400">
                Google OAuth Client ID（上傳用）
              </label>
              <input
                type="text"
                placeholder="xxxxx.apps.googleusercontent.com"
                value={draft.googleClientId}
                onChange={(e) => setDraft({ ...draft, googleClientId: e.target.value })}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm text-white focus:border-strength focus:outline-none"
              />
              <p className="mt-1 text-[13px] text-slate-500">
                試算表設成「知道連結的任何人皆可檢視」時，拉取不用登入。沒有裝上面的小程式時，上傳需要 Client ID 和登入，登入一次可以用一小時。
              </p>
            </div>
            </>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                onClick={handlePull}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-fat/20 px-3 py-2 text-sm font-semibold text-fat hover:bg-fat/30 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                拉取最新試算表
              </button>
              <button
                onClick={handlePush}
                disabled={syncing || pendingCount === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-strength/20 px-3 py-2 text-sm font-semibold text-strength hover:bg-strength/30 disabled:opacity-40"
              >
                上傳待同步 ({pendingCount})
              </button>
            </div>
            {syncMessage && (
              <div
                role="status"
                className={`rounded-xl px-3 py-2 text-sm font-medium ${
                  syncMessage.ok ? 'bg-fat/15 text-fat' : 'bg-alert/15 text-alert'
                }`}
              >
                {syncMessage.text}
              </div>
            )}
            {pendingCount > 0 && (
              <div className="space-y-2 rounded-xl border border-borderSubtle p-3">
                <p className="text-sm font-semibold text-slate-200">待同步的紀錄</p>
                {!canUpload && (
                  <p className="text-[13px] text-amber-300">
                    還沒設定上傳方式。設定好後再按上傳；若試算表已有相同紀錄，按「拉取最新試算表」就會自動消除。
                  </p>
                )}
                {pendingItems.slice(0, MAX_PENDING_SHOWN).map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-sm text-slate-300">
                      {describePending(item)}
                    </span>
                    <button
                      onClick={() => handleDiscard(item)}
                      disabled={syncing}
                      className="shrink-0 rounded-lg bg-elevated px-2.5 py-1.5 text-[13px] text-slate-300 hover:text-alert disabled:opacity-40"
                    >
                      不上傳
                    </button>
                  </div>
                ))}
                {pendingCount > MAX_PENDING_SHOWN && (
                  <p className="text-[13px] text-slate-500">
                    另有 {pendingCount - MAX_PENDING_SHOWN} 筆
                  </p>
                )}
              </div>
            )}
            {settings.lastSyncedAt && (
              <p className="text-[13px] text-slate-500">
                上次同步：{new Date(settings.lastSyncedAt).toLocaleString('zh-TW')}
              </p>
            )}
          </div>

          {/* Goals */}
          <div className="grid grid-cols-3 gap-3 rounded-2xl border border-borderSubtle bg-canvas/50 p-4">
            <div>
              <label className="mb-1 block text-sm text-slate-400">目標體重 (kg)</label>
              <input
                type="number"
                step="0.5"
                value={draft.targetWeightKg}
                onChange={(e) => setDraft({ ...draft, targetWeightKg: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base font-semibold text-white focus:border-strength focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-slate-400">目標體脂 (%)</label>
              <input
                type="number"
                step="0.5"
                value={draft.targetBodyFatPct}
                onChange={(e) => setDraft({ ...draft, targetBodyFatPct: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base font-semibold text-white focus:border-strength focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-slate-400">身高 cm (選填)</label>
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
                className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base font-semibold text-white focus:border-strength focus:outline-none"
              />
            </div>
            <p className="col-span-3 text-[13px] text-slate-500">
              身高用於計算 FFMI / FMI；若留空，系統會自動從體重與 BMI 反推。
            </p>
            <div className="col-span-3 grid grid-cols-2 gap-3 border-t border-borderSubtle/60 pt-3">
              <div>
                <label className="mb-1 block text-sm text-slate-400">每日熱量目標 (kcal)</label>
                <input
                  type="number"
                  step="50"
                  value={draft.dailyCalorieGoal}
                  onChange={(e) =>
                    setDraft({ ...draft, dailyCalorieGoal: Number(e.target.value) || 0 })
                  }
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base font-semibold text-fat focus:border-strength focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-slate-400">每日蛋白質目標 (g)</label>
                <input
                  type="number"
                  step="5"
                  value={draft.dailyProteinGoalG}
                  onChange={(e) =>
                    setDraft({ ...draft, dailyProteinGoalG: Number(e.target.value) || 0 })
                  }
                  className="w-full rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-base font-semibold text-strength focus:border-strength focus:outline-none"
                />
              </div>
            </div>
          </div>

          {message && (
            <div className="rounded-xl bg-strength/15 px-3 py-2 text-sm font-medium text-strength">
              {message}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm font-medium text-slate-200 hover:bg-borderSubtle"
              >
                <Download className="h-3.5 w-3.5" />
                匯出備份
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-borderSubtle bg-elevated px-3 py-2 text-sm font-medium text-slate-200 focus-within:ring-2 focus-within:ring-strength hover:bg-borderSubtle">
                <Upload className="h-3.5 w-3.5" />
                匯入備份
                <input
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = ''; // allow choosing the same file again
                    if (file) handleImport(file);
                  }}
                />
              </label>
              <button
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-alert/30 bg-alert/10 px-3 py-2 text-sm font-medium text-alert hover:bg-alert/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                清空本機紀錄
              </button>
            </div>
            <button
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-strength px-4 py-2 text-sm font-bold text-canvas hover:opacity-90"
            >
              <Save className="h-3.5 w-3.5" />
              儲存設定
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
