import { bright, figures } from './data/bright-stars.js';
import { more } from './data/more-stars.js';

// Looking around the eclipse sky. The offset is kept in screen units, so a drag
// follows the finger at any zoom and zooming in holds the sun where it stands.
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const nearest = { sun: 3, moon: 2.6 }; // about one disc to a screen; the lunar map is soft beyond
const patience = 4; // seconds before a playing eclipse turns back to the sun

/** How far the sky may be moved: sideways, and [down, up] as the drag has it. */
export function reachOf(zoom, { lift, half, moon }) {
  if (moon) return { side: 1.5 * zoom, tilt: [-1.2 * zoom, 1.2 * zoom] };
  // The bare ground below the horizon stays a strip, however close the view.
  return { side: 2.4 * zoom, tilt: [-((zoom - 1) * (lift + half) - 0.11 * zoom + 0.22), 1.3 * zoom] };
}

/** Where a closer view of the moon leans, in screen units, so that the part in
 * Earth's shadow stays in sight. A moon wholly inside is kept in the middle. */
export function shadowLean({ x, y, umbra }, size, zoom) {
  const d = Math.hypot(x, y),
    middle = clamp((d - umbra + 1) / 2, 0, 1); // of the shaded part, from the moon's centre
  return [x, y].map((v) => (-v / Math.max(d, 0.001)) * middle * 0.75 * size * (zoom - 1));
}

/** Drag, wheel and two fingers over the canvas while `watching` returns true. */
export function createGaze(canvas, state, signal, watching) {
  let zoom = 1,
    goal = 1,
    idle = 0,
    span = 0,
    frame = { lift: 0, half: 0.5, moon: false },
    seen = [0, 0];
  const fingers = new Map(),
    on = (type, run) => canvas.addEventListener(type, run, { capture: true, passive: false, signal });
  const pull = (amount) => (goal = clamp(goal * Math.exp(amount), 1, frame.moon ? nearest.moon : nearest.sun));
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
  };
  // These run before the shared handlers, which would move time instead.
  on('wheel', (e) => {
    if (!watching()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    // A trackpad pinch arrives as a wheel with Control and much smaller steps.
    pull(-clamp(e.deltaY * (e.deltaMode ? 16 : 1) * (e.ctrlKey ? 6 : 1), -180, 180) * 0.0016);
  });
  on('pointerdown', (e) => {
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) span = spread();
  });
  on('pointermove', (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size !== 2 || !watching()) return;
    e.stopImmediatePropagation();
    const now = spread();
    pull(Math.log(now / span) * 1.2);
    span = now;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(type, (e) => fingers.delete(e.pointerId));

  return {
    get grip() {
      return 200 / Math.max(1, Math.min(canvas.clientWidth, canvas.clientHeight));
    },
    get tilt() {
      return reachOf(zoom, frame).tilt;
    },
    home() {
      state.yaw = state.pitch = 0;
      zoom = goal = 1;
    },
    /** Moves the view on and writes it to the shader. */
    update(dt, uniforms, next) {
      frame = next;
      const before = zoom;
      zoom *= (goal / zoom) ** (1 - Math.exp(-9 * dt));
      if (Math.abs(zoom - goal) < 0.001) zoom = goal;
      // Backing away keeps the middle of the view, not the sun, in place.
      const shrink = Math.min(1, zoom / before);
      idle = fingers.size || state.yaw !== seen[0] || state.pitch !== seen[1] ? 0 : idle + dt;
      const ease = state.playing && idle > patience ? Math.exp(-dt * 0.8 * Math.min(1, idle - patience)) : 1;
      const { side, tilt } = reachOf(zoom, frame);
      state.yaw = clamp(state.yaw * shrink * ease, -side, side);
      state.pitch = clamp(state.pitch * shrink * ease, ...tilt);
      if (ease < 1 && Math.hypot(state.yaw, state.pitch) < 0.0005) state.yaw = state.pitch = 0;
      seen = [state.yaw, state.pitch];
      uniforms.shift.value.set(state.yaw, -state.pitch);
      uniforms.zoom.value = zoom;
    },
  };
}

// The live sky shares nothing with the eclipse but the wish to look around.
/** Degrees between two places on the sky, each [right ascension in hours, declination]. */
export function apart([ra, dec], [ra2, dec2]) {
  const rad = Math.PI / 180, a = dec * rad, b = dec2 * rad;
  return Math.acos(clamp(Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos((ra - ra2) * 15 * rad), -1, 1)) / rad;
}
/** What to call a catalogue star: its name, else its figure, else its brightness. */
export function starName([ra, dec, mag]) {
  const near = (at) => apart([ra, dec], at) < 0.35;
  const named = [...bright, ...more].find(([, ...at]) => near(at));
  if (named) return named[0];
  const figure = figures.find(([, ...lines]) => lines.flat().some(near));
  return figure ? figure[0] + '의 별' : mag.toFixed(1) + '등급 별';
}

/** A thin circle to set round a star. */
export function ringPicture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#ffe2a0';
  ctx.lineWidth = 4;
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.stroke();
  return canvas;
}

/** Arrow keys held down while `watching`; `press` hears '+', '-' or nothing for an arrow. */
export function headKeys(signal, watching, press) {
  const held = new Set(), on = (type, run) => window.addEventListener(type, run, { signal });
  on('keydown', (e) => {
    if (!watching() || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.viewer[open]')) return;
    if (/^[-+=_]$/.test(e.key)) press(/[-_]/.test(e.key) ? '-' : '+');
    if (!e.code.startsWith('Arrow')) return;
    e.preventDefault();
    held.add(e.code);
    press();
  });
  on('keyup', (e) => held.delete(e.code));
  on('blur', () => held.clear());
  return held;
}

/** Turns the star names inside a sentence that is already there into buttons. */
export function linkNames(p, names, pick) {
  if (p.querySelector('button')) return;
  p.replaceChildren(...p.textContent.split(new RegExp('(' + names.join('|') + ')')).map((part) => {
    if (!names.includes(part)) return part;
    const button = document.createElement('button');
    button.className = 'star-name';
    button.textContent = part;
    button.onclick = () => pick(part);
    return button;
  }));
}
