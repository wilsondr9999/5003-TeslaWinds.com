import { describe, expect, it, vi } from 'vitest';
import included from '../scripts/chinese-characters.txt?raw';
import { bestMotion, parkedHeading, compassPoint, computeGrade, computeMotion, distanceMiles, formatBearing, windComponents } from '../src/nav';
import { agreementValid } from '../src/license';
import { createReporter, reportWanted } from '../src/report';
import { parseWeather } from '../src/weather';
import { LANGUAGE_NAMES, LANGUAGES, labelsFor } from '../src/i18n';
import { startGps } from '../src/gps';
import { resolveSettings, settingsQuery } from '../src/settings';

const at = (lat: number, lon: number, time = 0) => ({ lat, lon, time });

describe('motion', () => {
  it('gives zero, not NaN, for identical points', () => {
    expect(distanceMiles(at(39.7, -105), at(39.7, -105))).toBe(0);
    expect(computeMotion(at(39.7, -105, 0), at(39.7, -105, 5000), 123)).toEqual({ speed: 0, course: 123 });
  });
  it('computes speed and the four main courses', () => {
    const north = computeMotion(at(40, -105, 0), at(40 + 1 / 69.0976, -105, 30000), 0)!;
    expect(north.speed).toBeCloseTo(120, 0);
    expect(north.course).toBeCloseTo(0, 5);
    expect(computeMotion(at(40, -105, 0), at(40, -104.99, 5000), 0)!.course).toBeCloseTo(90, 5);
    expect(computeMotion(at(40, -105, 0), at(39.99, -105, 5000), 0)!.course).toBeCloseTo(180, 5);
    expect(computeMotion(at(40, -105, 0), at(40, -105.01, 5000), 0)!.course).toBeCloseTo(270, 5);
  });
  it('crosses the date line', () => {
    expect(computeMotion(at(0, 179.999, 0), at(0, -179.999, 5000), 0)!.course).toBeCloseTo(90, 5);
  });
  it('rejects fixes after a long gap', () => {
    expect(computeMotion(at(40, -105, 0), at(40.1, -105, 60000), 0)).toBeNull();
  });
});

describe('wind', () => {
  it('separates head, tail and side winds', () => {
    expect(windComponents(0, 10, 0).tail).toBeCloseTo(-10);
    expect(windComponents(180, 10, 0).tail).toBeCloseTo(10);
    expect(windComponents(270, 10, 0).cross).toBeCloseTo(10); // from the left
    expect(windComponents(90, 10, 0).cross).toBeCloseTo(-10); // from the right
    expect(windComponents(350, 10, 170).tail).toBeCloseTo(10);
  });
});

describe('grade', () => {
  const s = (lat: number, time: number, elevFt: number) => ({ lat, lon: -105, time, elevFt });
  it('computes grade and rate over one mile in one minute', () => {
    const g = computeGrade(s(40, 0, 5000), s(40 + 1 / 69.0976, 60000, 5264))!;
    expect(g.percent).toBeCloseTo(5, 1);
    expect(g.ftPerMin).toBeCloseTo(264);
  });
  it('needs half a mile', () => {
    expect(computeGrade(s(40, 0, 5000), s(40.005, 60000, 5100))).toBeNull();
  });
});

describe('bearings', () => {
  it('names and pads them', () => {
    expect(compassPoint(359)).toBe('N');
    expect(compassPoint(11.25)).toBe('NNE');
    expect(formatBearing(359.7)).toBe('000\u00a0/\u00a0N');
    expect(formatBearing(7)).toBe('007\u00a0/\u00a0N');
  });
});

describe('weather', () => {
  const good = {
    elevation: 1597,
    current: { wind_speed_10m: 12.5, wind_direction_10m: 360 },
    daily: { sunrise: [1000], sunset: [2000] },
  };
  it('reads a reply', () => {
    const w = parseWeather(JSON.stringify(good))!;
    expect(w.windFrom).toBe(0);
    expect(w.windSpeed).toBe(12.5);
    expect(w.elevFt).toBeCloseTo(5239.5, 1);
    expect(w.sunrise).toBe(1000000);
  });
  it('rejects bad replies', () => {
    expect(parseWeather('<html>')).toBeNull();
    expect(parseWeather('{}')).toBeNull();
    expect(parseWeather('{"error":true,"reason":"limit"}')).toBeNull();
  });
  it('keeps wind when elevation is missing', () => {
    expect(parseWeather(JSON.stringify({ ...good, elevation: null }))!.elevFt).toBeNull();
  });
});

