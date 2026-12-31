// Keyboard, mouse look, touch stick and gamepad, reported as one steady set
// of numbers. Shift is always "faster", in every vehicle.
const clamp = (n) => Math.max(-1, Math.min(1, n));
const dead = (n = 0) => (Math.abs(n) < 0.14 ? 0 : (n - Math.sign(n) * 0.14) / 0.86);

/** Touch controls that a scene without its own layout can add. */
export const pads = `<div class="stick" aria-hidden="true"><i></i></div>
  <div class="lift"><button data-hold="up" aria-label="위로">▲</button><button data-hold="fast" aria-label="빠르게">≫</button><button data-hold="down" aria-label="아래로">▼</button></div>`;

export function createControls(root, canvas, signal, state) {
  const keys = new Set(), stick = { x: 0, y: 0 }, held = new Set(), once = new Map();
  const quiet = () => document.querySelector('.viewer[open]') || document.hidden;
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal });
  on(window, 'keydown', (e) => {
    if (quiet() || e.metaKey || e.ctrlKey || e.altKey || /SELECT|INPUT/.test(e.target.tagName)) return;
    // A focused button would otherwise be pressed by the thrust key.
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat) once.get(e.code)?.();
    keys.add(e.code);
  });
  on(window, 'keyup', (e) => {
    if (e.code === 'Space') e.preventDefault();
    keys.delete(e.code);
  });
  on(window, 'blur', () => (keys.clear(), held.clear()));

  // Everywhere the view goes where a locked mouse or the right stick goes.
  function look(x, y) {
    state.yaw -= x * 0.0042;
    state.pitch = Math.max(-1.4, Math.min(1.4, state.pitch + y * 0.0034));
    // Raw motion too, for craft that can turn without limits.
    state.dx = (state.dx || 0) + x;
    state.dy = (state.dy || 0) + y;
    state.looked = performance.now();
  }
  const zoom = (k) => (state.zoom = Math.max(0.45, Math.min(3, state.zoom * k)));
  const fingers = new Map();
  let spread = 0, moved = 0;
  const gap = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };
  on(canvas, 'pointerdown', (e) => {
    if (document.pointerLockElement === canvas) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e);
    moved = 0;
    if (fingers.size === 2) spread = gap();
  });
  on(canvas, 'lostpointercapture', (e) => fingers.delete(e.pointerId));
  on(canvas, 'pointermove', (e) => {
    const from = fingers.get(e.pointerId);
    if (!from) return;
    fingers.set(e.pointerId, e);
    if (fingers.size === 2) {
      const now = gap();
      zoom(spread / (now || 1));
      spread = now;
      return;
    }
    moved += Math.abs(e.clientX - from.clientX) + Math.abs(e.clientY - from.clientY);
    // A finger covers less ground than a mouse, so it turns the view further.
    // A drag takes hold of what is on screen: the craft it circles, or, seen
    // from inside a helmet, the scene itself, which then follows the hand.
    const k = (e.pointerType === 'touch' ? 1.5 : 1) * (state.inside?.() ? -1 : 1);
    look((e.clientX - from.clientX) * k, (e.clientY - from.clientY) * k);
  });
  // A plain click hands the mouse to the view; Esc gives it back.
  on(canvas, 'click', (e) => {
    if (e.pointerType === 'touch' || moved > 5 || document.pointerLockElement) return;
    canvas.requestPointerLock?.()?.catch?.(() => {});
  });
  on(document, 'mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return;
    if (quiet()) return document.exitPointerLock();
    // Some browsers report one wild jump when the lock begins.
    if (Math.abs(e.movementX) + Math.abs(e.movementY) < 400) look(e.movementX * 0.62, e.movementY * 0.62);
  });
  on(document, 'pointerlockchange', () => root.classList.toggle('locked', document.pointerLockElement === canvas));
  signal.addEventListener('abort', () => document.pointerLockElement === canvas && document.exitPointerLock());
  on(canvas, 'wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0016));
  });
  const pad = root.querySelector('.stick'), knob = pad.querySelector('i');
  const move = (e) => {
    const r = pad.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1, n = Math.max(1, Math.hypot(x, y));
    // Gentle near the middle, full at the rim.
    const soft = Math.min(1, Math.hypot(x, y)) ** 0.5;
    stick.x = (x / n) * soft;
    stick.y = (-y / n) * soft;
    knob.style.transform = `translate(${(x / n) * 34}px,${(y / n) * 34}px)`;
  };
  on(pad, 'pointerdown', (e) => (pad.setPointerCapture(e.pointerId), move(e)));
  on(pad, 'pointermove', (e) => pad.hasPointerCapture(e.pointerId) && move(e));
  on(pad, 'lostpointercapture', () => {
    stick.x = stick.y = 0;
    knob.style.transform = '';
  });
  root.querySelectorAll('[data-hold]').forEach((button) => {
    on(button, 'pointerdown', (e) => (button.setPointerCapture(e.pointerId), held.add(button.dataset.hold)));
    on(button, 'lostpointercapture', () => held.delete(button.dataset.hold));
    on(button, 'contextmenu', (e) => e.preventDefault());
  });
  const any = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
  const taps = [];
  let last = performance.now();
  /** Standard layout: sticks, triggers, A up, B down, X and Y for actions. */
  function gamepad() {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000), g = navigator.getGamepads?.().find((p) => p?.mapping === 'standard' && p.connected);
    last = now;
    if (!g || quiet()) return { x: 0, y: 0, up: 0, turn: 0, fast: false };
    const [lx, ly, rx, ry] = g.axes.map(dead), hit = (i) => g.buttons[i]?.value || 0;
    if (rx || ry) look(rx * Math.abs(rx) * 720 * dt, ry * Math.abs(ry) * 520 * dt);
    ['KeyF', 'KeyR'].forEach((code, i) => {
      const down = hit(i + 2) > 0.5;
      if (down && !taps[i]) once.get(code)?.();
      taps[i] = down;
    });
    return { x: lx, y: -ly, up: Math.max(hit(0), hit(7)) - Math.max(hit(1), hit(6)), turn: hit(4) - hit(5), fast: hit(10) > 0.5 };
  }
  return {
    press: (code, fn) => once.set(code, fn),
    /** Gives the mouse back, for a card with buttons on it. */
    release: () => document.pointerLockElement === canvas && document.exitPointerLock(),
    read() {
      if (quiet()) keys.clear();
      const pad = gamepad();
      let x = clamp(any('KeyD', 'ArrowRight') - any('KeyA', 'ArrowLeft') + stick.x + pad.x), y = clamp(any('KeyW', 'ArrowUp') - any('KeyS', 'ArrowDown') + stick.y + pad.y);
      const n = Math.max(1, Math.hypot(x, y)); // diagonals are not faster
      return {
        x: x / n,
        y: y / n,
        // Driving wants full throttle and full lock at once.
        rawX: x,
        rawY: y,
        up: clamp(any('Space') + held.has('up') - any('KeyC') - held.has('down') + pad.up),
        turn: clamp(any('KeyQ') - any('KeyE') + pad.turn),
        fast: !!any('ShiftLeft', 'ShiftRight') || held.has('fast') || pad.fast,
      };
    },
  };
}
