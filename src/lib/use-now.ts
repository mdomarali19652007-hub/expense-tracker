import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

/*
 * The date screens should show. React Compiler keeps a `new Date()` made while rendering until some
 * input changes, so a tab left open past midnight would stay on the old day, or the old month.
 * This one moves on every hour and whenever the app comes back to the front.
 */
let current = new Date();
let timer: ReturnType<typeof setTimeout> | undefined;
let watch: { remove: () => void } | undefined;
const listeners = new Set<() => void>();

const hourOf = (d: Date) => new Date(d).setMinutes(0, 0, 0);

function refresh() {
  const now = new Date();
  if (hourOf(now) !== hourOf(current)) {
    current = now;
    listeners.forEach((l) => l());
  }
  clearTimeout(timer);
  timer = listeners.size ? setTimeout(refresh, hourOf(now) + 3600_000 - now.getTime() + 50) : undefined;
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (listeners.size === 1) {
    watch = AppState.addEventListener('change', refresh);
    refresh();
  }
  return () => {
    listeners.delete(l);
    if (listeners.size) return;
    clearTimeout(timer);
    watch?.remove();
  };
}

const read = () => current;

/** Now, to the hour. Use for what a screen shows; use `new Date()` for the time to save on an entry. */
export const useNow = () => useSyncExternalStore(subscribe, read, read);
