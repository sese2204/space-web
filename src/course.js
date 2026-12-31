// What lies along the way for a rover: gates between the rocks, hills to jump
// from, and the best a driver has done. No rendering here, so Node can test it.
import { BOULDER_CELL } from './ground-shape.js';
import { near2 } from './errands.js';

export const GATE = 3.6; // metres from the middle of a gate to each of its poles
const EVERY = 30; // metres between gates
const CLEAR = 18; // metres kept free around rocks and hills
const DETOUR = 60; // metres a hill may lie beside the straight way
const RUN_UP = 34, LANDING = 46; // metres kept straight before a hill and after it
const CHAIN = 7; // seconds within which the next gate counts as in a row

/** The rocks in the order in which someone always heads for the nearest. */
export function inOrder(rocks, from = { x: 0, z: 0 }) {
  const left = [...rocks], route = [];
  while (left.length) {
    const at = route.at(-1) || from;
    left.sort((a, b) => near2(a.x, a.z, at.x, at.z) - near2(b.x, b.z, at.x, at.z));
    route.push(left.shift());
  }
  return route;
}

/** The hills worth a small detour on the way from `a` to `b`, in the order they come. */
function onTheWay(a, b, hills) {
  const far = near2(a.x, a.z, b.x, b.z) || 1, u = [(b.x - a.x) / far, (b.z - a.z) / far], found = [];
  const near = hills.map((h) => {
    const x = h.x - a.x, z = h.z - a.z;
    return { h, along: x * u[0] + z * u[1], aside: Math.abs(x * u[1] - z * u[0]), with: Math.sin(h.yaw) * u[0] + Math.cos(h.yaw) * u[1] };
  }).filter((o) => o.along > RUN_UP && o.along < far - LANDING && o.aside < DETOUR && o.with > 0.55).sort((p, q) => p.aside - q.aside);
  for (const o of near) if (found.every((f) => Math.abs(f.along - o.along) > RUN_UP + LANDING)) found.push(o);
  return found.sort((p, q) => p.along - q.along).map((o) => o.h);
}

/** Is a gate here free of boulders, in the middle and at both poles? */
function open(shape, x, z, yaw) {
  return [-GATE, -GATE / 2, 0, GATE / 2, GATE].every((side) => {
    const px = x + Math.cos(yaw) * side, pz = z - Math.sin(yaw) * side, i = Math.floor(px / BOULDER_CELL), j = Math.floor(pz / BOULDER_CELL);
    for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
      const rock = shape.rock(i + p, j + q);
      if (rock && rock.r > 0.35 && near2(rock.x, rock.z, px, pz) < rock.r + 1) return false;
    }
    return true;
  });
}

/** Gates from the start past every rock, bending towards the hills on the way. */
export function layGates(shape, start, rocks, hills) {
  const gates = [], keepOff = [...rocks, ...hills, start];
  let from = start, left = [...hills];
  for (const rock of inOrder(rocks, start)) {
    const jumps = onTheWay(from, rock, left), path = [from];
    left = left.filter((h) => !jumps.includes(h));
    for (const h of jumps) for (const d of [-RUN_UP, LANDING]) path.push({ x: h.x + Math.sin(h.yaw) * d, z: h.z + Math.cos(h.yaw) * d });
    path.push(rock);
    let until = EVERY * 0.7;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], far = near2(a.x, a.z, b.x, b.z), yaw = Math.atan2(b.x - a.x, b.z - a.z);
      let d = until;
      for (; d < far; d += EVERY) {
        const side = [0, 2.5, -2.5, 5, -5, 8, -8].find((s) => open(shape, a.x + Math.sin(yaw) * d + Math.cos(yaw) * s, a.z + Math.cos(yaw) * d - Math.sin(yaw) * s, yaw));
        if (side === undefined) continue;
        const x = a.x + Math.sin(yaw) * d + Math.cos(yaw) * side, z = a.z + Math.cos(yaw) * d - Math.sin(yaw) * side;
        if (keepOff.every((p) => near2(p.x, p.z, x, z) > CLEAR) && gates.every((g) => near2(g.x, g.z, x, z) > CLEAR)) gates.push({ x, z, yaw });
      }
      until = d - far;
    }
    from = rock;
  }
  return gates;
}

/** Did the way from `a` to `b` lead between the poles of a gate, from either side? */
export function through(gate, a, b) {
  const s = Math.sin(gate.yaw), c = Math.cos(gate.yaw), along = (p) => (p[0] - gate.x) * s + (p[1] - gate.z) * c, p = along(a), q = along(b);
  if (p === q || p * q > 0) return false;
  const k = p / (p - q), x = a[0] + (b[0] - a[0]) * k - gate.x, z = a[1] + (b[1] - a[1]) * k - gate.z;
  return Math.abs(x * c - z * s) < GATE;
}

/** Counts gates passed one soon after another. */
export function createChain() {
  let last = -Infinity, row = 0;
  return (now) => {
    row = now - last < CHAIN ? row + 1 : 1;
    last = now;
    return row;
  };
}

const LEAP = 0.8, SWIFT = 45, STEP = 100; // the least seconds in the air and km/h worth a word; metres between savings
export const spoken = { air: (n) => n.toFixed(1) + '초', pace: (n) => Math.round(n) + ' km/h', range: (n) => (n / 1000).toFixed(n < 99500 ? 1 : 0) + ' km' };
/** A driver's bests in one place: longest jump, highest speed and all metres driven. */
export function createFeats(book, site) {
  const best = { air: book.best(site, 'air') || 0, pace: book.best(site, 'pace') || 0, range: book.best(site, 'range') || 0 };
  const now = { air: 0, last: 0, pace: 0, range: 0 };
  let peak = 0, owed = 0;
  const enter = (key, n) => {
    best[key] = Math.max(best[key], n);
    return book.enter(site, key, n);
  };
  return {
    best, now,
    /** A new round counts from nothing; the bests stay. */
    round: () => Object.assign(now, { air: 0, last: 0, pace: 0, range: 0 }),
    /** A jump has ended. True when it is the longest so far. */
    leap(seconds) {
      now.last = seconds;
      now.air = Math.max(now.air, seconds);
      return seconds >= LEAP && Math.round(seconds * 10) > Math.round(best.air * 10) && enter('air', seconds);
    },
    /** Follows the wheels. Tells once, as the speed drops again, how fast it was if that was the best. */
    drive(kmh, metres) {
      now.pace = Math.max(now.pace, kmh);
      now.range += metres;
      owed += metres;
      if (owed > STEP) (enter('range', (book.best(site, 'range') || 0) + owed), (owed = 0));
      peak = Math.max(peak, kmh);
      if (kmh > peak * 0.8) return 0;
      const top = peak;
      peak = kmh;
      return top >= SWIFT && top >= best.pace + 1 && enter('pace', top) ? top : 0;
    },
  };
}
