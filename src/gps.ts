import type { Fix } from './nav';

export type GpsError = 'denied' | 'unavailable';

const TIMEOUT_MS = 10000;
const DAY_MS = 86400000;
const MPS_TO_MPH = 2.236936;

/** Polls the browser for its position. Only one request is outstanding at a time. */
export function startGps(
  intervalMs: number,
  onFix: (fix: Fix) => void,
  onError: (error: GpsError) => void,
): void {
  const poll = () => {
    let settled = false;
    const settle = (action: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      setTimeout(poll, intervalMs);
      action();
    };
    // Some in-car browsers may never call back at all, so do not rely on the timeout option.
    const watchdog = setTimeout(() => settle(() => onError('unavailable')), TIMEOUT_MS + 2000);

    if (!navigator.geolocation) {
      settle(() => onError('unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const now = Date.now();
        const stamp = Number(p.timestamp);
        // The 2018 Model 3 gives timestamps that are decades off.
        const time = Math.abs(stamp - now) < DAY_MS ? stamp : now;
        const speed = typeof p.coords.speed === 'number' ? p.coords.speed * MPS_TO_MPH : null;
        settle(() => onFix({ lat: p.coords.latitude, lon: p.coords.longitude, time, speed, heading: p.coords.heading }));
      },
      (e) => settle(() => onError(e.code === 1 ? 'denied' : 'unavailable')),
      { enableHighAccuracy: true, timeout: TIMEOUT_MS, maximumAge: 0 },
    );
  };
  poll();
}

/** Simulated westbound drive near Denver, for trying the app at a desk (?demo=1). */
export function startDemoGps(intervalMs: number, onFix: (fix: Fix) => void): void {
  const start = Date.now();
  const tick = () => {
    const time = Date.now();
    const miles = ((time - start) / 3600000) * 65;
    onFix({ lat: 39.7 + (miles * 0.3) / 69, lon: -105.15 - (miles * 0.954) / 53.2, time });
  };
  tick();
  setInterval(tick, intervalMs);
}
