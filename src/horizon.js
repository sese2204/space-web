import { SiderealTime } from './vendor/astronomy.mjs';

// Equatorial catalogue to local east, up, south (Three.js looks along -Z).
export function horizontal(ra, dec, latitude, lst) {
  const rad = Math.PI / 180,
    h = (lst - ra) * 15 * rad,
    d = dec * rad,
    a = latitude * rad;
  const meridian = Math.cos(h) * Math.cos(d);
  return [
    -Math.sin(h) * Math.cos(d),
    Math.sin(a) * Math.sin(d) + Math.cos(a) * meridian,
    Math.sin(a) * meridian - Math.cos(a) * Math.sin(d),
  ];
}
export function localTime(date, lon) {
  return SiderealTime(date) + lon / 15;
}
