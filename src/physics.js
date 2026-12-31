// A small rigid body on a height field. No rendering here, so Node can test it.
// Vectors are [x, y, z] in metres, +y up; quaternions are [x, y, z, w].

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = (a) => Math.hypot(a[0], a[1], a[2]);
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a) => scale(a, 1 / (size(a) || 1));
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

/** Rotates a body-space vector into the world. */
export function turn([x, y, z, w], v) {
  const t = scale(cross([x, y, z], v), 2);
  return add(add(v, t, w), cross([x, y, z], t));
}
export const inverse = ([x, y, z, w]) => [-x, -y, -z, w];
export const heading = (q) => {
  const f = turn(q, [0, 0, 1]);
  return Math.atan2(f[0], f[2]);
};
export const facing = (yaw) => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];

function spin(q, w, dt) {
  const [x, y, z, s] = q,
    [a, b, c] = scale(w, dt / 2);
  const r = [x + a * s + b * z - c * y, y + b * s + c * x - a * z, z + c * s + a * y - b * x, s - a * x - b * y - c * z];
  const n = Math.hypot(...r);
  return r.map((v) => v / n);
}

export function slope(height, x, z, e = 0.25) {
  return unit([height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)]);
}

/** A body at rest, `lift` metres above the ground at (x, z). */
export function place(craft, height, x, z, yaw = 0, lift = 0) {
  return {
    at: [x, height(x, z) + craft.stand + lift, z], v: [0, 0, 0], w: [0, 0, 0], q: facing(yaw),
    fuel: 1, steer: 0, rolling: 0, touch: craft.points.map(() => 0), hit: 0, time: 0, landed: !lift, gap: lift, cut: 0, perch: 0, still: 0, asleep: false,
  };
}

/**
 * Advances a craft in place.
 * input: { x, z: stick in the world plane; up: -1..1; drive, steer: -1..1; manual, brake, fast }
 */
export function step(craft, body, input, planet, height, dt) {
  const count = Math.max(1, Math.ceil(dt / 0.004)),
    h = dt / count;
  body.hit = 0;
  if (craft.wheels) body.ease = letGo(body, input, height);
  for (let i = 0; i < count; i++) advance(craft, body, input, planet, height, h);
  body.time += dt;
  return body;
}

const ROLL = 2.6; // how much faster the wheels may turn for each unit of slope they run down
const FREEST = 1.7; // and the most that comes to
const BITE = 1.5; // the brakes hold better than the wheels push: a game's, not a real rover's
const PULL = 2; // how much of its weight the slope adds to the push of the wheels
const REACH = 3; // metres over which that slope is taken, or every stone would count
/** Downhill the wheels stop holding the rover back: how far their speed may go past the usual. */
function letGo(body, input, height) {
  const [x, , z] = turn(body.q, [0, 0, Math.sign(input.drive || 0)]), [u, v, w] = slope(height, body.at[0], body.at[2], REACH);
  return Math.min(FREEST, 1 + ROLL * Math.max(0, (x * u + z * w) / v));
}

const REST = 0.7; // seconds without motion before a craft counts as settled
const SETTLE = 2.4; // per unit of gravity: how firmly a landed craft lies down on its slope
const LET_GO = 1.8; // seconds until those wheels begin to stop
const LEAN = 0.8; // radians; beyond this it has fallen over
const TOUCH = 1.2; // metres per second an assisted descent aims for at the ground
const DIVE = 1.3; // how far a boosted dive in thick air goes beyond the usual climb rate
const BRAKE = 2.2; // hardest braking it plans on, so the engine can keep up
/** The fastest assisted descent that can still end gently `gap` metres below. */
export function flare(craft, planet, gap) {
  const brake = Math.min(BRAKE, 0.5 * (craft.engine.power - 1) * planet.gravity);
  return Math.sqrt(TOUCH ** 2 + 2 * brake * Math.max(0, gap));
}

const PERCH = 0.7; // seconds with a foot down and hands off before it counts as wanting down
/** Once a foot is down and the pilot wants down, the engine stays off. Returns for how long. */
function cutoff(craft, body, input, h) {
  if (!craft.engine || input.up > 0 || body.gap > 2) return (body.perch = 0);
  const free = !input.up && !input.x && !input.z;
  // The feet may only brush the ground while it hovers there, so time off it counts back.
  body.perch = free ? Math.max(0, body.perch + (body.contacts ? h : -h)) : 0;
  const down = input.up < 0 || (input.manual && !input.up) || body.perch > PERCH;
  return body.cut || (body.contacts && down && size(body.v) < craft.soft * 1.8) ? body.cut + h : 0;
}

