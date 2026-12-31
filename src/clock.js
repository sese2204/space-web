// Dates, orbits and eclipses. No rendering here, so Node can test all of it.
import { Body, Equator, GeoVector, HelioVector, Horizon, MoonPhase, NextGlobalSolarEclipse, NextLunarEclipse, Observer,
  RotateVector, Rotation_EQJ_ECL, Rotation_EQJ_EQD, SearchGlobalSolarEclipse,
  SearchLocalSolarEclipse, SearchLunarEclipse, SiderealTime } from './vendor/astronomy.mjs';

export const DAY = 86400000;
export const KST = 9 * 3600000;
/** 1900 up to the last moment of 2100 in Korea. */
export const RANGE = [Date.UTC(1900, 0, 1), Date.UTC(2101, 0, 1) - KST - 1];
/** Midnight in Korea at the start of the day holding this moment. */
export const dayStart = (ms) => Math.floor((ms + KST) / DAY) * DAY - KST;
/** Noon in Korea on a yyyy-mm-dd date, or NaN when the calendar has no such day. */
export function noon(value) {
  const at = Date.parse(value + 'T03:00:00Z');
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value ? at : NaN;
}
const AU = 149597870.7;
const rotation = Rotation_EQJ_ECL();
const typeName = { total: '개기', partial: '부분', annular: '금환', penumbral: '반영' };
const deg = Math.PI / 180;
const SUNRISE = -0.833; // degrees, with the air bending its light over the horizon

export const seoul = { name: '서울', lat: 37.57, lon: 126.98 };
/** The next total solar eclipse on the Korean peninsula, seen from its southern edge. */
export const homecoming = {
  peak: Date.UTC(2035, 8, 2, 0, 48, 13),
  place: { name: '강원 고성', lat: 38.6, lon: 128.36 },
};

/** Heliocentric ecliptic longitude (radians) and distance (AU). */
export function position(name, ms) {
  const { x, y, z } = RotateVector(rotation, HelioVector(name, new Date(ms)));
  return { longitude: Math.atan2(y, x), radius: Math.hypot(x, y, z) };
}
/** Angle from the sun to the moon as seen from Earth, in radians. */
export const moonAngle = (ms) => MoonPhase(new Date(ms)) * deg;

const describe = (e, lunar) => ({
  lunar, kind: e.kind, label: typeName[e.kind] + (lunar ? '월식' : '일식'), peak: e.peak.date.getTime(),
  lat: e.latitude, lon: e.longitude, half: e.sd_penum,
});
/** The first solar and lunar eclipse anywhere on Earth from this moment on. */
export function eclipses(ms) {
  // Search from before the syzygy since greatest eclipse can precede or
  // follow the phase time by several minutes.
  const date = new Date(ms - DAY);
  return [[SearchGlobalSolarEclipse, NextGlobalSolarEclipse], [SearchLunarEclipse, NextLunarEclipse]].map(([search, next], i) => {
    let found = search(date);
    while (found.peak.date.getTime() < ms) found = next(found.peak);
    return describe(found, !!i);
  });
}

const observer = ({ lat, lon }) => new Observer(lat, lon, 20);
const MINUTE = 60000;
/** How long before and after its deepest moment the moon first and last touches
 * the sun, in whole minutes. The two sides are seldom equally long. */
function contacts(peak, place) {
  const [before, after] = [-1, 1].map((way) => {
    let n = 1;
    while (n < 240 && solarView(peak + way * n * MINUTE, place).covered) n++;
    return n * MINUTE;
  });
  return { before, after };
}
/** How one place sees a solar eclipse near this moment, or null if it does not. */
export function localEclipse(peak, place) {
  const found = SearchLocalSolarEclipse(new Date(peak - DAY), observer(place));
  const at = found.peak.time.date.getTime();
  if (Math.abs(at - peak) > DAY / 2) {
    // The search passes over an eclipse that begins and ends in the dark, as
    // near a pole in winter, where the sun only grazes the horizon at its height.
    const { covered, altitude } = solarView(peak, place);
    return covered && altitude > SUNRISE ? { kind: covered === 1 ? 'total' : 'partial', peak, covered, altitude, total: 0, ...contacts(peak, place) } : null;
  }
  if (found.peak.altitude < 0) return null;
  const total = found.kind === 'total' ? (found.total_end.time.date - found.total_begin.time.date) / 2 : 0;
  return { kind: found.kind, peak: at, covered: found.obscuration, altitude: found.peak.altitude, total, ...contacts(at, place) };
}
/** Milliseconds from the deepest moment at u (-1..1) of the way through a solar
 * eclipse lasting `half` on this side of it. Time slows in the middle, and again
 * as totality (`total` long on either side) begins and ends, where the last
 * light goes within seconds. */
