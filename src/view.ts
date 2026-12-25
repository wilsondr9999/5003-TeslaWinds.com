import type { Grade } from './nav';
import { formatBearing, windComponents } from './nav';
import type { Labels } from './i18n';
import { htmlLang, labelsFor } from './i18n';
import type { Settings } from './settings';

declare const __APP_VERSION__: string;

export type GpsState = 'ok' | 'waiting' | 'error' | 'denied';

/** Everything on screen. null means "not known", and is shown as dashes. */
export interface Model {
  gps: GpsState;
  speed: number | null; // mph
  course: number | null;
  wind: { from: number; speed: number } | null; // mph
  elevFt: number | null;
  grade: Grade | null;
  windError: boolean;
  elevError: boolean;
  night: boolean;
}

const BASE_W = 1200;
const BASE_H = 640;
// For windows taller than wide
const TALL_W = 900;
const TALL_H = 1060;
const CORNER_H = 50;
const MAX_BOOST = 1.25;
// Base sizes in rem; keep in step with style.css
const HEAD_H = 4.6;
const HEAD_REM = 1.375;
const ROW_H = 3;
const ROW_REM = 1.25;
const VALUE_REM = 2.25;
const FOOT_H = 2.6;
const FOOT_REM = 0.8;
// Sizes in drawing units
const LABEL_PX = 20;
const SIDE_W = 140; // space beside the car in the wind drawing

export function el(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error('Missing element: ' + id);
  return node;
}

function text(id: string, value: string): void {
  const node = el(id);
  if (node.textContent !== value) node.textContent = value;
}

function show(id: string, visible: boolean): void {
  el(id).style.visibility = visible ? 'visible' : 'hidden';
}

function transform(id: string, value: string): void {
  el(id).setAttribute('transform', value);
}

function setAll(attr: string, key: string, value: string): void {
  const nodes = document.querySelectorAll('[' + attr + '="' + key + '"]');
  for (let i = 0; i < nodes.length; i++) nodes[i].textContent = value;
}

let boost = 1;
let fitted = ''; // window size at the last fit

function windowSize(): string {
  return window.innerWidth + 'x' + window.innerHeight;
}

/** Scales the text to the window. Spare height goes to the bottom first, because the
 *  bottom corners of the original Model S browser cannot be seen, then to larger text.
 *  Tall windows have their own layout, and their corners can be seen. */
export function fitWindow(): void {
  const w = window.innerWidth || BASE_W;
  const h = window.innerHeight || BASE_H;
  const tall = h > w;
  const baseH = tall ? TALL_H : BASE_H;
  const scale = Math.min(w / (tall ? TALL_W : BASE_W), h / baseH);
  const corner = tall ? 0 : Math.min(h - baseH * scale, CORNER_H * scale);
  fitted = windowSize();
  el('app').className = tall ? 'tall' : '';
  document.documentElement.style.fontSize = 16 * scale + 'px';
  el('app').style.bottom = corner + 'px';
  boost = Math.max(1, Math.min(MAX_BOOST, (h - corner) / (baseH * scale)));
  fitLabels();
}

/** For browsers that do not say when the size changes. MCU1 has started the app at size 0x0. */
export function fitIfResized(): void {
  if (windowSize() !== fitted) fitWindow();
}

function all(selector: string): HTMLElement[] {
  return Array.prototype.slice.call(document.querySelectorAll(selector));
}

function setBox(node: HTMLElement, height: number, fontSize: number): void {
  node.style.height = height + 'rem';
  node.style.fontSize = fontSize + 'rem';
}

/** Swaps in the longest text while measuring, so that sizes never change while driving. */
function withWidest<T>(node: HTMLElement, widest: string, measure: () => T): T {
  const shown = node.textContent;
  node.textContent = widest;
  const result = measure();
  node.textContent = shown;
  return result;
}

function contentWidth(node: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(node);
  return range.getBoundingClientRect().width;
}

/** Enlarges text by up to "boost" where it fits, and shrinks labels that are too long for
 *  their space, which happens in some languages. */
