import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import uploadScript from '../../apps-script/fitsync-upload.gs?raw';
import { readRelayUrl, relayHello } from '../services/sheetRelay';

const BUTTON = 'min-h-[48px] rounded-2xl px-4 text-base font-bold disabled:opacity-50';

const Name: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <b className="whitespace-nowrap">「{children}」</b>
);

const Steps: React.FC = () => {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () =>
    navigator.clipboard.writeText(uploadScript).then(
      () => setCopied(true),
      () => setCopied(false),
    );

  return (
    <ol className="list-decimal space-y-3 pl-5 text-[15px] leading-relaxed">
      <li>
        用電腦操作比較方便。先在電腦上打開 FitSync，到設定裡的這個地方。
      </li>
      <li>
        再打開你的試算表，點上方的<Name>擴充功能</Name>，再點<Name>Apps Script</Name>。
      </li>
      <li>
        把裡面原本的字全部刪掉，貼上這段程式，按上方的儲存圖示。
        <button
          type="button"
          onClick={copy}
          className={`${BUTTON} mt-2 flex w-full items-center justify-center gap-2 bg-elevated`}
        >
          {copied ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
          {copied ? '已複製程式' : '複製程式'}
        </button>
        {copied === false && (
          <>
            <span role="status" className="mt-2 block">
              這個瀏覽器不讓我複製，請從下面全選複製。
            </span>
            <textarea
              readOnly
              aria-label="要貼上的程式"
              value={uploadScript}
              onFocus={(e) => e.target.select()}
              className="mt-1 h-32 w-full rounded-xl border border-borderSubtle bg-elevated p-2 text-sm"
            />
          </>
        )}
      </li>
      <li>
        點右上角<Name>部署</Name>，選<Name>新增部署作業</Name>。按齒輪，選
        <Name>網頁應用程式</Name>。
      </li>
      <li>
        <Name>執行身分</Name>選<Name>我</Name>，<Name>誰可以存取</Name>選<Name>所有人</Name>，再按
        <Name>部署</Name>。
      </li>
      <li>
        按<Name>授予存取權</Name>，選你的 Google 帳號。看到「Google 尚未驗證這個應用程式」時，先按
        <Name>進階</Name>，再按最下面的<Name>前往</Name>，然後允許。這是你自己的程式，所以 Google
        沒有審查過。
      </li>
      <li>
        複製網頁應用程式的網址，結尾是 <b>/exec</b>，貼到下面。每台裝置都要各貼一次。
      </li>
    </ol>
  );
};

/** Connects the script in the user's own sheet, which uploads without a Google sign-in. */
export const UploadSetup: React.FC<{
  connected: boolean;
  spreadsheetId: string;
  busy: boolean;
  onConnect: (relay: { relayUrl: string; spreadsheetId: string }) => void;
  onDisconnect: () => void;
}> = ({ connected, spreadsheetId, busy, onConnect, onDisconnect }) => {
  const [showSteps, setShowSteps] = useState(false);
  const [text, setText] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setConnecting(true);
    setError(null);
    try {
      const relayUrl = readRelayUrl(text);
      const sheet = await relayHello(relayUrl);
      const current = spreadsheetId.trim();
      if (current && sheet.spreadsheetId !== current) {
        throw new Error(
          `這個網址是另一份試算表「${sheet.name}」的，跟設定裡的試算表 ID 不一樣，所以沒有連線。`,
        );
      }
      setText('');
      setShowSteps(false);
      onConnect({ relayUrl, spreadsheetId: sheet.spreadsheetId });
    } catch (err) {
      setError(
        err instanceof TypeError || !(err instanceof Error)
          ? '連不到這個網址。請確認有網路，而且部署時「誰可以存取」選的是「所有人」。'
          : err.message,
      );
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = () => {
    const ok = window.confirm(
      '解除這台裝置的免登入上傳？\n\n之後上傳要再登入 Google。如果想讓網址完全失效，要到試算表的 Apps Script，在「部署 → 管理部署作業」封存。',
    );
    if (ok) onDisconnect();
  };

  if (connected) {
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-base font-bold">
          <Check className="h-5 w-5 shrink-0 text-fat" />
          免登入上傳已連線
        </p>
        <button type="button" onClick={disconnect} disabled={busy} className={`${BUTTON} bg-elevated`}>
          解除
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-base font-bold">上傳也不用登入</p>
        <p className="text-[15px] text-mute">
          在你的試算表裝一段小程式，由它代替你寫入。只要裝一次。
        </p>
      </div>
      <button
        type="button"
        aria-expanded={showSteps}
        onClick={() => setShowSteps(!showSteps)}
        className={`${BUTTON} w-full bg-elevated`}
      >
        {showSteps ? '收起步驟' : '看安裝步驟'}
      </button>
      {showSteps && <Steps />}
      <label className="block">
        <span className="mb-1 block text-[15px] font-bold">部署後的網址</span>
        <input
          type="text"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="https://script.google.com/…/exec"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-elevated px-3 text-base"
        />
      </label>
      <p className="text-[15px] text-mute">
        這個網址就像密碼，拿到的人可以看到並修改你的紀錄，請不要傳給別人。
      </p>
      {error && (
        <p role="alert" className="rounded-xl bg-warn px-3 py-2 text-[15px] font-semibold text-onWarn">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={connect}
        disabled={busy || connecting || text.trim() === ''}
        className={`${BUTTON} w-full bg-ink text-canvas`}
      >
        {connecting ? '連線中…' : '連線'}
      </button>
    </div>
  );
};
