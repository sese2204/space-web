// Builds and drives the 3D scene from the declarative body list, then exposes a
// small imperative API (flyTo / setPaused) for the HUD.
//
// Layout note: every planet hangs from an arm pivoting at the sun, turned to its
// heliocentric longitude for the current date. Anything defined relative to the
// arm (camera offsets, lighting, first-approach framing) is unaffected by the
// date. The overview blends the same arms into a readable, compressed map.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SUN_POSITION, SYSTEM_MAP } from './config.js';
import { OVERVIEW, BODIES } from './bodies.js';
import { buildSun, buildBody } from './builders.js';
import { createStarfield } from './starfield.js';
import { createMarkers } from './markers.js';
import { createCameraController } from './camera.js';
import { createStreaks } from './streaks.js';
import { createTextureQueue } from './textures.js';
import { longitude, orbitTrail } from './orbits.js';

const DAY = 86400000;
// How far past the end of the zoom, and for how long, before Earth lets go.
const PUSH = { wheel: 300, pinch: 70, ms: 400, rest: 350 };
const ZOOM_RATE = 1.1; // keyboard: e-folds per second
const FLAT_NORMAL = 0x8080ff;
const OPENING = { patience: 2600, hold: 350, seconds: 4.6 }; // ms, ms, s
const NIGHT_FILL = 0.022; // how much of a globe's own colour its night keeps on a visit
const UP = new THREE.Vector3(0, 1, 0);