describe('settings', () => {
  it('reads an old bookmark and ignores its keys', () => {
    const s = resolveSettings(null, '?owmAPIK=abc&gnUN=me&units=2&lang=5&mode=3');
    expect(s).toEqual({ units: 2, lang: 5, mode: 3 });
    expect(settingsQuery(s)).toBe('?units=2&lang=5&mode=3');
  });
  it('prefers saved settings and survives bad values', () => {
    expect(resolveSettings('{"units":1,"lang":2,"mode":1}', '?units=2&lang=5').lang).toBe(2);
    expect(resolveSettings('nonsense', '?units=9&lang=99')).toEqual({ units: 1, lang: 1, mode: 1 });
  });
});

describe('speed and heading reported by the car', () => {
  // 0.1 mile north in 5 seconds is 72 mph
  const go = (from: object, to: object) =>
    bestMotion({ ...at(40, -105, 0), ...from }, { ...at(40 + 0.1 / 69.0976, -105, 5000), ...to }, 0)!;
  it('uses them when they agree with the movement', () => {
    expect(go({ speed: 70 }, { speed: 75, heading: 4 })).toEqual({ speed: 75, course: 4 });
    expect(go({ speed: 70 }, { speed: 75, heading: 356 }).course).toBe(356);
    expect(go({ speed: 55 }, { speed: 88, heading: 0 }).speed).toBe(88); // hard acceleration
  });
  it('ignores missing, invalid or stuck values', () => {
    for (const bad of [{}, { speed: null, heading: null }, { speed: NaN, heading: NaN }, { speed: -1 }, { speed: 0, heading: 180 }]) {
      const m = go(bad, bad);
      expect(m.speed).toBeCloseTo(72, 0);
      expect(m.course).toBeCloseTo(0, 5);
    }
  });
  it('gives a parked heading only when the car reports a real one', () => {
    expect(parkedHeading({ ...at(40, -105), heading: 143 })).toBe(143);
    for (const heading of [undefined, null, NaN, 0]) expect(parkedHeading({ ...at(40, -105), heading })).toBeNull();
  });
  it('keeps the last course and shows zero while parked', () => {
    const parked = { ...at(40, -105, 0), speed: 0.2, heading: 10 };
    expect(bestMotion(parked, { ...parked, time: 5000 }, 123)).toEqual({ speed: 0, course: 123 });
  });
});

describe('report from old browsers', () => {
  it('is only for the MCU1 browser, or on request', () => {
    const mcu1 = 'Mozilla/5.0 (X11; GNU/Linux) AppleWebKit/601.1 (KHTML, like Gecko) Tesla QtCarBrowser Safari/601.1';
    const newer = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.7103.92 Safari/537.36 Tesla/2026.2.9.3';
    expect(reportWanted(mcu1, {})).toBe(true);
    expect(reportWanted(newer, {})).toBe(false);
    expect(reportWanted(newer, { report: '1' })).toBe(true);
  });
  it('sends each result once, and stops after success', () => {
    const sent: string[] = [];
    const report = createReporter(true, (q) => sent.push(q));
    ['failed-0', 'failed-0', 'failed-429', 'ok', 'ok', 'failed-0'].forEach((r) => report('wind', r));
    report('gps', 'denied');
    expect(sent).toEqual(['wind=failed-0', 'wind=failed-429', 'wind=ok', 'gps=denied']);
  });
  it('sends nothing when not wanted', () => {
    createReporter(false, () => {
      throw new Error('sent');
    })('gps', 'ok');
  });
});

describe('Chinese font', () => {
  it('has every character used in the labels', () => {
    const used = Object.values(labelsFor(6)).join('') + '中文';
    expect(used.split('').filter((c) => c > '\u2000' && included.indexOf(c) < 0)).toEqual([]);
  });
});

describe('language names', () => {
  it('has one for each language', () => expect(LANGUAGE_NAMES.length).toBe(LANGUAGES));
});

