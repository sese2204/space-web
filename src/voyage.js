import { instruments } from './instruments.js';
import * as T from 'three';
import { BODIES } from './bodies.js';
import { PTEX, TEX } from './config.js';

export const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export const smooth = (x, a, b) => T.MathUtils.smoothstep(x, a, b);
export function random(seed = 31) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

export function globe(radius, name, detail = true) {
  const spec = BODIES.find((b) => b.id === name)?.render;
  const maps = { earth: 'earth.webp', mars: 'viking.webp', moon: 'lroc_color_2k.jpg' };
  const url =
    detail && maps[name]
      ? './media/maps/' + maps[name]
      : (spec?.base === 'TEX' ? TEX : PTEX) + (spec?.tex?.map || 'sunmap.jpg');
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
    weather: () => import('./weather.js'),
    voyager: () => import('./voyager.js'),
    compare: () => import('./comparison.js'),
    probe: () => import('./probe.js'),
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
  renderer.setClearColor(0x010309);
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
    renderer.render(scene, camera);
    canvas.toBlob(callback);
  });
  document.addEventListener('visibilitychange', () => updateSound(document.hidden), { signal });
  if (trip.record) tool('실제 사진', () => open([trip.record()]));
  track.oninput = () => seek(+track.value);
  play.onclick = () => {
    glide = null;
    if (trip.blocked?.()) return;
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
  let drag;
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
  };
  canvas.onlostpointercapture = () => (drag = null);
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag[0],
      dy = e.clientY - drag[1];
    if (trip.swipe) seek(state.p - dy / (canvas.clientHeight * 3));
    else state.pitch = clamp(state.pitch + dy * 0.005, -1.48, 1.48);
    state.yaw += dx * 0.005;
    drag = [e.clientX, e.clientY];
  };
  function tick(now) {
    const dt = Math.min(0.08, (now - (previous ?? now)) / 1000);
    previous = now;
    frame = requestAnimationFrame(tick);
    const paused = document.hidden || !!document.querySelector('.viewer[open]');
    updateSound(paused);
    if (paused) return;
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
    if (!state.playing && !trip.animating && lastView === view && now - lastDraw < 100) return;
    lastView = view;
    lastDraw = now;
    if (state.playing) {
      state.p = clamp(state.p + dt / trip.duration);
      if (state.p === 1) state.playing = false;
    }
    trip.update(state.p, state.p * trip.duration, dt);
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