function advance(craft, body, input, planet, height, h) {
  body.cut = cutoff(craft, body, input, h);
  if (body.asleep) {
    // At rest it is pinned, or it would creep down every slope.
    if (body.broken || !(input.up > 0 && body.fuel > 0)) {
      body.thrust = 0;
      return;
    }
    body.asleep = false;
    body.still = 0;
  }
  const up = turn(body.q, [0, 1, 0]);
  let force = [0, -planet.gravity, 0], // per unit of mass
    torque = [0, 0, 0]; // angular acceleration
  body.thrust = 0;
  if (craft.engine && body.fuel > 0 && !body.broken) {
    // The pilot asks for a speed; the computer leans the craft to reach it.
    const { cruise, climb, lean, power } = craft.engine;
    // Weak gravity needs more lean for the same sideways push.
    const eager = Math.max(0.22, 0.55 / planet.gravity);
    const ask = input.manual
      ? [input.x * lean, input.z * lean]
      : [(input.x * cruise - body.v[0]) * eager, (input.z * cruise - body.v[2]) * eager];
    const amount = Math.hypot(...ask),
      k = amount > lean ? lean / amount : 1;
    // In thick air it never asks for a fall faster than the air allows.
    const most = Math.sqrt(planet.gravity / Math.max(1e-6, planet.drag * craft.drag));
    // Shift dives at full speed, and so can still end in a crash. Where the air
    // alone would hold it back, thrusters push it down.
    const dive = input.fast && !input.manual && input.up < 0, thick = most < climb;
    const care = input.manual || input.fast ? Infinity : flare(craft, planet, body.gap);
    const rise = dive && thick ? input.up * climb * DIVE : Math.max(input.up * climb, -most * 0.7, -care);
    const idle = body.cut || (body.landed && input.up <= 0);
    const goal = unit([Math.tan(ask[0] * k), 1, Math.tan(ask[1] * k)]);
    if (!idle && !input.manual) {
      // Side thrusters answer at once; the lean only follows. Without them a
      // craft in weak gravity takes ten seconds to stop.
      const { nimble } = craft.engine, boost = input.fast ? 1.8 : 1;
      const side = [(input.x * cruise * boost - body.v[0]) * nimble, 0, (input.z * cruise * boost - body.v[2]) * nimble];
      const hard = size(side), limit = 6.5 * boost;
      force = add(force, side, hard > limit ? limit / hard : 1);
      if (dive && thick) force[1] -= clamp((body.v[1] - rise) * 2, 0, planet.gravity);
    }
    if (!idle) {
      const full = power * planet.gravity;
      const lift = input.manual
        ? Math.max(0, input.up) * full
        : clamp((planet.gravity + (rise - body.v[1]) * 2.4) / Math.max(0.5, up[1]), 0, full);
      body.thrust = lift / full;
      force = add(force, up, lift);
      if (craft.engine.burn) body.fuel = Math.max(0, body.fuel - (body.thrust * h) / craft.engine.burn);
      // Reaction wheels: turn towards the goal attitude and the chosen heading.
      const error = cross(up, goal);
      torque = add(add(torque, error, 16), body.w, -5.5);
      torque[1] += (input.turn || 0) * 5;
    }
  }
  const speed = size(body.v);
  force = add(force, body.v, -planet.drag * craft.drag * speed);

  let contacts = 0;
  body.steer += (clamp(input.steer || 0, -1, 1) * (craft.wheels?.lock || 0) * (1 / (1 + speed * 0.055)) - body.steer) * Math.min(1, h * 9);
  craft.points.forEach((p, i) => {
    // A leg broken off in a crash (`lost`) no longer holds anything up.
    if (body.lost?.includes(i)) return void (body.touch[i] = 0);
    const arm = turn(body.q, p.at),
      x = body.at[0] + arm[0],
      z = body.at[2] + arm[2];
    const depth = height(x, z) - (body.at[1] + arm[1]);
    body.touch[i] = Math.max(0, depth);
    if (depth <= 0) return;
    contacts++;
    const n = slope(height, x, z),
      v = add(body.v, cross(body.w, arm));
    const into = -dot(v, n);
    if (into > body.hit) body.hit = into;
    const rate = p.soft ?? 1;
    const push = Math.max(0, craft.spring * rate * depth + craft.damp * rate * into);
    const slide = add(v, n, into); // velocity along the ground
    let pull;
    if (p.wheel && !body.broken) {
      let dir = turn(body.q, [Math.sin(body.steer * p.wheel), 0, Math.cos(body.steer * p.wheel)]);
      dir = unit(add(dir, n, -dot(dir, n)));
      const side = cross(n, dir),
        along = dot(slide, dir);
      const target = (input.drive || 0) * craft.wheels.speed * (input.fast ? 1.75 : input.drive < 0 ? 0.6 : 1) * body.ease;
      const want = input.brake || !input.drive ? -along * (input.brake ? 9 : 1.4) : (target - along) * 3;
      const limit = push * craft.grip * (input.brake ? BITE : 1);
      const f = clamp(want / craft.wheels.count, -craft.wheels.force * (input.fast ? 1.7 : 1), craft.wheels.force * (input.fast ? 1.7 : 1));
      const s = clamp(-dot(slide, side) * 2.6, -limit, limit);
      pull = add(scale(dir, clamp(f, -limit, limit)), side, s);
    } else {
      const s = size(slide);
      pull = scale(slide, -Math.min(craft.grip * push, s * craft.damp * 0.5) / (s || 1));
    }
    const f = add(pull, n, push);
    force = add(force, f);
    torque = add(torque, cross(arm, f), 1 / craft.inertia);
  });
  if (contacts) torque = add(torque, body.w, -craft.settle);
  if (body.cut && !body.broken) {
    // The wheels inside hold it to the slope at first, or one high stone tips it
    // over. Then they let go, and it sinks onto a third foot.
    const lie = slope(height, body.at[0], body.at[2], craft.stand * 0.8 + 0.3);
    torque = add(add(torque, cross(up, lie), Math.min(9, SETTLE * planet.gravity) * clamp(2 - body.cut / LET_GO, 0, 1)), body.w, -3);
  }
  if (craft.wheels && !body.broken) {
    // Bogies keep a real rover's body level; a pull towards upright stands in
    // for them, on the ground and over jumps.
    const ground = slope(height, body.at[0], body.at[2], 1.4), pull = cross(up, contacts ? ground : [0, 1, 0]);
    torque = add(torque, pull, contacts ? 9 : 4);
    if (contacts > 2) {
      // Turning on six steered wheels: help the nose round to the chosen arc.
      const along = dot(body.v, turn(body.q, [0, 0, 1])), want = (along * Math.tan(body.steer)) / 1.25;
      torque[1] += (want - body.w[1]) * 5;
    }
  }
  if (craft.wheels && contacts && body.ease > 1 && !input.brake && !body.broken) {
    // Over rough ground the wheels are in the air half the time, so the weight
    // has to do more than it would on a smooth hill for a run down to be felt.
    const ahead = turn(body.q, [0, 0, Math.sign(input.drive)]), most = craft.wheels.speed * (input.fast ? 1.75 : 1) * body.ease;
    if (dot(body.v, ahead) < most) force = add(force, ahead, PULL * (body.ease - 1) * planet.gravity);
  }
  body.contacts = contacts;
  body.v = add(body.v, force, h);
  body.w = add(body.w, torque, h);
  const fast = size(body.w);
  if (fast > 9) body.w = scale(body.w, 9 / fast);
  body.at = add(body.at, body.v, h);
  body.q = spin(body.q, body.w, h);
  // Never sink: terrain is a height field, so a deep point can be lifted out.
  const ground = height(body.at[0], body.at[2]), floor = ground + (body.lost ? craft.stand * 0.42 : 0.1);
  if (body.at[1] < floor) {
    body.at[1] = floor;
    if (body.v[1] < 0) body.v[1] *= -0.2;
    if (body.lost) {
      // Lying on its hull: scraping stops it, and it no longer rolls.
      const pace = Math.hypot(body.v[0], body.v[2]), left = Math.max(0, 1 - (craft.grip * planet.gravity * h) / (pace || 1));
      body.v = [body.v[0] * left, body.v[1], body.v[2] * left];
      body.w = scale(body.w, Math.exp(-2.5 * h));
      body.contacts = Math.max(1, body.contacts);
    }
  }
  body.rolling += dot(body.v, turn(body.q, [0, 0, 1])) * h;
  const tilt = turn(body.q, [0, 1, 0])[1];
  body.tilt = Math.acos(clamp(tilt, -1, 1));
  body.gap = body.at[1] - ground - craft.stand;
  body.landed = contacts >= Math.min(3, craft.points.length) && size(body.v) < 0.6 && body.tilt < 0.6;
  if (!craft.engine) return;
  const calm = body.contacts && !body.thrust && size(body.v) < 0.3 && size(body.w) < 0.3;
  body.still = calm ? body.still + h : 0;
  if (body.still > (contacts > 2 ? REST : REST * 4)) {
    body.asleep = true;
    body.v = [0, 0, 0];
    body.w = [0, 0, 0];
    // With the engine off it stands by itself, even on two feet and a stone.
    body.landed = body.tilt < LEAN;
  }
}

