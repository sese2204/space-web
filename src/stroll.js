// Walking and leaping on foot, and the prints it leaves.
import * as T from 'three';

const { clamp, damp } = T.MathUtils;

/** Returns what moves the walker by one frame. */
export function createStroll({ shape: { height, bare }, planet, limit, state, tracks, dust, burst, obstacles, turnBack }) {
  return function stroll(w, input, dt) {
    const run = input.fast, pace = run ? 7 : 3.4;
    const f = [-Math.sin(state.yaw), -Math.cos(state.yaw)], gx = (f[0] * input.y - f[1] * input.x) * pace, gz = (f[1] * input.y + f[0] * input.x) * pace;
    const hold = w.down ? 8 : 0.9; // hardly any steering while off the ground
    w.v.x = damp(w.v.x, gx, hold, dt);
    w.v.z = damp(w.v.z, gz, hold, dt);
    if (w.down && input.up > 0) {
      w.v.y = 2.7;
      w.down = false;
      burst(w.at.toArray(), 5, 0.6);
    }
    w.at.x = clamp(w.at.x + w.v.x * dt, -limit, limit);
    w.at.z = clamp(w.at.z + w.v.z * dt, -limit, limit);
    // Nobody walks through a spacecraft.
    for (const o of obstacles(w.at.y)) {
      const dx = w.at.x - o[0], dz = w.at.z - o[1], d = Math.hypot(dx, dz) || 0.01;
      if (d < o[2]) (w.at.x = o[0] + (dx / d) * o[2]), (w.at.z = o[1] + (dz / d) * o[2]);
    }
    if (Math.abs(w.at.x) === limit || Math.abs(w.at.z) === limit) {
      if (Math.abs(w.at.x) === limit) w.v.x = 0;
      if (Math.abs(w.at.z) === limit) w.v.z = 0;
      turnBack(w.at.x, w.at.z, state.yaw + Math.PI);
    }
    const y = height(w.at.x, w.at.z);
    if (w.down) w.at.y = damp(w.at.y, y, 18, dt);
    else {
      w.v.y -= planet.gravity * dt;
      w.at.y += w.v.y * dt;
      if (w.at.y <= y) {
        w.at.y = y;
        w.down = true;
        burst(w.at.toArray(), 9, 0.9);
      }
    }
    const speed = Math.hypot(w.v.x, w.v.z);
    if (w.down) w.stride += speed * dt;
    if (w.down && speed > 0.3 && Math.floor(w.stride / 0.72) !== w.last) {
      w.last = Math.floor(w.stride / 0.72);
      const side = w.last % 2 ? 0.14 : -0.14, ux = w.v.x / speed, uz = w.v.z / speed, x = w.at.x - uz * side, z = w.at.z + ux * side;
      tracks.press([x - ux * 0.16, z - uz * 0.16], [x + ux * 0.16, z + uz * 0.16], 0.065, bare, 0);
      dust.throw(x, y + 0.04, z, w.v.x * 0.3, 0.3, w.v.z * 0.3, { life: 0.9, size: 0.12, grow: 0.5, alpha: 0.22 });
    }
  };
}
