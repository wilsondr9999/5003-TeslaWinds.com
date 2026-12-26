import type { Fix } from './nav';

export type GpsError = 'denied' | 'unavailable';

const TIMEOUT_MS = 10000;
// Some in-car browsers may never answer at all, so do not rely on the timeout option.
const SILENT_MS = TIMEOUT_MS + 2000;
const HIDDEN_MS = 10000;
const OPTIONS = { enableHighAccuracy: true, timeout: TIMEOUT_MS, maximumAge: 0 };
const DAY_MS = 86400000;
const MPS_TO_MPH = 2.236936;

function toFix(p: GeolocationPosition): Fix {
  const now = Date.now();
  const stamp = Number(p.timestamp);
  // The 2018 Model 3 gives timestamps that are decades off.
  const time = Math.abs(stamp - now) < DAY_MS ? stamp : now;
  const speed = typeof p.coords.speed === 'number' ? p.coords.speed * MPS_TO_MPH : null;
  return { lat: p.coords.latitude, lon: p.coords.longitude, time, speed, heading: p.coords.heading };
}

/** Calls "ready" once the page is on screen. MCU1 can load it at size 0x0, before it is shown,
 *  and has then never answered a request for the position. */
function whenShown(ready: () => void): void {
  const start = Date.now();
  const check = () => {
    // A size is required, but "hidden" only delays, in case a browser reports it wrongly.
    const shown = window.innerWidth > 0 && window.innerHeight > 0;
    if (shown && (!document.hidden || Date.now() - start >= HIDDEN_MS)) ready();
    else setTimeout(check, 500);
  };
  check();
}

/** Keeps getting the position. Normally it asks every interval. If the browser does not answer, it
 *  tries continuous updates instead, and goes back to asking if those stop.
 *  "report" gets details for finding faults, never the position. */
export function startGps(
  intervalMs: number,
  onFix: (fix: Fix) => void,
  onError: (error: GpsError) => void,
  report: (result: string) => void,
): void {
  const succeed = (p: GeolocationPosition, method: string) => {
    report('ok&by=' + method);
    onFix(toFix(p));
  };
  const fail = (e: GeolocationPositionError, method: string) => {
    report((e.code === 1 ? 'denied' : 'error-' + e.code) + '&by=' + method);
    onError(e.code === 1 ? 'denied' : 'unavailable');
  };

  const ask = () => {
    let settled = false;
    const settle = (next: () => void, delay: number) => {
      settled = true;
      clearTimeout(watchdog);
      setTimeout(() => whenShown(next), delay);
    };
    const watchdog = setTimeout(() => {
      settle(watch, 0);
      report('silent&by=ask');
      onError('unavailable');
    }, SILENT_MS);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (settled) return;
        settle(ask, intervalMs);
        succeed(p, 'ask');
      },
      (e) => {
        if (settled) return;
        settle(ask, intervalMs);
        fail(e, 'ask');
      },
      OPTIONS,
    );
  };

  const watch = () => {
    let stopped = false;
    let answered = false;
    let lastFix = 0;
    let id: number | undefined;
    let watchdog: ReturnType<typeof setTimeout>;
    const stop = (delay: number) => {
      stopped = true;
      clearTimeout(watchdog);
      if (id !== undefined) navigator.geolocation.clearWatch(id);
      setTimeout(() => whenShown(ask), delay);
    };
    const listen = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        stop(0);
        // Silence after an answer can just mean that the car is parked.
        if (!answered) report('silent&by=watch');
        onError('unavailable');
      }, SILENT_MS);
    };
    listen();
    id = navigator.geolocation.watchPosition(
      (p) => {
        if (stopped) return;
        answered = true;
        listen();
        const now = Date.now();
        // Updates can come every second or so. Speed needs positions further apart.
        if (now - lastFix < intervalMs - 500) return;
        lastFix = now;
        succeed(p, 'watch');
      },
      (e) => {
        if (stopped) return;
        stop(intervalMs);
        fail(e, 'watch');
      },
      OPTIONS,
    );
    // The browser may have answered with an error before giving the number.
    if (stopped) navigator.geolocation.clearWatch(id);
  };

  if (!navigator.geolocation) {
    report('none');
    onError('unavailable');
    return;
  }
  whenShown(ask);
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
