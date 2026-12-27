import type { ElevationSample, Fix } from './nav';
import { bestMotion, computeGrade, distanceMiles, MIN_HEADING_MPH, parkedHeading } from './nav';
import { fetchWeather } from './weather';
import { startDemoGps, startGps } from './gps';
import { attachScrollbar } from './scrollbar';
import { hasAgreed, saveAgreement } from './license';
import { createReporter, reportWanted, sendReport } from './report';
import { LANGUAGE_NAMES, labelsFor } from './i18n';
import type { Settings } from './settings';
import { loadSettings, parseQuery, saveSettings, showInUrl } from './settings';
import type { Model } from './view';
import { applyLabels, el, fitIfResized, fitLabels, fitWindow, render } from './view';

const GPS_INTERVAL_MS = 5000;
const GPS_STALE_MS = 30000;
const MAX_HEADING_MISSES = 3; // one or two can be a sharp turn
const DATA_INTERVAL_S = 60;
const PARKED_INTERVAL_S = 600; // saves API calls while the car is not moving
const ERROR_INTERVAL_S = 60;
const RATE_LIMIT_INTERVAL_S = 300;
const PARKED_MI = 0.1;
const DATA_STALE_MS = 30 * 60000;
const TWILIGHT_MS = 15 * 60000;
const TAP_DELAY_MS = 800;

let settings = loadSettings();
const query = parseQuery(location.search);
const demo = query.demo === '1';
const reporting = !demo && reportWanted(navigator.userAgent, query);
const report = createReporter(reporting, sendReport);

const model: Model = {
  gps: 'waiting',
  speed: null,
  course: null,
  wind: null,
  elevFt: null,
  grade: null,
  windError: false,
  elevError: false,
  night: false,
};

let fix: Fix | null = null;
let fixReceived = 0;
let headingMisses = 0; // times in a row that the car's heading disagreed with its movement
let sample: ElevationSample | null = null;
let sunrise: number | null = null;
let sunset: number | null = null;
let fetching = false;
let nextFetchAt = 0;
let lastFetchFix: Fix | null = null;
let windReceived = 0;
let elevReceived = 0;

function onFix(next: Fix): void {
  if (fix && next.time <= fix.time) return; // repeat of a cached position
  const motion = fix ? bestMotion(fix, next, model.course === null ? NaN : model.course) : null;
  model.speed = motion ? motion.speed : null;
  if (motion && isFinite(motion.course)) model.course = motion.course;
  const heading = parkedHeading(next);
  if (heading !== null) {
    if (motion && motion.speed >= MIN_HEADING_MPH) headingMisses = motion.course === heading ? 0 : headingMisses + 1;
    else if (headingMisses < MAX_HEADING_MISSES && (model.course === null || (motion && motion.speed === 0))) model.course = heading;
  }
  fix = next;
  fixReceived = Date.now();
  model.gps = 'ok';
  // Driving off again: do not wait out the long parked interval.
  if (lastFetchFix && distanceMiles(lastFetchFix, next) > PARKED_MI) {
    nextFetchAt = Math.min(nextFetchAt, Date.now() + DATA_INTERVAL_S * 1000);
  }
  update();
}

function onGpsError(error: 'denied' | 'unavailable'): void {
  // One missed fix is normal, so keep showing the last one until it is stale.
  if (fix && Date.now() - fixReceived < GPS_STALE_MS) return;
  model.gps = error === 'denied' ? 'denied' : 'error';
  update();
}

function requestData(at: Fix): void {
  fetching = true;
  const moved = !lastFetchFix || distanceMiles(lastFetchFix, at) > PARKED_MI;
  fetchWeather(at.lat, at.lon, (weather, status) => {
    report('wind', weather ? 'ok' : 'failed-' + status);
    fetching = false;
    const now = Date.now();
    let wait = ERROR_INTERVAL_S;
    model.windError = !weather;
    model.elevError = !weather || weather.elevFt === null;
    if (weather) {
      wait = moved ? DATA_INTERVAL_S : PARKED_INTERVAL_S;
      lastFetchFix = at;
      model.wind = { from: weather.windFrom, speed: weather.windSpeed };
      windReceived = now;
      sunrise = weather.sunrise;
      sunset = weather.sunset;
      if (weather.elevFt !== null) {
        const next: ElevationSample = { lat: at.lat, lon: at.lon, time: at.time, elevFt: weather.elevFt };
        model.grade = sample ? computeGrade(sample, next) : null;
        model.elevFt = weather.elevFt;
        elevReceived = now;
        sample = next;
      }
    } else if (status === 429) {
      wait = RATE_LIMIT_INTERVAL_S;
    }
    if (model.elevError) model.grade = null;
    nextFetchAt = now + wait * 1000;
    update();
  });
}

function isNight(now: number): boolean {
  if (settings.mode !== 1) return settings.mode === 3;
  if (sunrise === null || sunset === null || sunset <= sunrise) return false;
  return now < sunrise - TWILIGHT_MS || now > sunset + TWILIGHT_MS;
}

function update(): void {
  const now = Date.now();
  if (fix && now - fixReceived > GPS_STALE_MS) {
    if (model.gps === 'ok') model.gps = 'error';
    model.speed = null;
    model.grade = null;
  }
  if (now - windReceived > DATA_STALE_MS) model.wind = null;
  if (now - elevReceived > DATA_STALE_MS) model.elevFt = null;
  model.night = isNight(now);
  render(model, settings);
}

function tick(): void {
  fitIfResized();
  if (fix && model.gps === 'ok' && !fetching && Date.now() >= nextFetchAt) requestData(fix);
  update();
}

