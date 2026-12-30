import React, { useEffect, useRef, useState } from 'react';
import { readNumber } from './Sheet';

/** Steps once per tap and keeps going while held. */
export const StepButton: React.FC<{ label: string; onStep: () => void; children: string }> = ({
  label,
  onStep,
  children,
}) => {
  const step = useRef(onStep);
  step.current = onStep;
  const timer = useRef(0);
  const repeated = useRef(false);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);

  const start = () => {
    repeated.current = false;
    const repeat = () => {
      repeated.current = true;
      step.current();
      timer.current = window.setTimeout(repeat, 80);
    };
    stop();
    timer.current = window.setTimeout(repeat, 450);
  };

  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (!repeated.current) onStep();
        repeated.current = false;
      }}
      className="h-14 w-[60px] shrink-0 select-none rounded-[14px] bg-canvas text-[26px] font-bold active:opacity-60"
    >
      {children}
    </button>
  );
};

/** A number with minus and plus; tapping the number allows typing it. */
export const Stepper: React.FC<{
  label: string;
  unit: string;
  value: number;
  step: number;
  min: number;
  onChange: (value: number) => void;
}> = ({ label, unit, value, step, min, onChange }) => {
  // What is being typed. Every valid number counts at once: on iPhone, pressing a button does not
  // take the cursor out of the field first.
  const [typed, setTyped] = useState<string | null>(null);
  const change = (delta: number) => {
    setTyped(null);
    onChange(Math.max(min, Math.round((value + delta) * 100) / 100));
  };
  return (
    <div className="flex items-center justify-between gap-2 rounded-[18px] bg-elevated p-2">
      <StepButton label={`${label}減 ${step}`} onStep={() => change(-step)}>
        −
      </StepButton>
      <label className="flex min-w-0 flex-1 items-baseline justify-center gap-1.5">
        <input
          inputMode="decimal"
          aria-label={label}
          value={typed ?? value}
          onFocus={(e) => e.target.select()}
          onBlur={() => setTyped(null)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onChange={(e) => {
            setTyped(e.target.value);
            const n = readNumber(e.target.value);
            if (n !== null && n >= min) onChange(n);
          }}
          style={{ width: `${Math.max(2, String(typed ?? value).length) + 0.6}ch` }}
          className="h-14 min-w-0 bg-transparent text-right !text-[36px] font-extrabold tabular-nums"
        />
        <span className="shrink-0 text-base font-semibold">{unit}</span>
      </label>
      <StepButton label={`${label}加 ${step}`} onStep={() => change(step)}>
        ＋
      </StepButton>
    </div>
  );
};
