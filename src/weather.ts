// Open-Meteo client: wind, ground elevation, sunrise and sunset in a single call.
// XMLHttpRequest is used because WebKit 601 has no fetch().

const FEET_PER_METER = 3.28084;

export interface Weather {
  windFrom: number;
  windSpeed: number; // mph
  elevFt: number | null;
  sunrise: number | null; // ms
  sunset: number | null; // ms
}

export function weatherUrl(lat: number, lon: number): string {
  return (
    'https://api.open-meteo.com/v1/forecast' +
    '?latitude=' + lat.toFixed(5) +
    '&longitude=' + lon.toFixed(5) +
    '&current=wind_speed_10m,wind_direction_10m' +
    '&daily=sunrise,sunset' +
    '&wind_speed_unit=mph&timeformat=unixtime&timezone=auto&forecast_days=1'
  );
}

function num(value: unknown): number | null {
  return typeof value === 'number' && isFinite(value) ? value : null;
}

function seconds(value: unknown): number | null {
  const n = Array.isArray(value) ? num(value[0]) : null;
  return n ? n * 1000 : null;
}

/** Returns null if the reply has no usable wind data. */
export function parseWeather(text: string): Weather | null {
  try {
    const data = JSON.parse(text);
    const windFrom = num(data.current.wind_direction_10m);
    const windSpeed = num(data.current.wind_speed_10m);
    if (windFrom === null || windSpeed === null) return null;
    const meters = num(data.elevation);
    const daily = data.daily || {};
    return {
      windFrom: windFrom % 360,
      windSpeed,
      elevFt: meters === null ? null : meters * FEET_PER_METER,
      sunrise: seconds(daily.sunrise),
      sunset: seconds(daily.sunset),
    };
  } catch {
    return null;
  }
}

/** Calls done exactly once: with data, or with null on any failure. status is 0 if unreachable. */
export function fetchWeather(
  lat: number,
  lon: number,
  done: (weather: Weather | null, status: number) => void,
): void {
  const xhr = new XMLHttpRequest();
  let finished = false;
  const finish = (weather: Weather | null) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    done(weather, xhr.status);
  };
  // Own timer as well as xhr.timeout, in case an old browser ignores the latter.
  const timer = setTimeout(() => {
    finish(null);
    xhr.abort();
  }, 20000);
  xhr.onload = () => finish(xhr.status === 200 ? parseWeather(xhr.responseText) : null);
  xhr.onerror = () => finish(null);
  xhr.open('GET', weatherUrl(lat, lon), true);
  xhr.send();
}
