import React from 'react';

const PATHS = {
  water: <path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z" />,
  meal: <path d="M3 11h18a9 9 0 0 1-18 0zM8 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4" />,
  weight: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="4" />
      <path d="M8 11a4.5 4.5 0 0 1 8 0M12 11l1.5-2" />
    </>
  ),
  move: <path d="M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12" />,
};

export type RecordIconName = keyof typeof PATHS;

/** The four kinds of record. Decorative: always shown next to its name. */
export const RecordIcon: React.FC<{ name: RecordIconName; className?: string }> = ({
  name,
  className = 'h-6 w-6',
}) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    {PATHS[name]}
  </svg>
);
