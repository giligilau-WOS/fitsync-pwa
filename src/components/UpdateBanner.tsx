import React, { useEffect, useState } from 'react';

const STARTUP_MS = 8000;
const CHECK_EVERY_MS = 30 * 60 * 1000;

/**
 * Installed web apps keep running the cached version, so look for a new one whenever the app
 * is reopened. A new service worker takes over by itself (skipWaiting), but the open page
 * still runs old code: reload right after launch; later, ask first so no typing is lost.
 */
export const UpdateBanner: React.FC = () => {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker;
    const startedAt = Date.now();
    let hadController = Boolean(sw.controller);
    let touched = false;
    const markTouched = () => {
      touched = true;
    };
    const onNewVersion = () => {
      if (!hadController) {
        hadController = true; // first install, not an update
      } else if (!touched && Date.now() - startedAt < STARTUP_MS) {
        window.location.reload();
      } else {
        setReady(true);
      }
    };

    let registration: ServiceWorkerRegistration | undefined;
    const check = () => {
      if (document.visibilityState === 'visible') registration?.update().catch(() => {});
    };
    sw.addEventListener('controllerchange', onNewVersion);
    window.addEventListener('pointerdown', markTouched);
    window.addEventListener('keydown', markTouched);
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, CHECK_EVERY_MS);
    sw.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .then((reg) => {
        registration = reg;
        check();
      })
      .catch(() => {}); // the app still works without offline support

    return () => {
      sw.removeEventListener('controllerchange', onNewVersion);
      window.removeEventListener('pointerdown', markTouched);
      window.removeEventListener('keydown', markTouched);
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, []);

  if (!ready) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-40 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-strength/40 bg-elevated px-4 py-3 shadow-2xl md:bottom-6"
    >
      <span className="text-sm text-slate-100">有新版本</span>
      <button
        onClick={() => window.location.reload()}
        className="rounded-xl bg-strength px-4 py-2.5 text-sm font-bold text-canvas"
      >
        立即更新
      </button>
    </div>
  );
};