export function createScene(canvas, labelHost, { frame, start, intro, asleep, onSelectPoi, onSelectBody, onZoomOut, onDate, onArrive }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 9000);

  const sunPos = new THREE.Vector3(...SUN_POSITION);
  // No distance falloff: outer planets stay legible, but each is lit from the
  // actual direction of the sun.
  const sunLight = new THREE.PointLight(0xfff4e6, 3.0, 0, 0);
  sunLight.position.copy(sunPos);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x14233f, 0.16));

  const textures = createTextureQueue(THREE);
  const sRGB = (t) => { t.colorSpace = THREE.SRGBColorSpace; return t; };

  let camCtl = null;
  const groupsById = {};
  const spinners = [];
  const placed = [];
  const pickables = []; // body meshes tagged with navIndex for click-to-fly
  const arms = {};      // planet id -> pivot at the sun
  const planets = [];   // { id, arm, group, parked, trail, sun }
  const fills = [];     // night-side glow of each globe but Earth
  const satellites = []; // hidden in the compressed overview
  const details = {};   // nav index -> sharper map, fetched on a close look
  let earthClouds = null, moon = null, sunTime;

  // Station definitions by nav index (0 = overview). Body stations resolve live.
  const stationDefs = new Array(1 + BODIES.length);

  BODIES.forEach((body, i) => {
    const navIndex = i + 1;
    body.navIndex = navIndex;
    const r = body.render;
    let group, mesh;

    if (r.kind === 'sun') {
      const built = buildSun(THREE, r.radius);
      group = built.group; mesh = built.mesh; sunTime = built.time;
      group.position.copy(sunPos);
      scene.add(group);
      const pos = sunPos.clone().multiplyScalar(body.camera.factor);
      pos.y += 26;
      stationDefs[navIndex] = { fixed: { pos, look: sunPos.clone(), radius: r.radius, min: body.camera.min, max: body.camera.max } };
    } else {
      const home = r.parent || (body.id === 'moon' ? 'earth' : body.id);
      const sun = arms[home]?.userData.sun || new THREE.Vector3(-1, 0, 0);
      const built = buildBody(THREE, textures.group(body.id, { lazy: !!r.parent, first: r.first }), sRGB, body, sun);
      group = built.group; mesh = built.mesh;
      group.position.fromArray(r.position);
      if (r.tone) textures.hold(mesh.material.map, r.tone);
      if (mesh.material.normalMap) textures.hold(mesh.material.normalMap, FLAT_NORMAL);
      if (built.clouds) earthClouds = built.clouds;
      if (built.fill) fills.push({ navIndex, fill: built.fill });
      if (r.detail) details[navIndex] = { ...r.detail, mesh, usual: Math.hypot(...body.camera.offset) };
      let arm = arms[home];
      if (r.parent) {
        groupsById[r.parent].add(group);
        satellites.push(group);
      } else {
        group.position.sub(sunPos);
        if (body.id === 'moon') moon = { group, parked: group.position.clone() };
        else {
          arm = arms[body.id] = new THREE.Group();
          arm.position.copy(sunPos);
          arm.userData.sun = sun;
          const trail = orbitTrail(THREE);
          arm.add(trail);
          scene.add(arm);
          planets.push({ id: body.id, presence: 1, arm, group, trail, sun, parked: group.position.clone(), radius: r.radius });
        }
        arm.add(group);
      }
      // Stand on the sunward side, showing a gibbous rather than a half disk.
      const offset = new THREE.Vector3(...body.camera.offset);
      if (offset.x >= 0) offset.applyAxisAngle(UP, -0.5);
      // Night side, slightly above and in front: see camera.js.
      const approach = new THREE.Vector3(5, 1.6, 4.2).multiplyScalar(r.radius);
      stationDefs[navIndex] = { group, arm, offset, approach, radius: r.radius, min: body.camera.min, max: body.camera.max };
    }
    groupsById[body.id] = group;

    // Meshes only; moons attach to their parent group later in the loop, so
    // each traverse tags just this body's meshes.
    group.traverse((obj) => {
      if (obj.isMesh && !obj.userData.decor) { obj.userData.navIndex = navIndex; pickables.push(obj); }
    });

    const spinTarget = r.kind === 'sun' ? group : (body.pois ? group : (mesh || group));
    // Frame the Amazon, Apollo 11, Jezero and the Great Red Spot on arrival.
    if (r.longitudeOffset) spinTarget.rotation.y += THREE.MathUtils.degToRad(r.longitudeOffset);
    if (r.spin) spinners.push({ obj: spinTarget, spin: r.spin, navIndex, face: spinTarget.rotation.y });
    placed.push({ body, group });
  });

  // --- date and overview layout ---
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let date = Date.now(), dateFrom = date, shownDay;
  let running = !still, homing = false; // the overview's clock; on its way to today
  let map = start === 0 ? 1 : 0, mapFrom = map; // 0 = parked at a body, 1 = overview
  let enlarge = 1;
  let home = null; // planet whose neighbourhood we are in; null in the overview
  const spot = new THREE.Vector3();
  function layout() {
    for (const p of planets) {
      const [orbit, size] = SYSTEM_MAP[p.id];
      p.arm.rotation.y = longitude(p.id, date);
      p.group.position.lerpVectors(p.parked, spot.set(orbit, 0, 0), map);
      // Real conjunctions would park oversized neighbours behind the subject, so
      // the others recede unless the whole system is in view.
      const presence = !home || p.id === home ? 1 : 0;
      p.presence = THREE.MathUtils.lerp(p.from ?? presence, presence, camCtl?.progress() ?? 1);
      p.group.visible = p.presence > 0.01;
      p.group.scale.setScalar(Math.max(0.001, p.presence) * THREE.MathUtils.lerp(1, size * enlarge / p.radius, map));
      p.trail.visible = map > 0.02;
      p.trail.material.opacity = map * 0.8;
      p.trail.scale.setScalar(THREE.MathUtils.lerp(p.parked.x, orbit, map));
      p.sun.copy(p.group.position).negate().normalize().applyAxisAngle(UP, p.arm.rotation.y);
    }
    const [orbit, size] = SYSTEM_MAP.earth;
    moon.group.position.lerpVectors(moon.parked, spot.set(orbit + size * enlarge * 1.6, 4, -14), map);
    const earth = planets.find((p) => p.id === 'earth').presence;
    moon.group.visible = earth > 0.01;
    moon.group.scale.setScalar(Math.max(0.001, earth) * THREE.MathUtils.lerp(1, 2.4 * enlarge, map));
    for (const group of satellites) group.visible = map < 0.45;
  }

  // Widest the compressed map may get before the vertical extent would clip.
  const fitRatio = () => {
    const { width, height } = frame.getBoundingClientRect();
    return height > width ? 1.13 : THREE.MathUtils.clamp(height / width, 0.62, 1);
  };
  function resolveStation(i) {
    const d = stationDefs[i];
    if (i === 0) {
      const { elevation, distance, min, max } = OVERVIEW.camera;
      const a = THREE.MathUtils.degToRad(elevation);
      const pos = new THREE.Vector3(0, Math.sin(a), Math.cos(a)).multiplyScalar(distance * fitRatio()).add(sunPos);
      // Aim nearer than the sun: perspective makes the close half look larger.
      const look = sunPos.clone().add(new THREE.Vector3(0, 0, 95));
      return { pos, look, min, max };
    }
    if (d.fixed) return d.fixed;
    const look = d.group.getWorldPosition(new THREE.Vector3());
    const pos = d.offset.clone().applyAxisAngle(UP, d.arm.rotation.y).add(look);
    return { pos, look, radius: d.radius, min: d.min, max: d.max };
  }
  const approachTo = (i) => {
    const d = stationDefs[i];
    return d?.approach?.clone().applyAxisAngle(UP, d.arm.rotation.y);
  };
  const homeOf = (i) => {
    if (!i) return null;
    const { id, render } = BODIES[i - 1];
    return id === 'moon' ? 'earth' : render.parent || id;
  };
  home = homeOf(start);
  layout();

  const sky = createStarfield(THREE, textures.group('sky'), sRGB);
  scene.add(sky.group);
  const streaks = createStreaks(THREE);
  scene.add(streaks.object);

  const controls = new OrbitControls(camera, renderer.domElement);
  camCtl = createCameraController(THREE, controls, resolveStation(start));

  let targetStation = start;
  const earthIndex = 1 + BODIES.findIndex(b => b.id === 'earth');
  // Leaving Earth takes a deliberate push past the end, never a stray tick.
  let push = null, returning = false;
  function continueOut(amount, needed) {
    const now = performance.now();
    if (amount <= 0 || targetStation !== earthIndex || camCtl.isFlying() ||
        controls.getDistance() < .999*controls.maxDistance) { push = null; return; }
    if (!push || now - push.last > PUSH.rest) push = { began: now, sum: 0 };
    push.last = now;
    push.sum += amount;
    if (push.sum < needed || now - push.began < PUSH.ms) return;
    push = null;
    returning = true;
    // The globe's orientation and its sunlight as the camera sees them.
    const eye = camera.getWorldQuaternion(new THREE.Quaternion()).invert(), earth = groupsById.earth;
    const turn = eye.clone().multiply(earth.getWorldQuaternion(new THREE.Quaternion()));
    const sun = sunPos.clone().sub(earth.getWorldPosition(new THREE.Vector3())).normalize().applyQuaternion(eye);
    const centre = earth.getWorldPosition(new THREE.Vector3()), box = canvas.getBoundingClientRect();
    const radius = BODIES[earthIndex - 1].render.radius / camera.position.distanceTo(centre);
    const size = radius / Math.sqrt(1 - radius * radius) * box.height / 2 * camera.projectionMatrix.elements[5];
    centre.project(camera);
    // Where it stands on the page, in pixels, and how large.
    const at = [box.left + (centre.x + 1) * box.width / 2, box.top + (1 - centre.y) * box.height / 2, size];
    onZoomOut?.({ turn: turn.toArray(), sun: sun.toArray(), at });
  }
  canvas.addEventListener('wheel', e => {
    if (!e.ctrlKey) continueOut(e.deltaY * (e.deltaMode ? 16 : 1), PUSH.wheel);
  }, { passive:true });
  let previousSpan;
  canvas.addEventListener('touchmove', e => {
    const [a,b] = e.touches;
    if (e.touches.length !== 2) return;
    const span = Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    if (previousSpan) continueOut(previousSpan - span, PUSH.pinch);
    previousSpan = span;
  }, { passive:true });
  canvas.addEventListener('touchend', () => { previousSpan = undefined; });
  // Arrow keys turn the globe and + / - zoom, wherever the focus is.
  const keys = new Set(), steer = [0, 0, 0];
  const keyMoves = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0],
    Equal: [0, 0, -1], NumpadAdd: [0, 0, -1], Minus: [0, 0, 1], NumpadSubtract: [0, 0, 1] };
  window.addEventListener('keydown', e => {
    if (paused || !keyMoves[e.code] || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    keys.add(e.code);
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  function steerWithKeys(frames) {
    const held = [0, 1, 2].map(n => [...keys].reduce((sum, key) => sum + keyMoves[key][n], 0));
    const ease = still ? 1 : 1 - Math.exp(-.16 * frames);
    held.forEach((v, n) => { steer[n] += (v - steer[n]) * ease; });
    if (Math.hypot(...steer) < .002) return;
    const dt = frames / 60;
    const rate = camCtl.keyTurn() * dt;
    camCtl.turn(steer[0] * rate, steer[1] * rate, Math.exp(steer[2] * ZOOM_RATE * dt));
  }

  const markers = createMarkers(THREE, labelHost, placed, onSelectPoi, onSelectBody);

  // --- click-to-fly: pick a body directly in the 3D view ---
  const CLICK_SLOP_PX = 6; // beyond this it's an orbit drag, not a click
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const pointerDown = { x: 0, y: 0, id: -1 };

  function pickBody(clientX, clientY) {
    pointerNdc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(pickables, false);
    const hit = hits.find(({ object }) => {
      const { group } = placed[object.userData.navIndex - 1];
      return group.visible && group.parent.visible;
    });
    if (hit) return hit.object.userData.navIndex;
    if (targetStation !== 0 || camCtl.isFlying()) return null;
    // Snap near misses to the closest projected centre for touch input.
    let best = null, distance = 20;
    const screen = new THREE.Vector3();
    for (const { group, body } of placed) {
      if (body.parentNav || body.id === 'moon') continue;
      group.getWorldPosition(screen).project(camera);
      if (Math.abs(screen.z) > 1) continue;
      const d = Math.hypot((screen.x-pointerNdc.x)*innerWidth/2, (screen.y-pointerNdc.y)*innerHeight/2);
      if (d < distance) { distance = d; best = body.navIndex; }
    }
    return best;
  }

  canvas.addEventListener('pointerdown', (e) => {
    pointerDown.x = e.clientX; pointerDown.y = e.clientY; pointerDown.id = e.pointerId;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointerDown.id) return;
    if (Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) > CLICK_SLOP_PX) return;
    const navIndex = pickBody(e.clientX, e.clientY);
    if (navIndex != null && onSelectBody) onSelectBody(navIndex);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) return; // mid-drag — leave the grab cursor alone
    canvas.style.cursor = pickBody(e.clientX, e.clientY) != null ? 'pointer' : '';
  });

  const tmp = new THREE.Vector2();
  let raf = 0;
  let last = 0, paused = false, opening = false;
  let overviewRatio, baseTan = 0, clear = { left: 0, right: 0, top: 0, bottom: 0 };
  function frameCamera() {
    // The canvas is full bleed. Point the optical axis into the clear space
    // between navigation and actions, keeping pointer/ray coordinates intact.
    const w = window.innerWidth, h = window.innerHeight;
    const rect = clear = frame.getBoundingClientRect();
    const extent = Math.max(1, Math.min(rect.width, rect.height));
    const ratio = fitRatio();
    // Planets keep a tappable size on narrow screens.
    enlarge = THREE.MathUtils.clamp(760 / rect.width, 1, 1.6);
    if (targetStation === 0 && overviewRatio && ratio !== overviewRatio && !camCtl.isFlying())
      camera.position.sub(controls.target).multiplyScalar(ratio / overviewRatio).add(controls.target);
    overviewRatio = ratio;
    if (map) layout();
    baseTan = Math.tan(THREE.MathUtils.degToRad(21)) * h / extent;
    camera.setViewOffset(w, h, (w - rect.width) / 2 - rect.left, (h - rect.height) / 2 - rect.top, w, h);
  }
  function lens(warp) {
    // Widen the view at speed, and trade near-plane reach for depth precision
    // when the whole system is in frame.
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(baseTan * (1 + 0.5 * warp)));
    camera.near = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.003, 0.1, 5);
    camera.updateProjectionMatrix();
  }
  const resize = new ResizeObserver(frameCamera);
  resize.observe(frame);
  frameCamera();

  function travel(navIndex, options) {
    targetStation = navIndex;
    mapFrom = map;
    for (const p of planets) p.from = p.presence;
    home = homeOf(navIndex);
    dateFrom = date;
    homing = false;
    if (still) {
      // Without a flight no frame would lay out the new neighbourhood.
      date = Date.now();
      map = navIndex === 0 ? 1 : 0;
      layout();
      wasFlying = true;
    }
    camCtl.flyTo(() => resolveStation(navIndex), { approach: approachTo(navIndex), ...options });
  }
  // A globe that has been spinning unseen turns its best side back to the
  // visitor on the way in, and lands exactly on it.
  let facing = null;
  function face(navIndex) {
    const spinner = spinners.find((s) => s.navIndex === navIndex);
    if (!spinner) return;
    const gap = spinner.face - spinner.obj.rotation.y;
    facing = { spinner, gap: Math.atan2(Math.sin(gap), Math.cos(gap)), done: 0 };
  }
  function spin(frames) {
    if (facing) {
      const { spinner, gap, done } = facing, now = camCtl.progress();
      spinner.obj.rotation.y += gap * (now - done);
      facing.done = now;
    }
    // A globe under the finger waits, or its ground would slide away.
    if (!camCtl.isHeld()) for (const s of spinners) if (s !== facing?.spinner) s.obj.rotation.y += s.spin * frames;
    if (facing && !camCtl.isFlying()) facing = null;
  }
  let wasFlying = false;
  function advance(frames) {
    const target = targetStation === 0 ? 1 : 0;
    if (map !== target || camCtl.isFlying() || wasFlying) {
      // Every journey ends today, however far the overview's clock had run.
      date = THREE.MathUtils.lerp(dateFrom, Date.now(), camCtl.progress());
      map = camCtl.isFlying() ? THREE.MathUtils.lerp(mapFrom, target, camCtl.progress()) : target;
      layout();
    } else if (map === 1 && homing) {
      const gap = Date.now() - date;
      date += still ? gap : gap * (1 - Math.exp(-.09 * frames));
      homing = Math.abs(gap) > DAY / 50;
      layout();
    } else if (map === 1 && running) {
      date += frames / 60 * DAY; // one day per second
      layout();
    }
    const day = targetStation === 0 ? Math.floor(date / DAY) : null;
    if (day !== shownDay) { shownDay = day; onDate?.(day === null ? null : date); }
    const flying = camCtl.isFlying();
    if (wasFlying && !flying) { onArrive?.(); spread(); }
    wasFlying = flying;
  }

  // Close up, the everyday map turns to blur. Fetch the sharper one just then.
  function sharpen() {
    const detail = details[targetStation];
    if (!detail || detail.asked || camCtl.isFlying() || controls.getDistance() > detail.usual * .72) return;
    detail.asked = true;
    const queue = textures.group('detail/' + detail.map, { lazy: true });
    const map = sRGB(queue.load(new URL('../media/maps/' + detail.map, import.meta.url).href));
    map.anisotropy = 4;
    if (detail.shift) { map.wrapS = THREE.RepeatWrapping; map.offset.x = detail.shift; }
    textures.start('detail/' + detail.map).then(() => {
      if (!map.image) return;
      const { material } = detail.mesh, old = material.map;
      material.map = map;
      // Match the everyday map's colour and relief so the swap reads as focus.
      if (detail.tint) material.color.setRGB(...detail.tint);
      if (detail.bump) material.bumpScale = detail.bump;
      old.dispose();
    });
  }

  const tick = (now = performance.now()) => {
    const frames = last ? Math.min((now - last) * 0.06, 6) : 1;
    last = now;
    raf = requestAnimationFrame(tick);
    const w = window.innerWidth, h = window.innerHeight;
    if (w > 0 && h > 0) {
      const sz = renderer.getSize(tmp);
      if (Math.abs(sz.x - w) > 1 || Math.abs(sz.y - h) > 1) {
        renderer.setSize(w, h);
        frameCamera();
      }
    }
    steerWithKeys(frames);
    camCtl.update(frames);
    advance(frames);
    sharpen();
    spin(frames);
    if (earthClouds) {
      earthClouds.rotation.y += 0.00022 * frames;
      // The cloud map is coarse, so it thins out before its grain shows.
      const { usual } = details[earthIndex];
      earthClouds.material.opacity = targetStation === earthIndex
        ? THREE.MathUtils.lerp(.4, .85, THREE.MathUtils.smoothstep(controls.getDistance(), usual * .55, usual * .9)) : .85;
    }
    sunTime.value += frames / 60;
    // Only the globe being visited, and only on arrival: the way in past its
    // night side stays a thin crescent.
    for (const { navIndex, fill } of fills) {
      const goal = navIndex === targetStation && !camCtl.isFlying() ? NIGHT_FILL : 0;
      fill.value += (goal - fill.value) * (still ? 1 : 1 - Math.exp(-.04 * frames));
    }
    const warp = camCtl.warp();
    lens(warp);
    sky.update(camera);
    streaks.update(camera, camCtl.heading, warp, frames);
    camera.updateMatrixWorld();
    markers.update(camera, targetStation, opening || camCtl.isFlying(), w, h, clear);
    renderer.render(scene, camera);
  };

  // Only the place in view is fetched at first. The rest follows once the camera
  // has landed, unless a trip needs the line or the visitor is saving data.
  const loadAround = (navIndex) => Promise.all([...new Set([homeOf(navIndex), BODIES[navIndex - 1].id])].map(textures.start));
  const loadMoons = (navIndex) => Promise.all(BODIES.filter((b) => homeOf(b.navIndex) === homeOf(navIndex)).map((b) => textures.start(b.id)));
  const spread = () => navigator.connection?.saveData || textures.trickle(() => !paused && !opening && !camCtl.isFlying());
  // Behind an open trip or photo the globe leaves the whole line to it.
  let sleepers = [];
  const awake = () => (paused || asleep ? new Promise((wake) => sleepers.push(wake)) : Promise.resolve());
  // Opening shot: hold on the night side, then cross into daylight.
  opening = !!intro && start !== 0 && !still;
  const first = awake().then(() => (start ? textures.glimpse(BODIES[start - 1].id) : textures.startAll()));
  first.then(awake).then(() => start && loadAround(start)).then(awake).then(() => textures.start('sky')).then(awake).then(() => start && loadMoons(start)).then(spread);
  if (opening) {
    const S = resolveStation(start);
    const R = BODIES[start - 1].render.radius;
    camera.position.set(9.5, 2.2, 4).multiplyScalar(R).applyAxisAngle(UP, stationDefs[start].arm.rotation.y).add(S.look);
    controls.maxDistance = 9000;
    controls.enabled = false;
    const begin = () => {
      if (!opening) return;
      opening = false;
      travel(start, { seconds: OPENING.seconds });
    };
    Promise.race([first, new Promise((done) => setTimeout(done, OPENING.patience))]).then(() => setTimeout(begin, OPENING.hold));
  } else onArrive?.();
  tick();

  return {
    flyTo(navIndex) {
      opening = false;
      if (navIndex === 0) textures.startAll();
      else loadAround(navIndex).then(() => loadMoons(navIndex));
      travel(navIndex);
      face(navIndex);
    },
    /** Back to the usual view of the place we are already at. */
    recenter() {
      if (opening || camCtl.isFlying()) return;
      travel(targetStation, { swing: true, approach: null, seconds: 1.1 });
    },
    setRunning(value) { running = value; homing = false; },
    today() { homing = true; },
    setPaused(value) {
      asleep = false;
      if (!value) sleepers.splice(0).forEach((wake) => wake());
      if (paused === value) return;
      paused = value;
      keys.clear();
      // Coming back from the zoom out, close in again so that the next small
      // scroll has somewhere to go.
      if (!paused && returning) {
        returning = false;
        travel(targetStation, { swing: true, approach: null, seconds: 1.4 });
      }
      if (paused) cancelAnimationFrame(raf);
      else { last = 0; tick(); spread(); }
    },
    dispose() { resize.disconnect(); cancelAnimationFrame(raf); controls.dispose(); renderer.dispose(); },
  };
}
