import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Visible part of the screen. On iPhone the keyboard covers the page instead of resizing it. */
function useVisibleArea(): React.CSSProperties {
  const read = () => {
    const vv = window.visualViewport;
    return vv ? { top: vv.offsetTop, height: vv.height } : { top: 0, height: window.innerHeight };
  };
  const [area, setArea] = useState(read);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setArea(read());
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return area;
}

interface SheetProps {
  title: string;
  onClose: () => void;
  /** Main action, always visible below the scrolling content. */
  action?: { label: string; onClick: () => void };
  children: React.ReactNode;
}

export const Sheet: React.FC<SheetProps> = ({ title, onClose, action, children }) => {
  const area = useVisibleArea();
  const panel = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => opener?.focus?.({ preventScroll: true });
  }, []);

  // Outside the page: inside it, the message at the bottom would lie over the buttons.
  return createPortal(
    <div
      className="fixed inset-x-0 z-50 flex items-end justify-center bg-black/50"
      style={area}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <form
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          action?.onClick();
        }}
        className="flex max-h-[92%] w-full max-w-[560px] flex-col overflow-hidden rounded-t-3xl bg-canvas text-ink shadow-[0_0_0_1px_rgb(var(--line))] outline-none"
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3 pt-5">
          <h2 className="mb-2 text-2xl font-extrabold leading-tight">{title}</h2>
          {children}
        </div>
        <div className="safe-pb grid shrink-0 gap-1 border-t border-borderSubtle px-5 pt-2.5">
          {action && (
            <button
              type="submit"
              className="min-h-[52px] rounded-2xl bg-ink px-5 text-[17px] font-bold text-canvas active:opacity-80"
            >
              {action.label}
            </button>
          )}
          <button type="button" onClick={onClose} className="min-h-[48px] font-bold">
            {action ? '取消' : '關閉'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
};

/** Label above a control. */
export const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({
  label,
  children,
  className = '',
}) => (
  <label className={`block text-sm font-semibold ${className}`}>
    {label}
    {children}
  </label>
);

export const INPUT_CLASS =
  'mt-1 block h-12 w-full min-w-0 appearance-none rounded-xl border-[1.5px] border-mute/50 bg-canvas px-3 text-left text-base font-normal text-ink placeholder:text-mute';

/** Number typed on a phone keypad: accepts a decimal comma, null when empty or not a number. */
export function readNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  const n = Number(t);
  return t === '' || !Number.isFinite(n) ? null : n;
}

export const Chips = <T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T | null;
  onChange: (value: T) => void;
  label: string;
}) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    {options.map((o) => (
      <button
        key={o}
        type="button"
        aria-pressed={o === value}
        onClick={() => onChange(o)}
        className={`min-h-[44px] rounded-full px-4 text-[15px] font-bold ${
          o === value ? 'bg-ink text-canvas' : 'bg-elevated'
        }`}
      >
        {o}
      </button>
    ))}
  </div>
);

export const FieldError: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="mt-2 text-[15px] font-semibold text-alert">
      {text}
    </p>
  ) : null;
