// Dates, orbits and eclipses. No rendering here, so Node can test all of it.
import { Body, Equator, GeoVector, HelioVector, Horizon, MoonPhase, NextGlobalSolarEclipse, NextLunarEclipse, Observer,
  RotateVector, Rotation_EQJ_ECL, Rotation_EQJ_EQD, SearchGlobalSolarEclipse,
  SearchLocalSolarEclipse, SearchLunarEclipse, SiderealTime } from './vendor/astronomy.mjs';

export const DAY = 86400000;
export const RANGE = [Date.UTC(1900, 0, 1), Date.UTC(2100, 11, 31)];
const AU = 149597870.7;
const rotation = Rotation_EQJ_ECL();
const typeName = { total: '개기', partial: '부분', annular: '금환', penumbral: '반영' };
const deg = Math.PI / 180;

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
/** How one place sees a solar eclipse near this moment, or null if it does not. */
export function localEclipse(peak, place) {
  const found = SearchLocalSolarEclipse(new Date(peak - DAY), observer(place));
  const at = found.peak.time.date.getTime();
  if (Math.abs(at - peak) > DAY / 2 || found.peak.altitude < 0) return null;
  return { kind: found.kind, peak: at, covered: found.obscuration, altitude: found.peak.altitude };
}
/** The next solar eclipse that Seoul can see at its greatest. */
export function nextOver(place, ms) {
  let from = ms;
  for (let i = 0; i < 40; i++) {
    const found = SearchLocalSolarEclipse(new Date(from), observer(place));
    const peak = found.peak.time.date.getTime();
    if (peak >= ms && found.peak.altitude > 0) return { lunar: false, kind: found.kind, label: typeName[found.kind] + '일식', peak, covered: found.obscuration };
    from = peak + DAY;
  }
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