export function solarPace(u, total, half) {
  const a = Math.abs(u);
  if (!total) return Math.sign(u) * a ** 2.5 * half;
  const edge = 0.26,
    slow = Math.min(120000, total / edge / 2),
    x = a - edge,
    rest = x < 0 ? (total - slow * edge) * (x / edge) ** 3 : (half - total - slow * (1 - edge)) * (x / (1 - edge)) ** 2.5;
  return Math.sign(u) * (total + slow * x + rest);
}
/** The next solar eclipse that Seoul can see at its greatest. */
export function nextOver(place, ms) {
  // As above, the new moon can come shortly before the greatest eclipse.
  let from = ms - DAY;
  for (let i = 0; i < 40; i++) {
    const found = SearchLocalSolarEclipse(new Date(from), observer(place));
    const peak = found.peak.time.date.getTime();
    if (peak >= ms && found.peak.altitude > 0) return { lunar: false, kind: found.kind, label: typeName[found.kind] + '일식', peak, covered: found.obscuration };
    from = peak + DAY;
  }
}

/** The next lunar eclipse that visibly darkens the moon. */
export function nextUmbral(ms) {
  let found = SearchLunarEclipse(new Date(ms - DAY));
  while (found.kind === 'penumbral' || found.peak.date.getTime() < ms) found = NextLunarEclipse(found.peak);
  return describe(found, true);
}

const rank = (e) => (e.past ? 3 : e.kind === 'penumbral' ? 2 : e.star ? 0 : 1);
/** Eclipses worth visiting from this day on. One earlier the same day still
 * counts, and the Goseong eclipse stays on the list after it has passed. */
export function sightings(ms) {
  const from = dayStart(ms),
    list = eclipses(from),
    past = homecoming.peak < from,
    goseong = (e) => Math.abs(e.peak - homecoming.peak) < DAY;
  // Goseong has a card of its own, so the other cards look past it.
  if (goseong(list[0])) list[0] = eclipses(homecoming.peak + DAY)[0];
  let over = nextOver(seoul, from);
  if (over && goseong(over)) over = nextOver(seoul, homecoming.peak + DAY);
  if (list[1].kind === 'penumbral') list.push(nextUmbral(from));
  if (over) {
    const same = list.find((e) => !e.lunar && Math.abs(e.peak - over.peak) < DAY);
    if (same) same.note = '서울에서도 보임';
    else list.push({ ...over, note: '서울에서 보임' });
  }
  const star = { lunar: false, kind: 'total', label: '개기일식', peak: homecoming.peak, star: true, past, note: past ? '강원 고성 다시 보기' : '강원 고성에서 보임' };
  return [...list.filter((e) => e.peak <= RANGE[1]), star].sort((a, b) => rank(a) - rank(b) || a.peak - b.peak);
}

/** Where a yyyymmdd link leads, with a line to show when it is not that day. */
export function dateLink(text, now) {
  if (!/^\d{8}$/.test(text)) return { ms: now, notice: '' };
  const parts = [text.slice(0, 4), text.slice(4, 6), text.slice(6)],
    asked = +parts[0] + '년 ' + +parts[1] + '월 ' + +parts[2] + '일',
    at = noon(parts.join('-'));
  if (Number.isNaN(at)) return { ms: now, notice: '링크의 ' + asked + '은 없는 날짜라 오늘로 열었습니다.' };
  if (at < RANGE[0]) return { ms: RANGE[0], notice: asked + '은 갈 수 없어 1900년 1월 1일로 열었습니다.' };
  if (at > RANGE[1]) return { ms: noon('2100-12-31'), notice: asked + '은 갈 수 없어 2100년 12월 31일로 열었습니다.' };
  return { ms: at, notice: '' };
}