describe('license agreement', () => {
  it('lasts one year', () => {
    const now = 1.8e12;
    const day = 86400000;
    expect(agreementValid(String(now), now)).toBe(true);
    expect(agreementValid(String(now - 364 * day), now)).toBe(true);
    expect(agreementValid(String(now - 366 * day), now)).toBe(false);
    for (const bad of [null, '', 'x', String(now + 2 * day)]) expect(agreementValid(bad, now)).toBe(false);
  });
});

describe('getting the position', () => {
  const position = { timestamp: 0, coords: { latitude: 40, longitude: -105, speed: 0, heading: 90 } };
  type Behavior = (ok: (p: unknown) => void, fail: (e: { code: number }) => void) => void;
  const silent: Behavior = () => {};
  const works: Behavior = (ok) => void setTimeout(() => ok(position), 5);

  function run(ask: Behavior, watch: Behavior, seconds: number, page: { width?: number; hidden?: boolean } = {}) {
    vi.useFakeTimers();
    vi.setSystemTime(1.8e12);
    const win = { innerWidth: page.width === undefined ? 1160 : page.width, innerHeight: 1372 };
    const calls = { ask: [] as number[], watch: 0, cleared: 0, fixes: [] as number[], errors: 0, reports: [] as string[] };
    const at = () => (Date.now() - 1.8e12) / 1000;
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { hidden: !!page.hidden });
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (ok: never, fail: never) => (calls.ask.push(at()), ask(ok, fail)),
        watchPosition: (ok: never, fail: never) => (watch(ok, fail), ++calls.watch),
        clearWatch: () => calls.cleared++,
      },
    });
    startGps(5000, () => calls.fixes.push(at()), () => calls.errors++, (r) => calls.reports.push(r));
    if (page.width === 0) setTimeout(() => (win.innerWidth = 1160), 60000);
    vi.advanceTimersByTime(seconds * 1000);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    return calls;
  }

  it('asks every 5 seconds when the browser answers', () => {
    const c = run(works, silent, 21);
    expect(c.fixes.length).toBe(5);
    expect([c.watch, c.errors, c.reports[0]]).toEqual([0, 0, 'ok&by=ask']);
  });
  it('switches to continuous updates when the browser never answers', () => {
    const every = (ok: (p: unknown) => void) => void setInterval(() => ok(position), 1000);
    const c = run(silent, every, 60);
    expect(c.reports.slice(0, 2)).toEqual(['silent&by=ask', 'ok&by=watch']);
    expect([c.ask.length, c.watch]).toEqual([1, 1]);
    expect(c.fixes.length).toBeGreaterThan(7);
    expect(c.fixes[1] - c.fixes[0]).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps a position less than 30 seconds old if updates come only once', () => {
    const c = run(silent, works, 200);
    const gaps = c.fixes.slice(1).map((t, i) => t - c.fixes[i]);
    expect(gaps.length).toBeGreaterThan(5);
    expect(Math.max.apply(null, gaps)).toBeLessThan(30);
    expect(c.watch - c.cleared).toBeLessThan(2);
  });
  it('keeps trying both ways when neither answers, and recovers', () => {
    let tries = 0;
    const c = run((ok, fail) => (++tries < 3 ? undefined : works(ok, fail)), silent, 80);
    expect(c.reports.slice(0, 3)).toEqual(['silent&by=ask', 'silent&by=watch', 'silent&by=ask']);
    expect(c.reports[c.reports.length - 1]).toBe('ok&by=ask');
  });
  it('waits until the page has a size', () => {
    const c = run(works, silent, 70, { width: 0 });
    expect(c.ask[0]).toBeGreaterThanOrEqual(60);
    expect([c.errors, c.fixes.length > 0]).toEqual([0, true]);
  });
  it('waits only 10 seconds for a page that says it is hidden', () => {
    expect(run(works, silent, 15, { hidden: true }).ask[0]).toBe(10);
  });
  it('reports errors and asks again', () => {
    const c = run((_ok, fail) => fail({ code: 1 }), silent, 11);
    expect([c.ask.length, c.watch, c.reports[0]]).toEqual([3, 0, 'denied&by=ask']);
  });
  it('stops a watch that fails at once', () => {
    const c = run(silent, (_ok, fail) => fail({ code: 2 }), 13);
    expect([c.watch, c.cleared, c.reports[1]]).toEqual([1, 1, 'error-2&by=watch']);
  });
});
