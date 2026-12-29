import { useEffect, useState } from 'react';

/** YYYY-MM-DD in the device's own time zone (toISOString() would give the UTC day). */
export function localDateString(d: Date = new Date()): string {
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

/** HH:mm in the device's own time zone. */
export function localTimeString(d: Date = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Today's local date, refreshed when the app is reopened or midnight passes. */
export function useToday(): string {
  const [today, setToday] = useState(() => localDateString());
  useEffect(() => {
    const refresh = () => setToday(localDateString());
    const timer = setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return today;
}

/**
 * Date picker state that defaults to today and keeps following it,
 * unless the user has picked another date.
 */
export function useDateFollowingToday(): {
  date: string;
  setDate: (date: string) => void;
  today: string;
} {
  const today = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  return {
    date: picked ?? today,
    setDate: (date) => setPicked(date && date !== today ? date : null),
    today,
  };
}
