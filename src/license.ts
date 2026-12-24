// Remembers that the user agreed to the license, for one year.

const KEY = 'teslawinds.license';
const YEAR_MS = 365 * 86400000;
const DAY_MS = 86400000;

/** "saved" is the time of agreement. Up to a day in the future is allowed for clock changes. */
export function agreementValid(saved: string | null, now: number): boolean {
  const age = now - Number(saved || NaN);
  return age > -DAY_MS && age < YEAR_MS;
}

export function hasAgreed(): boolean {
  try {
    return agreementValid(localStorage.getItem(KEY), Date.now());
  } catch {
    return false; // Storage blocked: ask on every visit.
  }
}

export function saveAgreement(): void {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    // Storage blocked: the app still runs for this visit.
  }
}
