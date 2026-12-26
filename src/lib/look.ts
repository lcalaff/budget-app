import type { Settings } from '../db/schema';

export type Look = Pick<Settings, 'theme' | 'accent'>;

const KEY = 'budget-look';

/** Theme and accent are also kept outside the database so the lock screen can match before unlocking. */
export function savedLook(): Look {
  try {
    return { theme: 'system', accent: '#6d28d9', ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { theme: 'system', accent: '#6d28d9' };
  }
}

export function rememberLook(look: Look) {
  try {
    localStorage.setItem(KEY, JSON.stringify(look));
  } catch {
    // Storage unavailable: the lock screen just uses the default look.
  }
}

/** Apply a look; returns a cleanup function. */
export function applyLook({ theme, accent }: Look) {
  const root = document.documentElement;
  root.style.setProperty('--accent', accent);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', accent);
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => root.classList.toggle('dark', theme === 'dark' || (theme === 'system' && mq.matches));
  apply();
  mq.addEventListener('change', apply);
  return () => mq.removeEventListener('change', apply);
}