export function fitLabels(): void {
  // Headings and the values under them
  const heads = all('.head');
  heads.forEach((h) => setBox(h, HEAD_H, HEAD_REM));
  const windHead = heads[0];
  const windW = withWidest(el('windDir'), '000\u00a0/\u00a0WNW', () =>
    withWidest(el('windSpeed'), '000.0', () => contentWidth(windHead.lastElementChild as HTMLElement)),
  );
  const headBoost = Math.max(1, Math.min(boost, windHead.clientWidth / windW));
  heads.forEach((h) => {
    setBox(h, HEAD_H * boost, HEAD_REM * headBoost);
    (h.firstElementChild as HTMLElement).style.fontSize = HEAD_REM * boost + 'rem';
  });

  // Speed, grade and rate rows. All values share one size; the two labels in a pane share one.
  const rows = all('.row').map((row) => {
    const value = row.querySelector('b') as HTMLElement;
    setBox(row, ROW_H, ROW_REM);
    value.style.fontSize = VALUE_REM + 'rem';
    return withWidest(value, value.getAttribute('data-widest') || '', () => {
      const valueW = value.getBoundingClientRect().width;
      return { row, value, valueW, labelW: contentWidth(row) - valueW, space: row.clientWidth };
    });
  });
  let rowBoost = boost;
  rows.forEach((r) => (rowBoost = Math.min(rowBoost, r.space / (r.valueW + r.labelW))));
  rowBoost = Math.max(1, rowBoost);
  rows.forEach((r) => {
    let ratio = 1;
    rows.forEach((o) => {
      if (o.row.parentNode === r.row.parentNode) {
        ratio = Math.min(ratio, (o.space - o.valueW * rowBoost) / (o.labelW * rowBoost));
      }
    });
    setBox(r.row, ROW_H * rowBoost, ROW_REM * rowBoost * ratio);
    r.row.style.lineHeight = ROW_H * rowBoost + 'rem';
    r.value.style.fontSize = VALUE_REM * rowBoost + 'rem';
  });

  const foot = document.querySelector('.foot') as HTMLElement;
  setBox(foot, FOOT_H * boost, FOOT_REM * boost);
  foot.style.lineHeight = (FOOT_H / 2) * boost + 'rem';

  // Labels in the drawings
  const grow = ' scale(' + boost + ')';
  transform('textLeft', 'translate(318,190)' + grow);
  transform('textRight', 'translate(82,190)' + grow);
  transform('textHead', 'translate(200,345)' + grow);
  transform('textTail', 'translate(200,' + (62 - 60 * (boost - 1)) + ')' + grow);
  el('attitude').style.fontSize = LABEL_PX * boost + 'px';
  all('.side').forEach((side) => {
    const lines = side.querySelectorAll<SVGTextElement>('[data-label]');
    let size = LABEL_PX;
    for (let j = 0; j < lines.length; j++) {
      lines[j].style.fontSize = LABEL_PX + 'px';
      size = Math.min(size, (LABEL_PX * SIDE_W) / boost / (lines[j].getComputedTextLength() || 1));
    }
    for (let j = 0; j < lines.length; j++) lines[j].style.fontSize = size + 'px';
  });
}

export function applyLabels(s: Settings): void {
  const labels = labelsFor(s.lang);
  document.documentElement.lang = htmlLang(s.lang);
  (Object.keys(labels) as (keyof Labels)[]).forEach((k) => setAll('data-label', k, labels[k]));
  const metric = s.units === 2;
  setAll('data-unit', 'speed', metric ? labels.kmh : labels.mph);
  setAll('data-unit', 'elevation', metric ? 'm' : 'ft');
  setAll('data-unit', 'rate', metric ? 'm/min' : 'ft/min');
  text('lowSpeed2', labels.lowSpeed2 + (metric ? '48 ' + labels.kmh : '30 ' + labels.mph));
  text('version', 'v' + __APP_VERSION__);
  text('licenseVersion', 'v' + __APP_VERSION__);
  fitLabels();
}

/** Full size at 15 mph and above, shrinking to 30% as the wind drops. */
function arrowScale(speed: number): number {
  return 0.3 + 0.7 * Math.min(1, Math.abs(speed) / 15);
}

