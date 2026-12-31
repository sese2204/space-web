// The shape of the ground: measured or generated elevations, plus a repeating
// layer of centimetre-scale relief. The same numbers feed physics and shaders.
import { cells, ground } from './terrain.js';

export const TILE = 512; // samples per side of the repeating relief
export const PERIOD = 48; // metres it covers

/**
 * Slow work is written as steps that pause every few milliseconds, so a page
 * without a worker can do it between frames. This runs them all in one go.
 */
export function finish(steps) {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

const smooth = (t) => t * t * (3 - 2 * t);
const step = (x, a, b) => smooth(Math.min(1, Math.max(0, (x - a) / (b - a))));
export function hash(x, y, k = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(k | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Value noise that repeats every `wrap` lattice steps. */
function noise(x, y, wrap, k) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j),
    m = (n) => ((n % wrap) + wrap) % wrap;
  const a = hash(m(i), m(j), k), b = hash(m(i + 1), m(j), k), c = hash(m(i), m(j + 1), k), d = hash(m(i + 1), m(j + 1), k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function layers(x, y, wrap, k, count = 5) {
  let sum = 0, a = 0.5;
  for (let o = 0; o < count; o++, a *= 0.5, x *= 2, y *= 2, wrap *= 2) sum += a * noise(x, y, wrap, k + o);
  return sum;
}
/** Broken plates: 0 in the cracks, 1 on a plate, and a number for each plate. */
function slabs(count, k) {
  const table = (o) => Float64Array.from({ length: count * count }, (_, i) => hash(i % count, Math.floor(i / count), k + o)), px = table(0), py = table(1), name = table(2);
  return (u, v) => {
    const x = u * count, y = v * count, a = Math.floor(x), b = Math.floor(y);
    let near = 9, next = 9, id = 0;
    for (let q = -1; q < 2; q++)
      for (let p = -1; p < 2; p++) {
        const c = ((b + q + count) % count) * count + ((a + p + count) % count), dx = a + p + px[c] - x, dy = (b + q + py[c] - y) * 1.3, d = Math.sqrt(dx * dx + dy * dy);
        if (d < near) (next = near), (near = d), (id = name[c]);
        else if (d < next) next = d;
      }
    return { edge: step(next - near, 0.012 * (count / 14), 0.05 * (count / 14)), id };
  };
}
/** Adds round pits to a square grid; `wrap` lets them cross the edges. */
function stamp(grid, n, pits, wrap) {
  for (const [cx, cy, r, deep, soft = 0] of pits) {
    const reach = Math.ceil(r * 2.1);
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        let x = Math.round(cx) + i, y = Math.round(cy) + j;
        if (wrap) (x = ((x % n) + n) % n), (y = ((y % n) + n) % n);
        else if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const d = Math.hypot(Math.round(cx) + i - cx, Math.round(cy) + j - cy) / r;
        const bowl = d < 1 ? d * d * 1.22 - 1 : 0.22 * Math.exp(-(d - 1) * (3.4 + soft));
        if (d < 2.1) grid[y * n + x] += bowl * deep * (d > 1.7 ? (2.1 - d) / 0.4 : 1);
      }
  }
}

/** Heights in metres of the repeating relief for one site. */
function* reliefSteps(site) {
  const tile = new Float32Array(TILE * TILE),
    rough = { mars: 0.055, moon: 0.05, mercury: 0.05, venus: 0.035 }[site], broad = slabs(14, 5), narrow = slabs(38, 8);
  for (let j = 0; j < TILE; j++) {
    yield;
    for (let i = 0; i < TILE; i++) {
      const u = i / TILE, v = j / TILE;
      let h = (layers(u * 16, v * 16, 16, 3) - 0.5) * rough * 2 + (noise(u * 256, v * 256, 256, 41) - 0.5) * 0.012;
      if (site === 'mars') {
        // Wind ripples, broken up where the ground is stony.
        const bend = layers(u * 6, v * 6, 6, 21, 3) * 9;
        const wave = Math.abs(Math.sin((u * 14 + v * 5) * Math.PI + bend));
        h += (1 - wave) ** 1.6 * 0.075 * step(layers(u * 5, v * 5, 5, 31, 3), 0.36, 0.56);
      }
      if (site === 'venus') {
        // Thin, flat slabs of several sizes, half buried in soil, as Venera 13 saw.
        const wide = broad(u, v), small = narrow(u, v);
        const buried = step(layers(u * 5, v * 5, 5, 51, 3), 0.36, 0.52), split = step(noise(u * 9, v * 9, 9, 61), 0.4, 0.6);
        const plate = wide.edge * (0.6 + 0.4 * (small.edge + (1 - small.edge) * split));
        h = h * 0.7 + (1 - buried) * plate * (0.035 + 0.055 * wide.id + 0.02 * small.id);
      }
      tile[j * TILE + i] = h;
    }
  }
  if (site === 'moon' || site === 'mercury') {
    // Most pits are old and nearly worn away; only a few still have a sharp rim.
    const pits = Array.from({ length: 330 }, (_, i) => {
      const r = 2 + 28 * hash(i, 1, 90) ** 6;
      return [hash(i, 2, 90) * TILE, hash(i, 3, 90) * TILE, r, r * 0.0125 * (0.12 + 1.3 * hash(i, 4, 90) ** 2.4)];
    });
    stamp(tile, TILE, pits, true);
  }
  return tile;
}
export const reliefTile = (site) => finish(reliefSteps(site));

/** Gradient, height and tone of the relief, for lighting every pixel. */
function* lookSteps(tile) {
  const out = new Uint8Array(TILE * TILE * 4), w = TILE - 1, unit = PERIOD / TILE;
  const at = (i, j) => tile[(j & w) * TILE + (i & w)];
  const pack = (v) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
  for (let j = 0; j < TILE; j++) {
    yield;
    for (let i = 0; i < TILE; i++) {
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * unit), dz = (at(i, j + 1) - at(i, j - 1)) / (2 * unit);
      const around = (at(i - 4, j) + at(i + 4, j) + at(i, j - 4) + at(i, j + 4)) / 4;
      // Hollows are shaded, crests catch light.
      out.set([pack(dx / 1.2), pack(dz / 1.2), pack((at(i, j) - around) * 9), Math.round(255 * (0.55 * hash(i >> 1, j >> 1, 77) + 0.45 * hash(i, j, 78)))], (j * TILE + i) * 4);
    }
  }
  return out;
}

export const FINE = 4; // finer samples along one elevation cell of invented ground
export const LEAN = 2.8; // range of slopes kept in a survey texture
const ROUGH = 256;

/** Smoothly fills in `FINE` samples per grid cell. */
function* refine(grid) {
  const n = cells + 1, m = cells * FINE + 1, half = new Float32Array(n * m), out = new Float32Array(m * m);
  const taps = (k, size) => {
    const c = Math.min(size - 1, Math.round(k / FINE)), t = k / FINE - c;
    return [Math.max(0, c - 1), c, Math.min(size - 1, c + 1), 0.5 * (0.5 - t) ** 2, 0.75 - t * t, 0.5 * (0.5 + t) ** 2];
  };
  for (let i = 0; i < m; i++) {
    yield;
    const [a, b, c, u, v, w] = taps(i, n);
    for (let j = 0; j < n; j++) half[j * m + i] = grid[j * n + a] * u + grid[j * n + b] * v + grid[j * n + c] * w;
  }
  for (let j = 0; j < m; j++) {
    yield;
    const [a, b, c, u, v, w] = taps(j, n);
    for (let i = 0; i < m; i++) out[j * m + i] = half[a * m + i] * u + half[b * m + i] * v + half[c * m + i] * w;
  }
  return out;
}
function coarse(fine) {
  const n = cells + 1, m = cells * FINE + 1;
  return Float32Array.from({ length: n * n }, (_, k) => fine[Math.floor(k / n) * FINE * m + (k % n) * FINE]);
}

// exp(-3.4 (d - 1)) in steps of 1/256: the outer slope of a rim, read millions of times.
const RIM = Float32Array.from({ length: 800 }, (_, i) => 0.22 * Math.exp(-(i / 256 - 1) * 3.4));
const TURN = 512 / (2 * Math.PI);

/** One impact: a bowl with a raised rim, crisp when young and rounded when old. */
function impact(fine, tone, m, unit, [cx, cy, r, deep, worn, rays, seed]) {
  const R = r / unit, wide = worn > 0.2 ? 1.7 : 2.3, far = rays ? 6 : wide, reach = R * far, round = R < 9;
  let bend, arms;
  if (!round) {
    // What changes around the crater: a rim that is not quite a circle, and rays.
    bend = new Float32Array(513);
    arms = new Float32Array(513);
    for (let i = 0; i < 513; i++) {
      const a = i / TURN;
      bend[i] = (1 + 0.04 * Math.sin(a * 2 + seed * 9) + 0.03 * Math.sin(a * 5 + seed * 31) * Math.sin(a * 3 + seed * 57)) / R;
      arms[i] = rays * Math.abs(Math.sin(a * 4 + seed * 20 + Math.sin(a * 2 + seed * 7) * 1.6)) ** 6 * (0.6 + 0.4 * Math.sin(a * 11 + seed * 40));
    }
  }
  for (let y = Math.max(0, Math.ceil(cy - reach)), last = Math.min(m - 1, Math.floor(cy + reach)); y <= last; y++) {
    const dy = y - cy, side = Math.sqrt(reach * reach - dy * dy);
    for (let x = Math.max(0, Math.ceil(cx - side)), end = Math.min(m - 1, cx + side), k = y * m + x; x <= end; x++, k++) {
      const dx = x - cx, turn = round ? 0 : ((Math.atan2(dy, dx) + 2 * Math.PI) * TURN) & 511;
      const d = Math.sqrt(dx * dx + dy * dy) * (round ? 1 / R : bend[turn]);
      if (d < wide) {
        const bowl = 1.22 * d * d - 1, t = d * 256, i = t | 0, rim = RIM[i] + (RIM[i + 1] - RIM[i]) * (t - i), near = Math.max(0, worn - Math.abs(bowl - rim));
        const edge = Math.min(1, (wide - d) * 2);
        fine[k] += deep * (Math.min(bowl, rim) - (near * near) / (4 * worn)) * edge * edge * (3 - 2 * edge);
        // Fresh walls are bright; old floors have gathered dark soil.
        if (worn < 0.2) tone[k] += d < 1.5 ? 0.14 * Math.min(1, (1.5 - d) * 2) * (0.5 + 0.5 * d) : 0;
        else if (d < 1) tone[k] -= 0.03 * (1 - d);
      }
      if (rays && d > 0.9 && d < 6) {
        const fade = 1 / (1 + (d - 0.9) * (d - 0.9) * 3);
        tone[k] += rays * 0.45 * fade + arms[turn] * (1 - (d - 0.9) / 5.1) * (d < 1.4 ? d - 0.4 : 1);
      }
    }
  }
}

/** Distance in metres to the nearest gap between plates about `size` wide, and a number for each plate. */
function* plates(m, unit, size, k, rough) {
  const n = Math.ceil(((m - 1) * unit) / size) + 5, px = new Float32Array(n * n), py = new Float32Array(n * n), name = new Float32Array(n * n);
  for (let j = 0, c = 0; j < n; j++)
    for (let i = 0; i < n; i++, c++) (px[c] = (i - 2 + hash(i, j, k)) * size), (py[c] = (j - 2 + hash(i, j, k + 1)) * size), (name[c] = hash(i, j, k + 2));
  const gap = new Float32Array(m * m), id = new Float32Array(m * m), w = ROUGH - 1;
  for (let j = 0, at = 0; j < m; j++) {
    yield;
    for (let i = 0; i < m; i++, at++) {
      const x = i * unit + rough[(j & w) * ROUGH + (i & w)] * 2.4, y = j * unit + rough[(i & w) * ROUGH + ((j + 90) & w)] * 2.4;
      const row = Math.floor(y / size), own = (row + 2) * n + Math.floor(x / size) + 1, over = y - row * size, under = size - over;
      let near = 1e9, next = 1e9, best = 0;
      for (let q = 0; q < 3; q++) {
        // The rows above and below matter only when they can hold a closer plate.
        if (q === 1 ? over * over >= next : q === 2 && under * under >= next) continue;
        for (let p = 0, c = own + (q === 1 ? -n : q === 2 ? n : 0); p < 3; p++, c++) {
          const dx = px[c] - x, dy = py[c] - y, d = dx * dx + dy * dy;
          if (d < near) (next = near), (near = d), (best = c);
          else if (d < next) next = d;
        }
      }
      gap[at] = (Math.sqrt(next) - Math.sqrt(near)) * 0.5;
      id[at] = name[best];
    }
  }
  return { gap, id };
}

/** Broken lava sheets: flat plates with dark soil in the gaps, in two sizes. */
function* paving(fine, tone, m, unit, rough) {
  const large = yield* plates(m, unit, 19, 71, rough), small = yield* plates(m, unit, 6, 81, rough), w = ROUGH - 1;
  for (let j = 0, k = 0; j < m; j++) {
    yield;
    for (let i = 0; i < m; i++, k++) {
      const ida = large.id[k], idb = small.id[k], broad = rough[((j >> 2) & w) * ROUGH + ((i >> 2) & w)];
      // Every plate is buried or bare as a whole, so soil ends along straight edges.
      const bare = step(broad + (ida - 0.5) * 0.3 + (idb - 0.5) * 0.06, -0.07, 0.03);
      const wide = Math.min(1, Math.max(0, (large.gap[k] - 0.1) * 1.6)), slim = Math.min(1, Math.max(0, large.gap[k] > 0.4 && ida > 0.35 ? small.gap[k] * 1.7 : 1));
      const plate = wide * (0.5 + 0.5 * slim) * bare;
      fine[k] += plate * (0.1 + 0.16 * ida + 0.05 * idb);
      tone[k] += plate * (0.02 + 0.13 * ida + 0.1 * idb) - 0.1 * bare * (1 - wide * slim) + broad * 0.12;
    }
  }
}

/** How much of the sun each sample sees past the ground in front of it. */
function* sunlit(fine, m, unit, [sx, sy, sz]) {
  const out = new Float32Array(m * m).fill(1), top = fine.slice(), flip = Math.abs(sx) < Math.abs(sz);
  const major = flip ? sz : sx, slant = (flip ? sx : sz) / Math.abs(major), dir = Math.sign(major);
  const drop = (unit * Math.hypot(1, slant) * sy) / Math.hypot(sx, sz), one = flip ? m : 1, other = flip ? 1 : m;
  for (let s = 1; s < m; s++) {
    yield;
    const a = dir > 0 ? m - 1 - s : s;
    for (let b = 0; b < m; b++) {
      const from = b + slant, i = Math.floor(from), f = from - i;
      if (i < 0 || i >= m - 1) continue;
      const k = a * one + b * other, q = (a + dir) * one + i * other;
      const edge = top[q] * (1 - f) + top[q + other] * f - drop;
      if (edge <= fine[k]) continue;
      top[k] = edge;
      out[k] = 1 - step(edge - fine[k], 0.05, 0.5);
    }
  }
  return out;
}

/** Slope, tone and sunlight of invented ground, sharp enough to read from high up. */
function* surveySteps({ fine, tone, lit }, width) {
  const m = cells * FINE + 1, out = new Uint8Array(m * m * 4), e = width / (m - 1);
  for (let j = 0, k = 0; j < m; j++) {
    yield;
    const up = j ? m : 0, down = j < m - 1 ? m : 0;
    for (let i = 0; i < m; i++, k++) {
      const dx = (fine[k + (i < m - 1 ? 1 : 0)] - fine[k - (i ? 1 : 0)]) / (2 * e), dz = (fine[k + down] - fine[k - up]) / (2 * e);
      // A little noise hides the 256 steps of a byte.
      const n = (Math.imul(k ^ (k >>> 7), 2654435761) >>> 24) / 255 - 0.5, at = k * 4;
      out[at] = Math.max(0, Math.min(255, (dx / LEAN + 0.5) * 255 + 0.5 + n));
      out[at + 1] = Math.max(0, Math.min(255, (dz / LEAN + 0.5) * 255 + 0.5 - n));
      out[at + 2] = Math.max(0, Math.min(255, tone[k] * 255 + n * 6));
      out[at + 3] = lit ? lit[k] * 255 : 255;
    }
  }
  return out;
}

/**
 * Invented ground for worlds without a local survey here. `samples` are heights
 * in centimetres; `mid` adds, in metres, what is too small for that grid.
 */
function* worldSteps(site, width, sun) {
  const n = cells + 1, m = cells * FINE + 1, unit = width / (m - 1), grid = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    yield;
    for (let i = 0; i < n; i++) {
      const u = i / 40, v = j / 40;
      if (site === 'venus') {
        const base = layers(u, v, 4096, 7, 4) - 0.5;
        const ridge = 1 - Math.abs(layers(u * 0.32 + 9, v * 0.32, 4096, 17, 3) * 2 - 1);
        const far = step(Math.hypot(i - 256, j - 256), 40, 190);
        grid[j * n + i] = base * 12 + ridge ** 3 * 150 * far * layers(u * 0.9 + 3, v * 0.9, 4096, 27, 5) ** 1.5;
      } else grid[j * n + i] = (layers(u * 0.6, v * 0.6, 4096, 7, 5) - 0.5) * 20;
    }
  }
  const fine = yield* refine(grid), tone = new Float32Array(m * m).fill(0.3), rough = new Float32Array(ROUGH * ROUGH);
  for (let j = 0; j < ROUGH; j++) for (let i = 0; i < ROUGH; i++) rough[j * ROUGH + i] = layers((i / ROUGH) * 16, (j / ROUGH) * 16, 16, 33, 4) - 0.47;
  let samples;
  if (site === 'mercury') {
    // Small impacts far outnumber large ones, and most are worn.
    const count = 13000, least = 2;
    for (let i = 0; i < count; i++) {
      yield;
      const r = Math.min(130, least / Math.sqrt((i + 0.6) / count)), age = hash(i, 4, 60), young = age > 0.86;
      if (!samples && r < 2 * FINE * unit) samples = coarse(fine);
      const deep = r * (young ? 0.3 : 0.05 + 0.2 * age) * (r > 30 ? 0.8 : 1);
      impact(fine, tone, m, unit, [hash(i, 6, 60) * m, hash(i, 7, 60) * m, r, deep, young ? 0.07 : 0.75 - 0.6 * age, young && r > 9 && hash(i, 8, 60) > 0.6 ? 0.5 : 0, hash(i, 9, 60)]);
    }
    for (let j = 0; j < m; j++) {
      yield;
      for (let i = 0; i < m; i++) {
        const a = rough[(j & 255) * ROUGH + (i & 255)];
        fine[j * m + i] += a * 0.5;
        tone[j * m + i] += a * 0.08 + rough[((j >> 3) & 255) * ROUGH + ((i >> 3) & 255)] * 0.16;
      }
    }
  } else {
    samples = coarse(fine);
    yield* paving(fine, tone, m, unit, rough);
  }
  const middle = samples[256 * n + 256], mid = new Float32Array(m * m);
  samples = samples.map((h) => (h - middle) * 100);
  for (let j = 0; j < m; j++) {
    yield;
    for (let i = 0; i < m; i++) {
      // The same two triangles per cell as the mesh.
      const p = Math.min(cells - 1, Math.floor(i / FINE)), q = Math.min(cells - 1, Math.floor(j / FINE)), a = i / FINE - p, b = j / FINE - q, k = q * n + p;
      const flat = a + b <= 1 ? samples[k] * (1 - a - b) + samples[k + 1] * a + samples[k + n] * b
        : samples[k + n + 1] * (a + b - 1) + samples[k + 1] * (1 - b) + samples[k + n] * (1 - a);
      mid[j * m + i] = fine[j * m + i] - middle - flat / 100;
    }
  }
  return { samples, mid, fine, tone, lit: sun && (yield* sunlit(fine, m, unit, sun)) };
}
export const inventWorld = (site, width, sun) => finish(worldSteps(site, width, sun));

