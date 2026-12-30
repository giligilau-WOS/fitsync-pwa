import React, { useEffect } from 'react';

export interface ToastMessage {
  id: number;
  text: string;
  undo?: () => void;
}

const SHOWN_MS = { withUndo: 8000, plain: 4000 };

export const Toast: React.FC<{
  message: ToastMessage | null;
  onClose: () => void;
  /** Keep clear of the buttons at the bottom of the daily page. */
  aboveDock: boolean;
}> = ({ message, onClose, aboveDock }) => {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onClose, message.undo ? SHOWN_MS.withUndo : SHOWN_MS.plain);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 z-[55] mx-auto max-w-[528px]"
      style={{ bottom: `calc(env(safe-area-inset-bottom, 0px) + ${aboveDock ? 96 : 20}px)` }}
    >
      {message && (
        <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl bg-[#15171c] py-1 pl-4 pr-1.5 text-[15px] text-onFill shadow-lg ring-1 ring-onFill/15">
          <span className="py-2">{message.text}</span>
          {message.undo && (
            <button
              onClick={() => {
                message.undo?.();
                onClose();
              }}
              className="min-h-[44px] shrink-0 px-3.5 font-bold text-[#9fd0ff]"
            >
              復原
            </button>
          )}
        </div>
      )}
    </div>
  );
};
