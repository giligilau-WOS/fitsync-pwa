import { AppSettings } from '../types/fitness';

const BACKGROUND = { light: '#ffffff', dark: '#15171b' };

/** 'auto' follows the phone: index.css does that when no theme is set. */
export function applyTheme(theme: AppSettings['theme']): void {
  const root = document.documentElement;
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    const own = meta.media.includes('dark') ? 'dark' : 'light';
    meta.content = BACKGROUND[theme === 'auto' ? own : theme];
  });
}
