import { useSyncExternalStore } from 'react';

function read() {
  const h = window.location.hash.replace(/^#\/?/, '');
  return h || 'home';
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

/** Current route as path segments, e.g. "#/loans/3" -> ["loans", "3"]. */
export function useRoute(): string[] {
  const path = useSyncExternalStore(subscribe, read);
  return path.split('/').filter(Boolean);
}

export function navigate(path: string) {
  window.location.hash = '/' + path.replace(/^\//, '');
  window.scrollTo(0, 0);
}

export function goBack(fallback = 'home') {
  if (window.history.length > 1) window.history.back();
  else navigate(fallback);
}
