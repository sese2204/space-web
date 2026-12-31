// Turns a model into occupied cells, so a visitor cannot pass through it.
import * as T from 'three';

const key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);

export function solidCells(root, cell) {
  const full = new Set(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), p = new T.Vector3();
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const at = mesh.geometry.attributes.position, index = mesh.geometry.index, count = index ? index.count : at.count;
    const get = (v, i) => v.fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < count; i += 3) {
      get(a, i);
      get(b, i + 1);
      get(c, i + 2);
      const n = Math.min(60, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / (cell * 0.8)));
      for (let u = 0; u <= n; u++)
        for (let v = 0; v <= n - u; v++) {
          p.set(0, 0, 0).addScaledVector(a, u / n).addScaledVector(b, v / n).addScaledVector(c, (n - u - v) / n);
          full.add(key(Math.floor(p.x / cell), Math.floor(p.y / cell), Math.floor(p.z / cell)));
        }
    }
  });
  return { full, cell };
}

/** Is a ball of `radius` at p clear of every cell? */
function clear({ full, cell }, p, radius) {
  const reach = radius + cell / 2, low = (n) => Math.floor((n - reach) / cell), high = (n) => Math.floor((n + reach) / cell);
  for (let x = low(p.x); x <= high(p.x); x++)
    for (let y = low(p.y); y <= high(p.y); y++)
      for (let z = low(p.z); z <= high(p.z); z++)
        if (full.has(key(x, y, z)) && Math.hypot(p.x - (x + 0.5) * cell, p.y - (y + 0.5) * cell, p.z - (z + 0.5) * cell) < reach) return false;
  return true;
}

const probe = new T.Vector3();
/** How far a ball can travel from `at` along `dir` before it meets a cell. */
export function reachOf(solid, at, dir, far, radius) {
  for (let d = solid.cell; d <= far; d += solid.cell) if (!clear(solid, probe.copy(at).addScaledVector(dir, d), radius)) return d - solid.cell;
  return far;
}

const line = new T.Vector3();
/** Is there a clear line between two points? */
export function inSight(solid, from, to) {
  const far = line.copy(to).sub(from).length();
  return reachOf(solid, from, line.divideScalar(far), far, 0.05) >= far;
}

/**
 * Hands that find a way round: from a spot where `want` is blocked, the
 * direction along the surface that opens soonest. Null when boxed in.
 */
export function wayRound(solid, at, want, radius, far = 26) {
  const a = new T.Vector3(), b = new T.Vector3(), dir = new T.Vector3(), from = new T.Vector3();
  a.crossVectors(want, Math.abs(want.y) < 0.8 ? probe.set(0, 1, 0) : probe.set(1, 0, 0)).normalize();
  b.crossVectors(want, a);
  let best = null;
  // Straight along the surface first, then leaning back out of a hollow.
  for (const back of [0, 0.5, 1.2])
    for (let i = 0; i < 16; i++) {
      const turn = (i * Math.PI) / 8;
      dir.set(0, 0, 0).addScaledVector(a, Math.cos(turn)).addScaledVector(b, Math.sin(turn)).addScaledVector(want, -back).normalize();
      const room = reachOf(solid, at, dir, best ? Math.min(far, best.cost) : far, radius);
      for (let d = solid.cell * 2; d <= room; d += solid.cell * 2) {
        if (best && d * (1 + back * 0.4) >= best.cost) break;
        if (reachOf(solid, from.copy(at).addScaledVector(dir, d), want, 9, radius) < 9) continue;
        best = { cost: d * (1 + back * 0.4), dir: dir.clone() };
        break;
      }
    }
  return best?.dir ?? null;
}

/** Pushes a ball out of the cells it touches. Returns the speed of the knock. */
export function bump(solid, at, v, radius) {
  const { full, cell } = solid;
  const reach = Math.ceil((radius + cell) / cell), out = new T.Vector3();
  const i = Math.floor(at.x / cell), j = Math.floor(at.y / cell), k = Math.floor(at.z / cell);
  let deep = 0;
  for (let x = -reach; x <= reach; x++)
    for (let y = -reach; y <= reach; y++)
      for (let z = -reach; z <= reach; z++) {
        if (!full.has(key(i + x, j + y, k + z))) continue;
        const dx = at.x - (i + x + 0.5) * cell, dy = at.y - (j + y + 0.5) * cell, dz = at.z - (k + z + 0.5) * cell;
        const d = Math.hypot(dx, dy, dz) || 0.001, over = radius + cell / 2 - d;
        if (over <= 0) continue;
        deep = Math.max(deep, over);
        out.x += (dx / d) * over;
        out.y += (dy / d) * over;
        out.z += (dz / d) * over;
      }
  if (!deep || !out.lengthSq()) return 0;
  out.normalize();
  at.addScaledVector(out, deep * 0.5);
  const into = -v.dot(out);
  // A real knock bounces a little; a gentle touch slides.
  if (into > 0) v.addScaledVector(out, into * (into > 1.5 ? 1.3 : 1));
  (solid.face ??= new T.Vector3()).copy(out);
  solid.met = true;
  return Math.max(0, into);
}

const OPEN = 7; // metres of free space ahead that count as past the obstacle
/** Turns a push into the hull into a slide along it, until the way is open. */
export function createSlide(solid, radius) {
  const aim = new T.Vector3(), home = new T.Vector3(), from = new T.Vector3(), slim = radius * 0.8;
  let way = null, touch = 0, wait = 0;
  return (at, push, dt) => {
    touch = solid.met ? 0.35 : touch - dt;
    solid.met = false;
    wait -= dt;
    const power = push.length();
    aim.copy(push).divideScalar(power);
    if (way && aim.dot(home) < 0.7) way = null;
    if (!way && (touch <= 0 || aim.dot(solid.face) > -0.05)) return;
    from.copy(at);
    if (touch > 0) from.addScaledVector(solid.face, radius * 0.3);
    if (reachOf(solid, from, aim, OPEN, slim) >= OPEN) {
      way = null;
      return;
    }
    if (!way || wait <= 0 || reachOf(solid, from, way, solid.cell, slim) < solid.cell) {
      way = wayRound(solid, from, aim, slim) ?? solid.face.clone();
      wait = 1.2;
    }
    home.copy(aim);
    push.copy(way).multiplyScalar(power);
  };
}