/** All that takes long to work out about a site. Only invented ground has a `width` here. */
export function* groundSteps(site, width, sun) {
  const tile = yield* reliefSteps(site), look = yield* lookSteps(tile);
  if (!width) return { tile, look };
  const world = yield* worldSteps(site, width, sun);
  return { tile, look, samples: world.samples, mid: world.mid, survey: yield* surveySteps(world, width) };
}

export const inventGround = (site) => inventWorld(site, 1800).samples;

const CELL = 8;
const stones = {
  mars: { often: 0.7, large: 1.15 }, moon: { often: 0.3, large: 0.95 },
  mercury: { often: 0.36, large: 1.2 }, venus: { often: 0.45, large: 0.8 },
};
/** The boulder in one 8 m square, or null. It never crosses the square's edge. */
export function boulder(site, i, j) {
  const { often, large } = stones[site];
  if (hash(i, j, 11) > often) return null;
  const r = 0.13 + large * hash(i, j, 12) ** 4;
  const room = CELL - 2.4 * r;
  return { r, x: i * CELL + 1.2 * r + hash(i, j, 13) * room, z: j * CELL + 1.2 * r + hash(i, j, 14) * room, turn: hash(i, j, 15) * 6.28, kind: hash(i, j, 16), flat: 0.55 + hash(i, j, 17) * 0.35 };
}
export const BOULDER_CELL = CELL;

