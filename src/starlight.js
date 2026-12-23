// Facts for the birthday trip. No rendering here, so Node can test all of it.
import { Body, Equator, GeoVector, Horizon, MoonPhase, Observer } from './vendor/astronomy.mjs';
import { neighbors } from './data/neighbors.js';

const DAY = 86400000;
export const YEAR = 365.25 * DAY;
export const EARLIEST = '1905-01-01';
const seoul = new Observer(37.57, 126.98, 50);

/** 9 pm Korean time on a YYYY-MM-DD date, or null if it is not a usable birthday. */
export function birthMoment(value, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + 'T12:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) return null;
  return value < EARLIEST || ms - DAY / 2 > now ? null : ms;
}

/** The named star whose light has been travelling for the closest to one lifetime. */
export function birthStar(birth, now = Date.now()) {
  const age = Math.max(0, (now - birth) / YEAR);
  const star = neighbors.reduce((best, s) => (Math.abs(s[0] - age) < Math.abs(best[0] - age) ? s : best));
  const [distance, name, constellation, ra, dec] = star;
  const left = now - distance * YEAR;
  const next = neighbors.find((s) => s !== star && s[0] > age + 0.02);
  return {
    name,
    constellation,
    ra,
    dec,
    distance,
    left: new Date(left).getUTCFullYear(),
    ageThen: (left - birth) / YEAR,
    next: next && { name: next[1], year: new Date(birth + next[0] * YEAR).getUTCFullYear(), distance: next[0] },
  };
}

/** Picks a Korean particle by the last syllable, ignoring a bracketed alias. */
export function josa(word, closed, open) {
  const code = word.replace(/\(.*\)$/, '').trimEnd().slice(-1).charCodeAt(0) - 0xac00;
  return word + (code >= 0 && code < 11172 && code % 28 ? closed : open);
}

const phases = ['삭', '초승달', '상현달', '차오르는 달', '보름달', '기우는 달', '하현달', '그믐달'];
export function moonOn(ms) {
  const angle = MoonPhase(new Date(ms));
  // The four principal phases cover about a day either side of the event.
  const nearest = Math.round(angle / 90);
  const exact = Math.abs(angle - nearest * 90) < 9;
  const name = exact ? phases[(nearest % 4) * 2] : phases[Math.floor(angle / 90) * 2 + 1];
  return { angle, name, lit: (1 - Math.cos((angle * Math.PI) / 180)) / 2 };
}

const wanderers = [
  ['Moon', '달'],
  ['Venus', '금성'],
  ['Mars', '화성'],
  ['Jupiter', '목성'],
  ['Saturn', '토성'],
  ['Mercury', '수성'],
];
/** Moon and naked-eye planets above Seoul's horizon as local [east, up, south]. */
export function wanderersOver(ms) {
  const date = new Date(ms);
  return wanderers.flatMap(([id, label]) => {
    const { ra, dec } = Equator(Body[id], date, seoul, true, true);
    const { altitude, azimuth } = Horizon(date, seoul, ra, dec, 'normal');
    if (altitude < 2) return [];
    const up = (altitude * Math.PI) / 180,
      az = (azimuth * Math.PI) / 180;
    return [{ id, label, altitude, azimuth, at: [Math.cos(up) * Math.sin(az), Math.sin(up), -Math.cos(up) * Math.cos(az)] }];
  });
}

/** Minutes light needed to cross from Earth to a planet on that date. */
export const lightMinutes = (id, ms) => (GeoVector(Body[id], new Date(ms), true).Length() * 499.0048) / 60;

/** Days lived and distance carried around the sun by Earth. */
export function lifetime(birth, now = Date.now()) {
  const days = Math.max(0, Math.floor((now + 9 * 3600000) / DAY) - Math.floor((birth + 9 * 3600000) / DAY));
  return { days, laps: days / 365.256, km: days * DAY / 1000 * 29.78 };
}
