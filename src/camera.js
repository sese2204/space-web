// OrbitControls wrapper with cinematic flights between camera stations. A
// station is a resolver returning { pos, look, min, max }, called on every
// frame of the flight, so destinations may move while we travel.
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);

export function createCameraController(THREE, controls, station0) {
  const camera = controls.object;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flight = null;
  const from = new THREE.Vector3();
  const lookFrom = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const previous = new THREE.Vector3();
  const heading = new THREE.Vector3(0, 0, -1);

  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.85;
  controls.panSpeed = 0.6;
  controls.screenSpacePanning = true;
  controls.target.copy(station0.look);
  controls.minDistance = station0.min;
  controls.maxDistance = station0.max;
  camera.position.copy(station0.pos);

  // `approach` is an optional offset from the destination: the path swings past
  // it, so a planet first appears as a backlit crescent before it turns to day.
  function flyTo(resolve, { approach, seconds } = {}) {
    from.copy(camera.position);
    lookFrom.copy(controls.target);
    const distance = from.distanceTo(resolve().pos);
    flight = {
      resolve,
      approach,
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
      const { resolve, approach, seconds, distance } = flight;
      flight.t = seconds ? Math.min(1, flight.t + frames / 60 / seconds) : 1;
      const S = resolve();
      const k = ease(flight.t),
        n = 1 - k;
      previous.copy(camera.position);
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
      if (camera.position.distanceToSquared(previous) > 1e-6)
        heading.copy(camera.position).sub(previous).normalize();
      if (flight.t === 1) {
        flight = null;
        controls.enabled = true;
        controls.minDistance = S.min;
        controls.maxDistance = S.max;
      }
    }
    controls.update();
  }

  return {
    flyTo,
    update,
    heading,
    isFlying: () => !!flight,
    progress: () => (flight ? ease(flight.t) : 1),
    // 0 at rest, 1 at top speed on an interplanetary leg.
    warp: () => (flight ? Math.sin(Math.PI * flight.t) ** 2 * Math.min(1, flight.distance / 260) : 0),
  };
}