export function createShape(site, samples, width, mid, tile = reliefTile(site)) {
  const known = new Map();
  const relief = (x, z) => {
    const u = (((x / PERIOD) % 1) + 1) * TILE, v = (((z / PERIOD) % 1) + 1) * TILE;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, w = TILE - 1;
    const p = tile[(j & w) * TILE + (i & w)], q = tile[(j & w) * TILE + ((i + 1) & w)];
    const r = tile[((j + 1) & w) * TILE + (i & w)], s = tile[((j + 1) & w) * TILE + ((i + 1) & w)];
    return (p * (1 - a) + q * a) * (1 - b) + (r * (1 - a) + s * a) * b;
  };
  const half = width / 2 - 1, hold = (n) => Math.min(half, Math.max(-half, n));
  const base = (x, z) => ground(samples, width, hold(x), hold(z));
  const m = cells * FINE + 1;
  const between = (x, z) => {
    const u = (hold(x) / width + 0.5) * (m - 1), v = (hold(z) / width + 0.5) * (m - 1), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * m + i;
    return (mid[k] * (1 - a) + mid[k + 1] * a) * (1 - b) + (mid[k + m] * (1 - a) + mid[k + m + 1] * a) * b;
  };
  const bare = mid ? (x, z) => base(x, z) + between(x, z) + relief(x, z) : (x, z) => base(x, z) + relief(x, z);
  function rock(i, j) {
    const key = i * 100003 + j;
    let found = known.get(key);
    if (found === undefined) {
      found = boulder(site, i, j);
      if (found) found.y = bare(found.x, found.z);
      if (known.size > 6000) known.clear();
      known.set(key, found);
    }
    return found;
  }
  /** Ground with boulders as smooth humps, for wheels and feet. */
  function height(x, z) {
    const h = bare(x, z), found = rock(Math.floor(x / CELL), Math.floor(z / CELL));
    if (!found) return h;
    const d = ((x - found.x) ** 2 + (z - found.z) ** 2) / (found.r * found.r * 1.1);
    return d >= 1 ? h : Math.max(h, found.y + found.r * found.flat * 0.86 * Math.sqrt(1 - d));
  }
  /** What a wheel feels: pebbles sink into the sand, larger stones have a ramp. */
  function track(x, z) {
    let h = bare(x, z);
    const e = 0.45;
    h = h * 0.4 + (bare(x - e, z) + bare(x + e, z) + bare(x, z - e) + bare(x, z + e)) * 0.15;
    const found = rock(Math.floor(x / CELL), Math.floor(z / CELL));
    if (!found || found.r < 0.4) return h;
    const d = ((x - found.x) ** 2 + (z - found.z) ** 2) / (found.r * found.r * 1.5);
    return d >= 1 ? h : Math.max(h, h + found.r * found.flat * 0.86 * (1 - d) * (1 - d * 0.4));
  }
  return { tile, base, bare, height, track, rock };
}
