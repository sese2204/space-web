// A real photograph laid over the scene it inspired, with a seam to slide
// between the two. The scene moves to meet the photograph, never the reverse.
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const ease = (n) => n * n * (3 - 2 * n);

const ARRIVE = 1.5, LEAVE = 0.9, SWEEP = 0.9; // seconds
const STEP = 0.02; // of the width, for one press of an arrow key

/**
 * Where a photograph goes on a view of `w` by `h`, in CSS pixels. It fills the
 * view with `crop`, unless that would push part of `keep` out of sight. `focus`
 * is the photograph's pixel that should stand in the middle.
 * `centre` is the pixel that does, and `span` how many fit the shorter side.
 */
export function place({ size, crop = [0, 0, ...size], keep, focus }, w, h) {
  let scale = Math.max(w / (crop[2] - crop[0]), h / (crop[3] - crop[1]));
  if (keep) scale = Math.min(scale, w / (keep[2] - keep[0]), h / (keep[3] - keep[1]));
  const centre = [w, h].map((view, i) => {
    const half = view / scale / 2, from = crop[i] + half, to = crop[i + 2] - half;
    // Rounding must not make a view that just fits look too wide.
    return from <= to + 0.01 ? clamp(focus[i], from, Math.max(from, to)) : focus[i];
  });
  return { scale, x: w / 2 - centre[0] * scale, y: h / 2 - centre[1] * scale, centre, span: Math.min(w, h) / scale };
}

/**
 * `photo` is { record, size, crop, keep, focus, round, at, scene, note }: `at` is the
 * progress that looks most like it. The trip reads `state.match`, from 0 (its
 * own view) to 1 (the photograph's), and `state.print`, the result of place().
 */
export function createOverlay({ root, canvas, state, photo, open, signal }) {
  const { record } = photo, voyage = root.querySelector('.voyage');
  const box = document.createElement('div');
  box.className = 'overlay';
  box.hidden = true;
  box.innerHTML = `<div class="print"><img alt="" draggable="false"></div>
    <div class="side"><b>장면</b><span></span></div>
    <div class="side shot"><b>실제 사진</b><span></span></div>
    <div class="seam" role="slider" tabindex="0" aria-label="장면과 실제 사진의 경계" aria-valuemin="0" aria-valuemax="100"><i></i></div>
    <div class="overlay-foot"><p></p><a target="_blank" rel="noreferrer"></a>
      <div><button class="leave-overlay">장면으로</button><button class="whole">사진만 보기</button></div></div>`;
  const q = (sel) => box.querySelector(sel);
  const img = q('img'), seam = q('.seam'), [ours, theirs] = box.querySelectorAll('.side');
  img.alt = record.title;
  ours.querySelector('span').textContent = photo.scene;
  theirs.querySelector('span').textContent = record.mission;
  q('p').textContent = photo.note;
  q('a').textContent = record.credit;
  q('a').href = record.source;
  voyage.append(box);

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let phase = 'away', // away, coming, here, leaving
    t = 0,
    sweep = 0,
    cut = 1,
    ready = false,
    held = false,
    before,
    view = '';
  state.match = 0;

  function lay() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    state.print = place(photo, w, h);
    if (view === (view = w + '/' + h)) return;
    const { x, y, scale } = state.print, [cw, ch] = photo.size, [left, top, right, bottom] = photo.crop || [0, 0, cw, ch];
    img.style.width = cw * scale + 'px';
    img.style.height = ch * scale + 'px';
    img.style.transform = `translate(${x}px,${y}px)`;
    img.style.clipPath = photo.round
      ? `circle(${photo.round * scale}px at ${photo.focus[0] * scale}px ${photo.focus[1] * scale}px)`
      : `inset(${top * scale}px ${(cw - right) * scale}px ${(ch - bottom) * scale}px ${left * scale}px)`;
  }
  function slide(to) {
    cut = clamp(to);
    box.style.setProperty('--cut', cut * 100 + '%');
    seam.setAttribute('aria-valuenow', String(Math.round((1 - cut) * 100)));
    seam.setAttribute('aria-valuetext', '실제 사진 ' + Math.round((1 - cut) * 100) + '%');
    ours.classList.toggle('thin', cut < 0.24);
    theirs.classList.toggle('thin', cut > 0.76);
  }
  function show() {
    if (phase !== 'away') return;
    before = { p: state.p, yaw: state.yaw, pitch: state.pitch, playing: state.playing };
    state.playing = false;
    phase = 'coming';
    t = sweep = 0;
    held = false;
    slide(1);
    box.classList.remove('laid');
    voyage.classList.add('matching');
    box.hidden = false;
    seam.focus({ preventScroll: true });
    if (ready) return;
    img.src = './media/' + record.file;
    img.decode().then(
      () => (ready = true),
      (cause) => {
        console.error('Photograph failed to load', cause);
        if (signal.aborted || phase !== 'coming') return;
        close();
        open([record]); // the viewer says what went wrong and offers the source
      },
    );
  }
  /** Goes back to the scene as it was left; false when there was nothing to close. */
  function close() {
    if (phase === 'away') return false;
    if (phase === 'leaving') return true;
    phase = 'leaving';
    box.classList.remove('laid');
    voyage.classList.remove('matching');
    canvas.focus({ preventScroll: true });
    return true;
  }
  q('.leave-overlay').onclick = close;
  q('.whole').onclick = () => open([record]);

  // Pressing anywhere brings the seam there: the line itself is a thin target.
  const follow = (e) => {
    const { left, width } = box.getBoundingClientRect();
    held = true;
    slide((e.clientX - left) / width);
  };
  box.onpointerdown = (e) => {
    if (e.button || !e.isPrimary || e.target.closest('button,a')) return;
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    seam.focus({ preventScroll: true });
    follow(e);
  };
  box.onpointermove = (e) => box.hasPointerCapture(e.pointerId) && follow(e);
  window.addEventListener('keydown', (e) => {
    if (phase !== 'coming' && phase !== 'here') return;
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.viewer[open]')) return;
    const by = { ArrowLeft: -STEP, ArrowDown: -STEP, ArrowRight: STEP, ArrowUp: STEP, Home: -1, End: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    held = true;
    slide(cut + by * (e.shiftKey ? 5 : 1));
  }, { signal });

  return {
    show,
    close,
    /** True while the scene belongs to the photograph. */
    get active() {
      return phase !== 'away';
    },
    get moving() {
      return phase === 'coming' || phase === 'leaving';
    },
    tick(dt) {
      if (phase === 'away') return;
      lay();
      const leaving = phase === 'leaving';
      t = still ? +!leaving : clamp(t + (leaving ? -dt / LEAVE : dt / ARRIVE));
      const m = (state.match = ease(t));
      state.p = before.p + (photo.at - before.p) * m;
      state.yaw = before.yaw * (1 - m);
      state.pitch = before.pitch * (1 - m);
      if (leaving && t === 0) {
        phase = 'away';
        box.hidden = true;
        state.playing = before.playing;
        return;
      }
      if (leaving || t < 1 || !ready) return;
      phase = 'here';
      box.classList.add('laid');
      // The photograph is drawn over once, which shows what the seam does.
      if (held || sweep === 1) return;
      sweep = still ? 1 : clamp(sweep + dt / SWEEP);
      slide(1 - 0.5 * ease(sweep));
    },
  };
}
