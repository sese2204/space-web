// Heliocentric ecliptic longitudes from mean Keplerian elements at J2000.
// Light enough for the first screen; the time travel mode uses the full
// ephemeris. Between 1900 and 2100 the two agree to within about one degree.
// [semi-major axis AU, eccentricity, longitude of perihelion, mean longitude, degrees per century]
const elements = {
  mercury: [0.3871, 0.20564, 77.457, 252.2503, 149472.6741],
  venus: [0.7233, 0.00678, 131.602, 181.9791, 58517.8154],
  earth: [1, 0.01671, 102.938, 100.4646, 35999.3724],
  mars: [1.5237, 0.09339, -23.944, -4.5534, 19140.3027],
  jupiter: [5.2029, 0.04839, 14.728, 34.3964, 3034.7461],
  saturn: [9.5367, 0.05386, 92.599, 49.9542, 1222.4936],
  uranus: [19.1892, 0.04726, 170.954, 313.2381, 428.482],
  neptune: [30.0699, 0.00859, 44.965, -55.12, 218.4595],
  pluto: [39.4821, 0.24883, 224.069, 238.9290, 145.2078],
};
const rad = Math.PI / 180;

export function longitude(name, ms) {
  const [, e, perihelion, mean, rate] = elements[name];
  const centuries = (ms - Date.UTC(2000, 0, 1, 12)) / 3155760000000;
  const M = (((mean + rate * centuries - perihelion) % 360) + 360) % 360 * rad;
  let E = M;
  for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const anomaly = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  return anomaly + perihelion * rad;
}

// A unit circle whose glow trails behind the planet sitting at +X. Rotate the
// parent about +Y by the longitude; planets then travel anticlockwise.
export function orbitTrail(T, color = 0x9cc8ff) {
  const steps = 256,
    points = [],
    colors = [],
    tint = new T.Color(color);
  for (let i = 0; i <= steps; i++) {
    const behind = i / steps,
      a = -behind * Math.PI * 2;
    points.push(Math.cos(a), 0, -Math.sin(a));
    const glow = 0.2 + 0.95 * Math.exp(-behind * 5);
    colors.push(tint.r * glow, tint.g * glow, tint.b * glow);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return new T.Line(
    geo,
    new T.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
}
