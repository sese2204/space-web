// The camera of a free exploration: behind a craft, inside a helmet, and the
// short flight between the two.
import * as T from 'three';
import { heading } from './physics.js';

const views = { eagle: [20, 1], viking: [8.5, 0.5], rover: [6.6, 0.5], heli: [3.4, 0.15] }; // metres behind and above
const BOW = 0.34; // radians a walker looks down at a stone within reach
const WIDE = 56; // degrees
const EASY = 6, SWIFT = 19; // metres per second between which a drive begins to feel fast
const { clamp, damp, smootherstep } = T.MathUtils;

/** `calm`: no shaking, no widening and no flights, for those who ask for less motion. */
export function createChase(camera, shape, state, calm) {
  const look = new T.Vector3(), eye = new T.Vector3(), focus = new T.Vector3(), turned = new T.Quaternion();
  let swing = null, jolt = 0, bow = 0, rush = 0, flight = null, seen = false;
  function walk(w, dt, near) {
    eye.copy(w.at).setY(w.at.y + 1.72 + (w.down ? 0.045 * Math.sin((w.stride / 0.72) * Math.PI) : 0));
    camera.position.copy(eye);
    bow = damp(bow, near ? clamp(BOW - state.pitch, 0, BOW) : 0, 3, dt);
    camera.rotation.set(-state.pitch - bow, state.yaw, 0.006 * Math.sin((w.stride / 1.44) * Math.PI), 'YXZ');
    camera.fov = damp(camera.fov, WIDE, 3, dt);
    focus.copy(w.at);
  }
  function follow(u, dt, clock) {
    const b = u.body, [far, lift] = views[u.type], fast = Math.hypot(...b.v);
    let yaw = state.yaw;
    if (u.id === 'rover') {
      // At speed the view sinks, falls back and turns a little later than the rover.
      rush = damp(rush, calm ? 0 : clamp((fast - EASY) / (SWIFT - EASY), 0, 1), 1.6, dt);
      const goal = heading(b.q) + Math.PI;
      swing ??= goal;
      swing += Math.atan2(Math.sin(goal - swing), Math.cos(goal - swing)) * (1 - Math.exp(-(4.5 - 1.4 * rush) * dt));
      // Left alone for a moment while driving, the view returns behind the rover.
      if (performance.now() - (state.looked || 0) > 1600 && Math.hypot(b.v[0], b.v[2]) > 2) {
        state.yaw = Math.atan2(Math.sin(state.yaw), Math.cos(state.yaw)) * Math.exp(-1.8 * dt);
        state.pitch = damp(state.pitch, 0.24, 1.2, dt);
      }
      yaw = swing + state.yaw;
    } else rush = 0;
    const pitch = clamp(state.pitch - 0.1 * rush, -0.5, 1.45), d = far * state.zoom * (1 + 0.14 * rush) * Math.max(1, 0.8 / camera.aspect);
    focus.set(...b.at);
    look.copy(focus).setY(focus.y + lift + 0.25 * rush);
    eye.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d).add(look);
    eye.y = Math.max(eye.y, shape.bare(eye.x, eye.z) + 0.35);
    camera.position.copy(eye);
    camera.lookAt(look);
    jolt *= Math.exp(-5 * dt);
    if (!calm) {
      const near = b.at[1] - shape.height(b.at[0], b.at[2]);
      const shake = u.type === 'eagle' || u.type === 'viking' ? b.thrust * 0.0016 * clamp(1.6 - near / 40, 0.3, 1.6) : fast * 0.00012;
      // Hitting the ground is felt: the view dips and rings for a moment.
      camera.position.y -= jolt * 0.35 * Math.cos(clock * 21) * (d / 8);
      camera.rotation.z += jolt * 0.018 * Math.sin(clock * 27);
      camera.rotation.x += Math.sin(clock * 71) * shake;
      camera.rotation.y += Math.sin(clock * 83 + 1) * shake;
    }
    camera.fov = damp(camera.fov, WIDE + (u.id === 'rover' ? 15 * rush : calm ? 0 : Math.min(16, fast * 0.5)), 3, dt);
  }
  /** Carries the view from where it was to where it belongs now. */
  function fly(dt) {
    flight.t += dt;
    const k = smootherstep(flight.t / flight.lasts, 0, 1), { position, quaternion } = camera;
    turned.copy(quaternion);
    position.lerpVectors(flight.from, position, k);
    position.y = Math.max(position.y + flight.high * Math.sin(Math.PI * k), shape.bare(position.x, position.z) + 0.5);
    quaternion.slerpQuaternions(flight.turn, turned, k);
    // The fine ground moves over while the view is high up.
    if (k < 0.5) focus.copy(flight.focus);
    if (k >= 1) flight = null;
  }
  return {
    /** Where the fine ground, stones and shadows belong. */
    focus,
    /** `near`: a walker has something at hand to look down at. */
    aim(u, dt, clock, near) {
      u.id === 'walk' ? walk(u, dt, near) : follow(u, dt, clock);
      if (flight) fly(dt);
      seen = true;
    },
    jolt: (n) => (jolt = Math.max(jolt, n)),
    /** Starts behind the craft again. */
    reset: () => (swing = null),
    /** Call before the craft in use changes: the view then flies over instead of cutting. */
    leave(to) {
      jolt = 0;
      swing = null;
      if (calm || !seen) return;
      const far = Math.hypot(to[0] - focus.x, to[2] - focus.z);
      flight = { t: 0, lasts: 0.6 + Math.min(0.7, far / 320), high: Math.min(36, far * 0.16), from: camera.position.clone(), turn: camera.quaternion.clone(), focus: focus.clone() };
    },
  };
}