let draft: Settings = settings; // choices made in the open settings panel

/** What can be chosen for each setting, in the order of the setting's numbers (from 1). */
function choices(key: keyof Settings): string[] {
  const labels = labelsFor(settings.lang);
  if (key === 'lang') return LANGUAGE_NAMES;
  return key === 'units' ? [labels.imperial, labels.metric] : [labels.auto, labels.day, labels.night];
}

function showDraft(): void {
  el('setLang').textContent = choices('lang')[draft.lang - 1];
  el('setUnits').textContent = choices('units')[draft.units - 1];
  el('setMode').textContent = choices('mode')[draft.mode - 1];
}

function openSettings(): void {
  draft = { lang: settings.lang, units: settings.units, mode: settings.mode };
  showDraft();
  el('settings').className = 'overlay open';
}

let dialogChanged = 0; // when the settings and a list last changed places

/** Lists the choices for one setting. Tapping one selects it; Close goes back to the settings. */
function openPicker(key: keyof Settings, title: string): void {
  const list = el('pickerList');
  el('pickerTitle').textContent = title.replace(/\s*[:：]$/, '');
  list.textContent = '';
  choices(key).forEach((name, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    if (draft[key] === i + 1) button.className = 'chosen';
    button.addEventListener('click', () => {
      draft[key] = i + 1;
      showDraft();
      for (let j = 0; j < list.children.length; j++) list.children[j].className = j === i ? 'chosen' : '';
    });
    list.appendChild(button);
  });
  el('settings').className = 'overlay';
  el('picker').className = 'overlay open';
  dialogChanged = Date.now();
}

/** Each dialog appears under the finger: a double tap on "Language" used to choose French, and one
 *  on the list's Close would open a link in the settings. */
function ignoreEarlyTap(event: Event): void {
  if (Math.abs(Date.now() - dialogChanged) >= TAP_DELAY_MS) return;
  event.preventDefault();
  event.stopPropagation();
}

function closePicker(): void {
  el('picker').className = 'overlay';
  el('settings').className = 'overlay open';
  dialogChanged = Date.now();
}

/** Some languages have their own font, which the browser fetches only when it is first used. */
function fitWhenFontsLoad(): void {
  if (document.fonts) document.fonts.ready.then(fitLabels);
  else setTimeout(fitLabels, 3000);
}

function closeSettings(): void {
  settings = draft;
  saveSettings(settings);
  el('settings').className = 'overlay';
  applyLabels(settings);
  fitWhenFontsLoad();
  update();
}

let updateLicenseBar: () => void;

/** Shows the license over whatever is open, so that the user never leaves the app. */
function openLicense(event: Event): void {
  event.preventDefault();
  const body = el('licenseBody');
  el('licenseText').className = 'overlay open';
  body.scrollTop = 0;
  body.focus();
  updateLicenseBar();
  if (body.textContent) return;
  body.textContent = '...';
  const show = (value: string) => {
    body.textContent = value;
    updateLicenseBar();
  };
  const failed = () => show('https://www.gnu.org/licenses/agpl-3.0.txt');
  const request = new XMLHttpRequest();
  request.onload = () => (request.status === 200 ? show(request.responseText) : failed());
  request.onerror = failed;
  request.open('GET', './license.txt', true);
  request.send();
}

function closeLicense(): void {
  el('licenseText').className = 'overlay';
  // Try again next time if the text did not load.
  if ((el('licenseBody').textContent || '').length < 1000) el('licenseBody').textContent = '';
}

function start(): void {
  // Browsers only give out the location on secure pages.
  if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    location.replace('https:' + location.href.substring(5));
    return;
  }
  fitWindow();
  window.addEventListener('resize', fitWindow);
  applyLabels(settings);
  // Measure again once the web font has replaced the fallback font.
  window.addEventListener('load', fitLabels);
  fitWhenFontsLoad();
  el('openSettings').addEventListener('click', openSettings);
  el('closeSettings').addEventListener('click', closeSettings);
  el('setLang').addEventListener('click', () => openPicker('lang', labelsFor(settings.lang).language));
  el('setUnits').addEventListener('click', () => openPicker('units', labelsFor(settings.lang).units));
  el('setMode').addEventListener('click', () => openPicker('mode', labelsFor(settings.lang).display));
  el('picker').addEventListener('click', ignoreEarlyTap, true);
  el('settings').addEventListener('click', ignoreEarlyTap, true);
  el('closePicker').addEventListener('click', closePicker);
  updateLicenseBar = attachScrollbar(el('licenseBody'), el('licenseBar'), el('licenseThumb'));
  el('closeLicense').addEventListener('click', closeLicense);
  const links = document.querySelectorAll('.showLicense');
  for (let i = 0; i < links.length; i++) links[i].addEventListener('click', openLicense);
  if (!demo) showInUrl(settings);
  update();
  if (hasAgreed()) {
    run();
    return;
  }
  // Nothing asks for the car's location until the user has agreed.
  let agreed = false;
  if (reporting) el('reportNote').className = '';
  el('license').className = 'overlay open';
  el('agree').addEventListener('click', () => {
    if (agreed) return;
    agreed = true;
    saveAgreement();
    el('license').className = 'overlay';
    run();
  });
}

function run(): void {
  if (demo) startDemoGps(GPS_INTERVAL_MS, onFix);
  else startGps(GPS_INTERVAL_MS, onFix, onGpsError, (result) => report('gps', result));
  tick();
  setInterval(tick, 1000);
  report('app', 'started&size=' + window.innerWidth + 'x' + window.innerHeight);
}

start();
