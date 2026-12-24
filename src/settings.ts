// Settings use the same numbers as the original site's URL parameters, so old bookmarks still work.

import { LANGUAGES } from './i18n';

export interface Settings {
  lang: number; // 1 English, 2 French, 3 Norwegian, 4 Spanish, 5 German, 6 Chinese, 7 Hindi, 8 Portuguese, 9 Russian, 10 Italian
  units: number; // 1 imperial, 2 metric
  mode: number; // 1 auto, 2 day, 3 night
}

const KEY = 'teslawinds.settings';

function choice(value: unknown, max: number): number {
  const n = Number(value);
  return n >= 1 && n <= max && Math.floor(n) === n ? n : 1;
}

function clean(raw: { lang?: unknown; units?: unknown; mode?: unknown }): Settings {
  return { lang: choice(raw.lang, LANGUAGES), units: choice(raw.units, 2), mode: choice(raw.mode, 3) };
}

export function parseQuery(search: string): Record<string, string> {
  const out: Record<string, string> = {};
  search.replace(/^\?/, '').split('&').forEach((pair) => {
    const i = pair.indexOf('=');
    if (i > 0) out[pair.slice(0, i)] = pair.slice(i + 1);
  });
  return out;
}

/** Saved settings win; otherwise take them from the URL (an old or new bookmark). */
export function resolveSettings(saved: string | null, search: string): Settings {
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') return clean(parsed);
    } catch {
      // Damaged entry: fall through to the URL.
    }
  }
  return clean(parseQuery(search));
}

export function settingsQuery(s: Settings): string {
  return '?units=' + s.units + '&lang=' + s.lang + '&mode=' + s.mode;
}

export function loadSettings(): Settings {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // Storage blocked: the URL still works.
  }
  return resolveSettings(saved, location.search);
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage blocked: the URL below can still be bookmarked.
  }
  showInUrl(s);
}

/** Puts the settings in the address bar and drops everything else, including old API keys. */
export function showInUrl(s: Settings): void {
  try {
    history.replaceState(null, '', location.pathname + settingsQuery(s));
  } catch {
    // Cosmetic only.
  }
}