const SPRING = 0.45; // how much of the speed between two craft comes back
/**
 * Keeps two craft from standing in each other: moves them apart to `room`
 * metres and exchanges speed. `weights` are their masses; one that is Infinity
 * stays put. Returns how hard they met, in metres per second.
 */
export function collide(a, b, room, weights) {
  const x = b.at[0] - a.at[0], z = b.at[2] - a.at[2], far = Math.hypot(x, z);
  if (far >= room || Math.abs(a.at[1] - b.at[1]) > room) return 0;
  const n = far > 0.01 ? [x / far, 0, z / far] : [1, 0, 0], [light, heavy] = weights.map((m) => 1 / m), sum = light + heavy;
  if (!sum) return 0;
  const into = Math.max(0, dot(add(a.v, b.v, -1), n)), push = (into * (1 + SPRING)) / sum;
  for (const [body, share, way] of [[a, light, -1], [b, heavy, 1]]) {
    if (!share) continue;
    body.at = add(body.at, n, way * (room - far) * (share / sum));
    body.v = add(body.v, n, way * push * share);
    if (into > 0.3) (body.asleep = body.landed = false), (body.still = 0);
  }
  return into;
}

/** Stick input that brings a flyer down at `to`, never faster than it can stop. */
export function guide(craft, body, to, planet, height) {
  const gap = body.at[1] - height(body.at[0], body.at[2]) - craft.stand;
  const x = to.x - body.at[0], z = to.z - body.at[2], off = Math.hypot(x, z);
  const pace = gap < 1.5 ? 0 : Math.min(craft.engine.cruise, off * 0.4, Math.sqrt(off * planet.gravity * 0.4)) / craft.engine.cruise;
  const fall = off > 4 && gap < 14 && gap > 3 ? 0 : clamp(gap * 0.28, 0.7, craft.engine.climb);
  return { x: (x / (off || 1)) * pace, z: (z / (off || 1)) * pace, up: -fall / craft.engine.climb, turn: 0 };
}

