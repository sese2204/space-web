// OrbitControls wrapper with cinematic flights between camera stations. A
// station is a resolver returning { pos, look, min, max }, called on every
// frame of the flight, so destinations may move while we travel.
// Without a globe under the finger a drag across the window is just over half a
// turn. The same rate caps distant globes, which would otherwise spin wildly.
const OPEN_TURN = 1.1 * Math.PI;
const POLE = 0.4; // near a pole the ground barely moves, so stop chasing it
const FLICK_MS = 80, GLIDE = 4.5; // a flick keeps turning, and dies away at this rate
const KEY_TURN = 1.3, KEY_PX = 584; // arrow keys: radians, and pixels of ground, per second

/** Radians of orbit that move the ground nearest the camera by one pixel. */
export function turnPerPixel(distance, radius, height, fov) {
  const open = OPEN_TURN / Math.max(1, height);
  if (!radius) return open;
  const focal = height / 2 / Math.tan((fov * Math.PI) / 360);
  return Math.min(open, Math.max(0, distance - radius) / (radius * focal));
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);

export function createCameraController(THREE, controls, station0) {
  const camera = controls.object;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flight = null;
  const fingers = new Map();
  let slip = [0, 0]; // radians per second left over from a flick
  const from = new THREE.Vector3();
  const lookFrom = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const previous = new THREE.Vector3();
  const around = new THREE.Spherical();
  const heading = new THREE.Vector3(0, 0, -1);

  // Turning is done here: the built-in damping lets the ground trail the finger.
  controls.enableRotate = false;
  controls.zoomSpeed = 0.85;
  // Sliding a planet sideways only ever lost it behind the panels.
  controls.enablePan = false;
  controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
  let radius = station0.radius;
  controls.target.copy(station0.look);
  controls.minDistance = station0.min;
  controls.maxDistance = station0.max;
  camera.position.copy(station0.pos);

  // `approach` is an optional offset from the destination: the path swings past
  // it, so a planet first appears as a backlit crescent before it turns to day.
  // `swing` circles the destination instead, for a return to the usual view.
  function flyTo(resolve, { approach, seconds, swing } = {}) {
    slip = [0, 0];
    from.copy(camera.position);
    lookFrom.copy(controls.target);
    const distance = from.distanceTo(resolve().pos);
    flight = {
      resolve,
      approach,
      swing: swing && new THREE.Spherical().setFromVector3(a.subVectors(from, lookFrom)),
      t: 0,
      distance,
      seconds: still ? 0 : seconds || THREE.MathUtils.clamp(1.3 + Math.log10(1 + distance) * 0.62, 1.5, 3.4),
    };
    controls.enabled = false;
    // Widen bounds while travelling so the path isn't clamped mid-flight.
    controls.minDistance = 0.1;
    controls.maxDistance = 9000;
  }

  function update(frames) {
    if (flight) {
      const { resolve, approach, swing, seconds, distance } = flight;
      flight.t = seconds ? Math.min(1, flight.t + frames / 60 / seconds) : 1;
      const S = resolve();
      const k = ease(flight.t),
        n = 1 - k;
      previous.copy(camera.position);
      if (swing) {
        around.setFromVector3(a.subVectors(S.pos, S.look));
        const turn = Math.atan2(Math.sin(around.theta - swing.theta), Math.cos(around.theta - swing.theta));
        around.set(
          THREE.MathUtils.lerp(swing.radius, around.radius, k),
          THREE.MathUtils.lerp(swing.phi, around.phi, k),
          swing.theta + turn * k,
        );
        controls.target.lerpVectors(lookFrom, S.look, k);
        camera.position.setFromSpherical(around).add(controls.target);
      } else {
        // Cubic path: climb out of the plane, then swing in past the night side.
        a.lerpVectors(from, S.pos, 0.3);
        a.y += Math.min(distance * 0.3, 170);
        if (approach) b.copy(S.look).add(approach);
        else b.lerpVectors(from, S.pos, 0.85).setY(S.pos.y + Math.min(distance * 0.12, 60));
        camera.position
          .set(0, 0, 0)
          .addScaledVector(from, n * n * n)
          .addScaledVector(a, 3 * n * n * k)
          .addScaledVector(b, 3 * n * k * k)
          .addScaledVector(S.pos, k * k * k);
        // Turn towards the destination before covering most of the distance.
        controls.target.lerpVectors(lookFrom, S.look, 1 - (1 - k) ** 3);
      }
      if (camera.position.distanceToSquared(previous) > 1e-6)
        heading.copy(camera.position).sub(previous).normalize();
      if (flight.t === 1) {
        flight = null;
        controls.enabled = true;
        controls.minDistance = S.min;
        controls.maxDistance = S.max;
        radius = S.radius;
      }
    } else if (!fingers.size && Math.hypot(...slip) > 0.004) {
      const dt = frames / 60;
      turn(slip[0] * dt, slip[1] * dt, 1);
      slip = slip.map((v) => v * Math.exp(-GLIDE * dt));
    }
    controls.update();
  }

  const perPixel = () => turnPerPixel(controls.getDistance(), radius, controls.domElement.clientHeight, camera.fov);
  /** The arrow keys' speed in radians per second, slower close to the ground. */
  const keyTurn = () => Math.min(KEY_TURN, KEY_PX * perPixel());

  const surface = controls.domElement;
  const drop = (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    fingers.delete(e.pointerId);
    // Stopping before letting go means "stay here".
    if (still || fingers.size || e.timeStamp - last.timeStamp > FLICK_MS) slip = [0, 0];
  };
  surface.addEventListener('pointerdown', (e) => {
    slip = [0, 0];
    if (e.button === 1) return; // the wheel button zooms
    surface.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e);
  });
  surface.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    fingers.set(e.pointerId, e);
    if (fingers.size > 1 || flight) return;
    // The ground circles the axis more tightly away from the equator.
    const lean = Math.max(POLE, Math.sin(controls.getPolarAngle()));
    const moved = [((e.clientX - last.clientX) * perPixel()) / lean, (e.clientY - last.clientY) * perPixel()];
    const took = Math.max(8, e.timeStamp - last.timeStamp) / 1000;
    turn(...moved, 1);
    slip = slip.map((v, i) => v * 0.5 + (moved[i] / took) * 0.5);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) surface.addEventListener(type, drop);

  /** Turns around the subject and scales the distance. */
  function turn(across, up, scale) {
    if (flight) return;
    around.setFromVector3(a.subVectors(camera.position, controls.target));
    around.theta -= across;
    around.phi = THREE.MathUtils.clamp(around.phi - up, 0.06, Math.PI - 0.06);
    around.radius = THREE.MathUtils.clamp(around.radius * scale, controls.minDistance, controls.maxDistance);
    camera.position.setFromSpherical(around).add(controls.target);
  }

  return {
    flyTo,
    turn,
    keyTurn,
    update,
    heading,
    isFlying: () => !!flight,
    isHeld: () => fingers.size > 0,
    progress: () => (flight ? ease(flight.t) : 1),
    // 0 at rest, 1 at top speed on an interplanetary leg.
    warp: () => (flight ? Math.sin(Math.PI * flight.t) ** 2 * Math.min(1, flight.distance / 260) : 0),
  };
}
