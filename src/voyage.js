import { instruments } from './instruments.js';
import { createOverlay } from './overlay.js';
import * as T from 'three';
import { BODIES } from './bodies.js';
import { PTEX, TEX } from './config.js';

const PICTURE = 2560; // longest side of a saved picture, in pixels

export const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export const smooth = (x, a, b) => T.MathUtils.smoothstep(x, a, b);
export function random(seed = 31) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

export function globe(radius, name, detail = true) {
  const spec = BODIES.find((b) => b.id === name)?.render;
  const maps = { earth: 'earth.webp', mars: 'viking.webp', moon: 'lroc_color_2k.jpg', mercury: 'mercury.webp', pluto: 'pluto.webp' };
  const url =
    detail && maps[name]
      ? './media/maps/' + maps[name]
      : (spec?.base === 'LRO' ? './media/maps/' : spec?.base === 'TEX' ? TEX : PTEX) + (spec?.tex?.map || 'sunmap.jpg');
  const map = new T.TextureLoader().load(url);
  map.colorSpace = T.SRGBColorSpace;
  const Material = name === 'sun' ? T.MeshBasicMaterial : T.MeshStandardMaterial;
  return new T.Mesh(new T.SphereGeometry(radius, 96, 64), new Material({ map }));
}

// Round, soft-edged points; without a map they are drawn as squares.
function disc() {
  const n = 32,
    data = new Uint8Array(n * n * 4).fill(255);
  for (let i = 0; i < n * n; i++) {
    const r = Math.hypot((i % n) - 15.5, Math.floor(i / n) - 15.5) / 16;
    data[i * 4 + 3] = 255 * (1 - smooth(r, 0.35, 1));
  }
  const map = new T.DataTexture(data, n, n);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function particles(count, make, size, opacity = 1) {
  const positions = [],
    colors = [],
    rng = random();
  for (let i = 0; i < count; i++) {
    const [x, y, z, c] = make(rng, i);
    positions.push(x, y, z);
    colors.push(...new T.Color(c).toArray());
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return new T.Points(
    geo,
    new T.PointsMaterial({
      map: disc(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      size: size * 1.35, // offsets the softened edge
      opacity,
    }),
  );
}

export function stars() {
  return particles(
    6500,
    (r) => {
      const angle = r() * Math.PI * 2,
        y = r() * 2 - 1,
        a = Math.sqrt(1 - y * y);
      return [a * Math.cos(angle) * 400, y * 400, a * Math.sin(angle) * 400, r() > 0.08 ? 0x7287ac : 0xffedce];
    },
    0.44,
    0.75,
  );
}

// A field that takes text keeps every key; a slider does not.
export const typing = (el) => /SELECT|TEXTAREA/.test(el.tagName) || (el.tagName === 'INPUT' && el.type !== 'range');

function dispose(scene, renderer) {
  const resources = new Set();
  scene.traverse((obj) => {
    if (obj.isInstancedMesh) obj.dispose();
    if (obj.geometry) resources.add(obj.geometry);
    for (const mat of [].concat(obj.material || [])) {
      for (const v of Object.values(mat)) if (v?.isTexture) resources.add(v);
      resources.add(mat);
    }
  });
  resources.forEach((r) => r.dispose());
  renderer.dispose();
  renderer.forceContextLoss();
}

export async function mount(root, signal, item, open, start) {
  const factories = {
    flyby: () => import('./flyby.js'),
    weather: () => import('./weather.js'),
    voyager: () => import('./voyager.js'),
    compare: () => import('./comparison.js'),
    eva: () => import('./eva.js'),
    scale: () => import('./scale.js'),
    hole: () => import('./hole.js'),
    rings: () => import('./rings.js'),
    birthday: () => import('./birthday.js'),
    time: () => import('./timetravel.js'),
  };
  const { build } = await factories[item.type]();
  if (signal.aborted) return;
  root.innerHTML = `<section class="voyage">
    <canvas tabindex="0" aria-label="3D 시뮬레이션"></canvas>
    <div class="instrument"><small></small><h2></h2><p></p></div>
    <div class="deck">
      <div class="tools"></div>
      <div class="flight-track">
        <button class="play"></button>
        <input type="range" min="0" max="1" step=".001" aria-label="여행 진행도">
        <output></output>
        <button class="rate" aria-label="재생 속도">1×</button>
      </div>
    </div>
  </section>`;
  const q = (sel) => root.querySelector(sel);
  const canvas = q('canvas'),
    track = q('input'),
    play = q('.play');
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(52, 1, 0.005, 2000);
  const renderer = new T.WebGLRenderer({ canvas, antialias: item.type !== 'hole' });
  const background = () => renderer.setClearColor(0x010309);
  background();
  canvas.addEventListener('webglcontextrestored', background, { signal });
  const state = {
    p: item.type === 'time' ? 0 : start ?? 0,
    yaw: 0,
    pitch: 0,
    playing: !matchMedia('(prefers-reduced-motion: reduce)').matches && start == null,
  };
  const light = new T.DirectionalLight(0xfff4e7, 3);
  light.position.set(-5, 3, 3);
  scene.add(light, new T.HemisphereLight(0xc2d8ff, 0x252031, 0.47));
  function tool(title, click) {
    const button = document.createElement('button');
    button.textContent = title;
    button.onclick = () => click(button);
    q('.tools').append(button);
    return button;
  }
  function set(el, str) {
    if (el.textContent !== str) el.textContent = str;
  }
  function info(code, name, detail, value) {
    set(q('small'), '시뮬레이션  /  ' + code);
    set(q('h2'), name);
    set(q('p'), detail);
    set(q('output'), value);
  }
  let glide = null; // wheel input eases towards this progress
  function seek(p) {
    glide = null;
    state.p = clamp(p);
    state.playing = false;
  }
  let frame,
    previous,
    lastDraw = 0,
    owed = 0,
    lastView,
    trip,
    heavy = false;
  function resize() {
    const w = canvas.clientWidth || 1,
      h = canvas.clientHeight || 1;
    const budget = heavy || ['hole', 'weather'].includes(item.type) ? 850000 : 2500000;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(budget / (w * h))));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      trip?.dispose?.(); // while the renderer still knows its render targets
      dispose(scene, renderer);
    },
    { once: true },
  );
  trip = await build({ scene, camera, light, state, tool, info, seek, signal, item, canvas, open, root, renderer, start });
  if (signal.aborted) return;
  const updateSound = instruments(root, signal, state, item, () => trip.mark ?? Math.round(state.p * 1000), (callback) => {
    // A saved picture is drawn once at full size; the screen keeps its own.
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.max(renderer.getPixelRatio(), PICTURE / Math.max(w, h)));
    renderer.setSize(w, h, false);
    trip.update(state.p, state.p * trip.duration, 0);
    renderer.render(scene, camera);
    canvas.toBlob(callback, 'image/png');
    resize();
    lastView = '';
  });
  document.addEventListener('visibilitychange', () => updateSound(document.hidden), { signal });
  const overlay = trip.photo && createOverlay({ root, canvas, state, photo: trip.photo, open, signal });
  if (overlay) tool('실제 사진과 겹쳐 보기', () => {
    glide = null;
    slip = [0, 0];
    keys.clear();
    overlay.show();
  });
  else if (trip.record) tool('실제 사진', () => open([trip.record()]));
  // One step back: the photograph first, then whatever the trip has open.
  const back = () => overlay?.close() || trip.back?.();
  // Dragging the track only holds a playing trip; letting go carries on.
  let resume = false;
  track.onpointerdown = () => (resume = state.playing);
  track.oninput = () => seek(+track.value);
  track.onchange = () => {
    state.playing = resume && state.p < 1;
    resume = false;
  };
  play.onclick = () => {
    glide = null;
    if (trip.blocked?.()) return;
    if (!state.playing) trip.play?.();
    if (state.p >= 1) {
      trip.reset?.();
      state.p = 0;
      state.yaw = state.pitch = 0;
    }
    state.playing = !state.playing;
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    if (trip.hideTrack) return trip.zoom?.(e.deltaY * (e.deltaMode ? 16 : 1));
    state.playing = false;
    glide = clamp((glide ?? state.p) + clamp(e.deltaY * (e.deltaMode ? 16 : 1), -180, 180) / (trip.wheel || 3500));
  };
  const rates = [1, 2, 4, 0.5], rate = q('.rate');
  let speed = 1;
  rate.onclick = () => {
    speed = rates[(rates.indexOf(speed) + 1) % rates.length];
    rate.textContent = speed + '×';
  };
  // A control used with the mouse hands the keyboard back to the scene, so
  // Space and the arrows keep working. People who tab through keep their place.
  const refocus = () => !signal.aborted && !document.querySelector('.viewer[open]') && canvas.focus({ preventScroll: true });
  root.addEventListener('click', (e) => {
    const used = e.target.closest('button');
    if (e.detail && used && document.activeElement === used) refocus();
  }, { signal });
  root.addEventListener('pointerup', (e) => {
    if (e.target.type === 'range') setTimeout(refocus);
  }, { signal });
  // Escape closes what a trip has opened on top of itself before the trip.
  let escaped = -Infinity;
  root.closest('dialog').addEventListener('cancel', (e) => {
    if (e.target !== e.currentTarget || e.defaultPrevented) return;
    // Some browsers send the cancel of the same key press even so.
    if (performance.now() - escaped < 250 || back()) e.preventDefault();
  }, { signal });
  // A browser may refuse to hold off a second cancel, so the key is caught too.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.isComposing || document.querySelector('.viewer[open], .instruments[open]')) return;
    if (!back()) return;
    e.preventDefault();
    escaped = performance.now();
  }, { signal });
  if (!root.contains(document.activeElement)) refocus();
  // The focus mark is for people on the keyboard. It leaves with the first use
  // of the mouse and returns with Tab, not with every press of Space.
  const byHand = (hand) => canvas.classList.toggle('by-hand', hand);
  byHand(!canvas.matches(':focus-visible'));
  for (const type of ['pointerdown', 'wheel']) root.addEventListener(type, () => byHand(true), { signal, passive: true });
  window.addEventListener('keydown', (e) => e.key === 'Tab' && byHand(false), { signal });
  // Keyboard for every guided trip: Space plays, arrows travel. Trips that fly
  // freely, or have no track, keep their own keys.
  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    if (trip.hideTrack || overlay?.active || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || document.querySelector('.viewer[open]')) return;
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'SUMMARY') {
      e.preventDefault();
      if (!e.repeat) play.click();
    }
    if (e.code.startsWith('Arrow')) {
      e.preventDefault();
      keys.add(e.code);
    }
  }, { signal });
  window.addEventListener('keyup', (e) => keys.delete(e.code), { signal });
  window.addEventListener('blur', () => keys.clear(), { signal });
  // A trip may turn more slowly close to the ground (`grip`), and says how far
  // it can tilt (`tilt`), so a drag past the end never has to be undone.
  const turnRate = () => 0.005 * (trip.grip ?? 1);
  let drag, slip = [0, 0];
  // Two fingers zoom. On a trip with a track, spreading them moves towards what
  // is ahead, or back towards the ground when the trip itself is a zoom out.
  const touches = new Map();
  let span = 0;
  const spread = () => {
    const [a, b] = [...touches.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  function pinch() {
    const now = spread(), ratio = Math.log(Math.max(1, now) / Math.max(1, span));
    span = now;
    if (trip.hideTrack) return trip.zoom?.(-ratio * 900);
    state.playing = false;
    glide = clamp((glide ?? state.p) + (trip.outward ? -1 : 1) * ratio * 0.16);
  }
  const release = (e) => touches.delete(e.pointerId);
  canvas.addEventListener('pointerup', release, { signal });
  canvas.addEventListener('pointercancel', release, { signal });
  canvas.onpointerdown = (e) => {
    // A locked mouse already steers, and cannot be captured.
    if (document.pointerLockElement) return;
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size > 1) {
      drag = null;
      slip = [0, 0];
      if (touches.size === 2) span = spread();
      return;
    }
    drag = [e.clientX, e.clientY, e.timeStamp];
    slip = [0, 0];
  };
  canvas.onlostpointercapture = (e) => {
    release(e);
    // A flick keeps turning for a moment; a drag that stopped first does not.
    if (drag && e.timeStamp - drag[2] > 80) slip = [0, 0];
    drag = null;
  };
  canvas.onpointermove = (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size === 2) return pinch();
    if (!drag) return;
    const dx = e.clientX - drag[0],
      dy = e.clientY - drag[1];
    if (trip.swipe) seek(state.p - dy / (canvas.clientHeight * 3));
    else state.pitch = clamp(state.pitch + dy * turnRate(), ...(trip.tilt || [-1.48, 1.48]));
    state.yaw += dx * turnRate();
    const took = Math.max(8, e.timeStamp - drag[2]) / 1000, mix = 0.5;
    slip = [slip[0] * mix + ((dx * turnRate()) / took) * (1 - mix), trip.swipe ? 0 : slip[1] * mix + ((dy * turnRate()) / took) * (1 - mix)];
    drag = [e.clientX, e.clientY, e.timeStamp];
  };
  function tick(now) {
    const dt = Math.min(0.08, (now - (previous ?? now)) / 1000);
    previous = now;
    frame = requestAnimationFrame(tick);
    const paused = document.hidden || renderer.getContext().isContextLost() || !!document.querySelector('.viewer[open]');
    updateSound(paused);
    if (paused) return;
    overlay?.tick(dt);
    if (!drag && Math.abs(slip[0]) + Math.abs(slip[1]) > 0.004) {
      state.yaw += slip[0] * dt;
      state.pitch = clamp(state.pitch + slip[1] * dt, ...(trip.tilt || [-1.48, 1.48]));
      slip = slip.map((n) => n * Math.exp(-4.5 * dt));
    }
    const travel = keys.has('ArrowRight') - keys.has('ArrowLeft'), tilt = keys.has('ArrowUp') - keys.has('ArrowDown');
    if (travel) seek(state.p + (travel * dt * speed) / (trip.duration * 0.35));
    if (tilt) state.pitch = clamp(state.pitch + tilt * dt * 0.9, ...(trip.tilt || [-1.48, 1.48]));
    if (glide !== null) {
      state.p += (glide - state.p) * (1 - Math.exp(-9 * dt));
      if (Math.abs(glide - state.p) < 0.0002) {
        state.p = glide;
        glide = null;
      }
    }
    // An idle ray-traced frame is expensive. Keep the canvas responsive to
    // camera movement and periodically refresh assets that finished loading.
    const view = [state.p, state.yaw, state.pitch, canvas.width, canvas.height].join('/');
    // A `living` scene keeps moving while the trip itself waits, at half rate.
    owed = Math.min(0.15, owed + dt);
    if (!state.playing && !trip.animating && !overlay?.moving && lastView === view && now - lastDraw < (trip.living ? 30 : 100)) return;
    lastView = view;
    lastDraw = now;
    if (state.playing) {
      state.p = clamp(state.p + (dt * speed) / trip.duration);
      if (state.p === 1) state.playing = false;
    }
    if (trip.pan) state.yaw = clamp(state.yaw, -trip.pan, trip.pan);
    trip.update(state.p, state.p * trip.duration, owed);
    owed = 0;
    // Ray-traced passages of a longer trip use the smaller pixel budget.
    if (heavy !== !!trip.heavy) {
      heavy = !heavy;
      resize();
    }
    track.parentNode.classList.toggle('sky-view', !!trip.hideTrack);
    track.value = state.p;
    set(play, state.playing ? '일시 정지' : state.p === 1 ? trip.end || '다시 보기' : '재생');
    renderer.render(scene, camera);
  }
  frame = requestAnimationFrame(tick);
}