function drawArrow(arrow: string, label: string, value: string, place: string, speed: number, shown: string): void {
  const visible = speed >= 1;
  show(arrow, visible);
  show(label, visible);
  if (!visible) return;
  transform(arrow, place + ' scale(' + arrowScale(speed).toFixed(3) + ')');
  text(value, shown);
}

function drawIncline(grade: Grade | null, labels: Labels): void {
  const g = grade ? grade.percent : 0;
  // Exaggerated four times, with the first 1% treated as level.
  let angle = 0;
  if (g > 1) angle = Math.min(20, (g - 1) * 4);
  if (g < -1) angle = Math.max(-20, (g + 1) * 4);
  const rise = 160 * Math.tan((angle * Math.PI) / 180);
  const base = 195 + Math.abs(rise);
  const incline = el('incline');
  incline.setAttribute(
    'points',
    ['40,' + (190 - rise), '360,' + (190 + rise), '360,' + base, '40,' + base].join(' '),
  );
  incline.setAttribute('fill', angle > 0 ? 'url(#gClimb)' : angle < 0 ? 'url(#gDescend)' : '#808080');
  transform('sideCar', 'rotate(' + angle.toFixed(2) + ' 200 190)');
  text('attitude', angle > 0 ? labels.climbing : labels.descending);
  show('attitude', angle !== 0);
}

export function render(m: Model, s: Settings): void {
  const labels = labelsFor(s.lang);
  const metric = s.units === 2;
  const speed = (mph: number) => (mph * (metric ? 1.60934 : 1)).toFixed(1);
  // Feet to the nearest 10, meters to the nearest 1. The "+ 0" turns -0 into 0.
  const height = (ft: number) => String((metric ? Math.round(ft * 0.3048) : Math.round(ft / 10) * 10) + 0);

  el('dim').style.opacity = m.night ? '0.5' : '0';

  // Course and speed
  text('course', m.course === null ? '---' : formatBearing(m.course));
  text('groundSpeed', m.speed === null ? '-.-' : speed(m.speed));
  const course = m.course === null ? 0 : m.course;
  transform('rose', 'rotate(' + (-course).toFixed(1) + ' 200 216)');
  show('gpsMessage', m.gps !== 'ok');
  text('gpsText', m.gps === 'denied' ? labels.gpsDenied : m.gps === 'error' ? labels.gpsError : labels.gpsWaiting);

  // Wind
  text('windDir', m.wind ? formatBearing(m.wind.from) : '---');
  text('windSpeed', m.wind ? speed(m.wind.speed) : '-.-');
  show('windError', m.windError);
  show('windMark', !!m.wind && m.wind.speed >= 1);
  if (m.wind) transform('windMark', 'rotate(' + (m.wind.from - course).toFixed(1) + ' 200 216)');

  // Wind relative to the car means nothing until the car's course is known.
  let cross = 0;
  let tail = 0;
  if (m.wind && m.course !== null) {
    const c = windComponents(m.wind.from, m.wind.speed, m.course);
    cross = c.cross;
    tail = c.tail;
  }
  text('airSpeed', m.wind && m.speed !== null && m.course !== null ? speed(m.speed - tail) : '-.-');
  drawArrow('arrowLeft', 'textLeft', 'crossLeft', 'translate(147,225)', cross, speed(cross));
  drawArrow('arrowRight', 'textRight', 'crossRight', 'translate(253,225) rotate(180)', -cross, speed(-cross));
  drawArrow('arrowHead', 'textHead', 'headwind', 'translate(200,125) rotate(90)', -tail, speed(-tail));
  drawArrow('arrowTail', 'textTail', 'tailwind', 'translate(200,325) rotate(-90)', tail, speed(tail));

  // Elevation
  text('elevation', m.elevFt === null ? '---' : height(m.elevFt));
  text('grade', m.grade ? (Math.round(m.grade.percent * 10) / 10 + 0).toFixed(1) : '-.-');
  text('rate', m.grade ? height(m.grade.ftPerMin) : '---');
  show('elevError', m.elevError);
  show('lowSpeed', !m.elevError && m.elevFt !== null && !m.grade);
  drawIncline(m.grade, labels);
}
