// Navigation, wind and grade math. Internal units: miles, mph, feet, ms.

const D2R = Math.PI / 180;
const EARTH_RADIUS_MI = 3959;

export interface Fix {
  lat: number;
  lon: number;
  time: number;
  /** Speed (mph) and heading as reported by the car, when it does. */
  speed?: number | null;
  heading?: number | null;
}

export interface ElevationSample extends Fix {
  elevFt: number;
}

export interface Motion {
  speed: number;
  course: number;
}

export interface Grade {
  percent: number;
  ftPerMin: number;
}

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Great-circle distance. Haversine, because acos() can return NaN for identical points. */
export function distanceMiles(a: Fix, b: Fix): number {
  const sinLat = Math.sin(((b.lat - a.lat) * D2R) / 2);
  const sinLon = Math.sin(((b.lon - a.lon) * D2R) / 2);
  const h = sinLat * sinLat + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rhumb-line course in degrees true. */
export function courseDeg(from: Fix, to: Fix): number {
  let dLon = to.lon - from.lon;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  const dPsi = Math.log(
    Math.tan((to.lat * D2R) / 2 + Math.PI / 4) / Math.tan((from.lat * D2R) / 2 + Math.PI / 4),
  );
  return normalizeDeg(Math.atan2(dLon * D2R, dPsi) / D2R);
}

const MIN_MOVE_MI = 0.003; // about 5 m; anything less is treated as GPS jitter
const MAX_FIX_GAP_MS = 30000;

/** Speed and course between two fixes, or null if they are too far apart in time to use. */
export function computeMotion(from: Fix, to: Fix, previousCourse: number): Motion | null {
  const dt = to.time - from.time;
  if (dt <= 0 || dt > MAX_FIX_GAP_MS) return null;
  const miles = distanceMiles(from, to);
  if (miles < MIN_MOVE_MI) return { speed: 0, course: previousCourse };
  return { speed: miles / (dt / 3600000), course: courseDeg(from, to) };
}

export const MIN_HEADING_MPH = 3;

/** The heading to show while parked. Exactly 0 is more likely "unknown" than due north. */
export function parkedHeading(fix: Fix): number | null {
  return typeof fix.heading === 'number' && isFinite(fix.heading) && fix.heading !== 0
    ? normalizeDeg(fix.heading)
    : null;
}

/**
 * Prefers the car's own speed and heading to the calculated ones, because they are current
 * instead of an average since the last fix. A reported value that disagrees with how far or
 * which way the car really moved is ignored, in case a car reports a fixed or wrong value.
 */
export function bestMotion(from: Fix, to: Fix, previousCourse: number): Motion | null {
  const calc = computeMotion(from, to, previousCourse);
  if (!calc) return null;
  let { speed, course } = calc;
  if (typeof to.speed === 'number' && isFinite(to.speed) && to.speed >= 0) {
    // Averaged over the interval, so that normal acceleration does not look like an error.
    const average = typeof from.speed === 'number' && isFinite(from.speed) ? (from.speed + to.speed) / 2 : to.speed;
    if (Math.abs(average - calc.speed) <= Math.max(8, calc.speed * 0.2)) {
      speed = calc.speed === 0 && to.speed < 1 ? 0 : to.speed;
    }
  }
  if (typeof to.heading === 'number' && isFinite(to.heading) && calc.speed >= MIN_HEADING_MPH) {
    const off = Math.abs(normalizeDeg(to.heading - calc.course + 180) - 180);
    if (off <= 60) course = normalizeDeg(to.heading);
  }
  return { speed, course };
}

/**
 * Wind relative to the car. windFrom is where the wind blows from.
 * tail > 0 is a tailwind; cross > 0 pushes from the left side.
 */
export function windComponents(windFrom: number, windSpeed: number, course: number) {
  const angle = (windFrom + 180 - course) * D2R;
  return { cross: windSpeed * Math.sin(angle), tail: windSpeed * Math.cos(angle) };
}

const MIN_GRADE_DISTANCE_MI = 0.5;
const MAX_GRADE_GAP_MS = 5 * 60000;

/** Average grade between two elevation samples, or null if the car moved too little. */
export function computeGrade(from: ElevationSample, to: ElevationSample): Grade | null {
  const dt = to.time - from.time;
  const miles = distanceMiles(from, to);
  if (dt <= 0 || dt > MAX_GRADE_GAP_MS || miles < MIN_GRADE_DISTANCE_MI) return null;
  const rise = to.elevFt - from.elevFt;
  return { percent: (100 * rise) / (miles * 5280), ftPerMin: (60000 * rise) / dt };
}

const POINTS = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
];

export function compassPoint(deg: number): string {
  return POINTS[Math.floor(normalizeDeg(deg + 11.25) / 22.5)];
}

export function formatBearing(deg: number): string {
  return ('00' + (Math.round(normalizeDeg(deg)) % 360)).slice(-3) + '\u00a0/\u00a0' + compassPoint(deg);
}