/** The point on Earth nearest the axis of the moon's shadow. */
export function shadowPoint(ms) {
  const date = new Date(ms),
    turn = Rotation_EQJ_EQD(date);
  const [m, s] = [Body.Moon, Body.Sun].map((b) => RotateVector(turn, GeoVector(b, date, true)));
  const d = [m.x - s.x, m.y - s.y, m.z - s.z],
    size = Math.hypot(...d),
    axis = d.map((v) => v / size),
    along = m.x * axis[0] + m.y * axis[1] + m.z * axis[2];
  let p = [m.x - along * axis[0], m.y - along * axis[1], m.z - along * axis[2]];
  // Step back towards the sun when the axis passes through the globe.
  const miss = Math.hypot(...p),
    earth = 6371 / AU;
  if (miss < earth) p = p.map((v, i) => v - axis[i] * Math.sqrt(earth * earth - miss * miss));
  const lon = Math.atan2(p[1], p[0]) / deg - SiderealTime(date) * 15;
  return { lat: Math.asin(p[2] / Math.hypot(...p)) / deg, lon: ((((lon + 180) % 360) + 360) % 360) - 180 };
}

/** Share of a unit disc hidden by a disc of radius k whose centre is d away. */
export function hidden(d, k) {
  if (d >= 1 + k) return 0;
  if (d <= Math.abs(1 - k)) return k >= 1 ? 1 : k * k;
  const a = Math.acos((d * d + 1 - k * k) / (2 * d)),
    b = Math.acos((d * d + k * k - 1) / (2 * d * k));
  return (a - Math.sin(2 * a) / 2 + k * k * (b - Math.sin(2 * b) / 2)) / Math.PI;
}
/** The moon beside the sun from one place: offset in solar radii, right and up. */
export function solarView(ms, place) {
  const date = new Date(ms),
    from = observer(place);
  const [sun, moon] = [[Body.Sun, 695700], [Body.Moon, 1737.4]].map(([body, km]) => {
    const { ra, dec, dist } = Equator(body, date, from, true, true);
    return { ...Horizon(date, from, ra, dec), size: Math.asin(km / (dist * AU)) / deg };
  });
  const turn = ((moon.azimuth - sun.azimuth + 540) % 360) - 180;
  const x = (turn * Math.cos(sun.altitude * deg)) / sun.size,
    y = (moon.altitude - sun.altitude) / sun.size,
    ratio = moon.size / sun.size;
  return { x, y, ratio, altitude: sun.altitude, covered: hidden(Math.hypot(x, y), ratio) };
}

/** Earth's shadow beside the moon, in lunar radii with north up and east left. */
export function lunarView(ms) {
  const date = new Date(ms),
    turn = Rotation_EQJ_EQD(date);
  const [m, s] = [Body.Moon, Body.Sun].map((b) => RotateVector(turn, GeoVector(b, date, true)));
  const dm = Math.hypot(m.x, m.y, m.z),
    ds = Math.hypot(s.x, s.y, s.z);
  const angles = (v, d) => [Math.atan2(v.y, v.x), Math.asin(v.z / d)];
  const [ra, dec] = angles(m, dm),
    [away, down] = angles({ x: -s.x, y: -s.y, z: -s.z }, ds);
  const size = Math.asin(1737.4 / (dm * AU));
  const parallax = Math.asin(6378.1 / (dm * AU)) + Math.asin(6378.1 / (ds * AU)),
    sun = Math.asin(695700 / (ds * AU));
  const across = Math.atan2(Math.sin(away - ra), Math.cos(away - ra)) * Math.cos(dec);
  const from = observer(seoul),
    here = Equator(Body.Moon, date, from, true, true);
  return {
    x: -across / size,
    y: (down - dec) / size,
    umbra: (1.02 * (parallax - sun)) / size, // enlarged by Earth's atmosphere
    penumbra: (1.02 * (parallax + sun)) / size,
    altitude: Horizon(date, from, here.ra, here.dec).altitude,
  };
}