/** How a touchdown went, from the hardest contact speed in metres per second. */
export function verdict(craft, speed) {
  return speed < craft.soft * 0.5 ? 'perfect' : speed < craft.soft ? 'soft' : speed < craft.soft * 1.8 ? 'hard' : 'crash';
}

const feet = (r, y, twist = Math.PI / 4, n = 4) =>
  Array.from({ length: n }, (_, i) => ({ at: [Math.cos(twist + (i * 2 * Math.PI) / n) * r, y, Math.sin(twist + (i * 2 * Math.PI) / n) * r] }));
const roof = (r, y) => feet(r, y, 0).map((p) => ({ ...p, soft: 0.6 }));

export const crafts = {
  // Heights are measured from the centre of mass.
  eagle: {
    stand: 2.5, spring: 26, damp: 5, grip: 0.8, inertia: 4.5, settle: 1.6, drag: 0.012, soft: 3.4,
    points: [...feet(4.05, -2.5, Math.PI / 4), ...roof(1.8, 2.4)],
    engine: { cruise: 20, climb: 10, lean: 0.5, power: 2.8, burn: 150, nimble: 0.8 },
  },
  viking: {
    stand: 0.95, spring: 60, damp: 8, grip: 0.8, inertia: 0.9, settle: 1.6, drag: 0.03, soft: 3.2,
    points: [...feet(1.35, -0.95, Math.PI / 2, 3), ...roof(0.8, 1)],
    engine: { cruise: 20, climb: 10, lean: 0.5, power: 2.8, burn: 150, nimble: 0.7 },
  },
  rover: {
    stand: 0.72, spring: 34, damp: 5, grip: 1.05, inertia: 1.35, settle: 1.8, drag: 0.012, soft: 6,
    wheels: { count: 6, lock: 0.6, speed: 11, force: 2 },
    points: [
      ...[1.1, 0.02, -1.18].flatMap((z) => [-1, 1].map((side) => ({ at: [side * 1.17, -0.8, z], wheel: z > 0.5 ? 1 : z < -0.5 ? -1 : 0.001 }))),
      ...roof(0.75, 0.75),
    ],
  },
  heli: {
    stand: 0.3, spring: 90, damp: 12, grip: 0.8, inertia: 0.12, settle: 2, drag: 0.03, soft: 4,
    points: [...feet(0.36, -0.3), ...roof(0.4, 0.2)],
    engine: { cruise: 18, climb: 8, lean: 0.5, power: 2.6, nimble: 1 },
  },
};

/** Keeps a craft clear of what stands at the middle: eased aside on the way down, held off at its feet. */
export function skirt(b, clear, dt) {
  const far = Math.hypot(b.at[0], b.at[2]);
  if (far >= clear) return;
  const x = far ? b.at[0] / far : 1, z = far ? b.at[2] / far : 0, into = -(b.v[0] * x + b.v[2] * z);
  const room = b.gap < 1.5 ? clear : Math.min(clear, far + dt * (2 + 50 / b.gap));
  b.at[0] = x * room;
  b.at[2] = z * room;
  if (into > 0) (b.v[0] += x * into * 1.3), (b.v[2] += z * into * 1.3);
}
