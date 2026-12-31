import { journal } from './journal.js';
import { observations } from './observations.js';
import { BODIES } from './bodies.js';
import { focuses } from './field-notes.js';
import { canLookAround, mountPanorama, tapCounter } from './panorama.js';
import { mountSound, mountVideo } from './player.js';

const kindLabel = { photo: '사진', panorama: '360° 파노라마', video: '영상' };
const READ_MS = 6000, IDLE_MS = 2500; // how long the words stay over a panorama
const VISIT_MS = 5000; // from the end of the film to the place it landed
const FADE_MS = 220;
const pad = n => String(n).padStart(2, '0');
function sourceLink(label, href) {
  const link = document.createElement('a');
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = label + ' ↗';
  return link;
}

const STRETCH = 1.2; // small originals only turn to mush when stretched further
const CLOSEST = 1.6, MOST = 8;
const TAP_ZOOM = 2.6;
const SWIPE_PX = 48, CLOSE_PX = 96, AXIS_PX = 8;
const SETTLE_MS = 420, APPROACH_MS = 1900;
const CHASE = 13, FRICTION = 4.2, KEY_PUSH = 620;
const REST = 4; // px per second that nobody sees

/** The picture's width when it opens: whole, and never stretched far. */
export const openingWidth = (w, h, wide, high) => Math.min(w, (h * wide) / high, wide * STRETCH);

/** How far a focus wants to enlarge a picture that opens `width` wide. */
export const focusZoom = (span, w, h, width) => Math.max(1, Math.min(w, h) / (span * width));

/** Keeps `at` (pixels from the middle) over the same detail while zooming. */
export function zoomAbout(view, zoom, at, width, ratio) {
  const shift = 1 / view.zoom - 1 / zoom;
  return { zoom, x: view.x + (at[0] / width) * shift, y: view.y + ((at[1] * ratio) / width) * shift };
}

/** Part-way between two views, so that the eye flies straight at the target. */
export function between(from, to, k) {
  const zoom = Math.exp(Math.log(from.zoom) * (1 - k) + Math.log(to.zoom) * k);
  const span = 1 / from.zoom - 1 / to.zoom;
  const along = Math.abs(span) < 1e-4 ? k : (1 / from.zoom - 1 / zoom) / span;
  return { zoom, x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along };
}

/**
 * A photograph to drag, pinch and enlarge. At its own size a sideways drag
 * belongs to the album (`onSwipe` receives -1 or 1) and a downward one closes it.
 */
export function mountPhoto(stage, record, { ready, fail, onSwipe, onClose }) {
  const box = document.createElement('div');
  box.className = 'image-view';
  box.tabIndex = 0;
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', record.title);
  const img = new Image();
  img.alt = '';
  img.draggable = false;
  const button = document.createElement('button');
  button.className = 'zoom';
  const focus = focuses[record.id];
  const mark = document.createElement('div');
  mark.className = 'here';
  mark.textContent = focus?.mark || '';
  box.append(img);
  if (focus?.mark) box.append(mark);
  stage.append(box, button);

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fingers = new Map(), taps = tapCounter();
  // x and y: how far the middle of the screen is from the middle of the
  // picture, as a share of its width and height.
  let view = { zoom: 1, x: 0, y: 0 };
  let speed = [0, 0], pull = [0, 0], axis = null;
  let glide = null, chase = null, frame = 0, last = 0, start = null, loaded = false;
  const ratio = () => img.naturalWidth / img.naturalHeight;
  const base = () => openingWidth(box.clientWidth, box.clientHeight, img.naturalWidth, img.naturalHeight);
  const closeUp = () => focusZoom(focus.span, box.clientWidth, box.clientHeight, base());
  const limit = () => Math.max(CLOSEST, focus ? closeUp() : 1, Math.min(MOST, (img.naturalWidth * CLOSEST) / base()));
  const enlarged = () => view.zoom > 1.01;

  function keepInside(v) {
    const width = base() * v.zoom, height = width / ratio();
    const dx = Math.max(0, (width - box.clientWidth) / 2 / width), dy = Math.max(0, (height - box.clientHeight) / 2 / height);
    return { zoom: v.zoom, x: Math.max(-dx, Math.min(dx, v.x)), y: Math.max(-dy, Math.min(dy, v.y)) };
  }
  function draw() {
    if (!loaded || !box.clientWidth || !box.clientHeight) return;
    view = keepInside(view);
    const w = box.clientWidth, h = box.clientHeight, width = base() * view.zoom, height = width / ratio();
    const left = w / 2 - width * (0.5 + view.x) + pull[0], top = h / 2 - height * (0.5 + view.y) + pull[1];
    img.style.transform = `translate(${left}px,${top}px) scale(${width / img.naturalWidth})`;
    img.style.opacity = 1 - Math.min(0.6, Math.abs(pull[1]) / 500);
    if (focus?.mark) {
      mark.style.translate = `${left + width * focus.at[0]}px ${top + height * focus.at[1]}px`;
      mark.classList.toggle('seen', view.zoom > closeUp() * 0.7);
    }
    box.classList.toggle('draggable', enlarged());
    const more = focus ? '＋ ' + focus.label : '＋ 확대', label = enlarged() ? '− 원래 크기' : more;
    if (button.textContent !== label) button.textContent = label;
  }

  function step(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (glide) {
      glide.began ??= now;
      const t = Math.min(1, (now - glide.began) / glide.ms);
      view = between(glide.from, glide.to, t * t * t * (t * (6 * t - 15) + 10));
      if (t === 1) glide = null;
    } else if (chase) {
      const left = Math.log(chase.zoom / view.zoom);
      const next = Math.abs(left) < 0.002 ? chase.zoom : view.zoom * Math.exp(left * (1 - Math.exp(-CHASE * dt)));
      view = zoomAbout(view, next, chase.at, base(), ratio());
      if (next === chase.zoom) chase = null;
    }
    if (!fingers.size && Math.hypot(...speed) > REST) {
      shift(speed[0] * dt, speed[1] * dt);
      speed = speed.map((v) => v * Math.exp(-FRICTION * dt));
    } else if (!fingers.size) speed = [0, 0];
    draw();
    if (glide || chase || Math.hypot(...speed) > REST) wake();
    else last = 0;
  }
  function wake() {
    if (!frame && loaded) frame = requestAnimationFrame(step);
  }
  function halt() {
    glide = chase = null;
    speed = [0, 0];
  }
  /** Moves the eye across the picture by screen pixels. */
  function shift(dx, dy) {
    const width = base() * view.zoom;
    view = { ...view, x: view.x + dx / width, y: view.y + (dy * ratio()) / width };
  }
  function glideTo(to, ms) {
    halt();
    const target = keepInside(to);
    if (still) view = target;
    else glide = { from: view, to: target, ms };
    wake();
    draw();
  }
  const within = (zoom) => Math.max(1, Math.min(limit(), zoom));
  const middle = (e) => {
    const r = box.getBoundingClientRect();
    return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2];
  };
  function nudge(by, at) {
    if (!loaded) return;
    const zoom = within((chase?.zoom || view.zoom) * by);
    halt();
    if (still) view = zoomAbout(view, zoom, at, base(), ratio());
    else chase = { zoom, at };
    wake();
    draw();
  }
  const reset = () => glideTo({ zoom: 1, x: 0, y: 0 }, SETTLE_MS);

  function twice(e) {
    if (enlarged()) return reset();
    const [dx, dy] = middle(e), width = base(), zoom = within(TAP_ZOOM);
    glideTo(zoomAbout(view, zoom, [dx, dy], width, ratio()), SETTLE_MS);
  }
  button.onclick = () => {
    if (!loaded) return;
    if (enlarged()) reset();
    else if (focus) glideTo({ zoom: closeUp(), x: focus.at[0] - 0.5, y: focus.at[1] - 0.5 }, APPROACH_MS);
    else glideTo({ zoom: within(2), x: 0, y: 0 }, SETTLE_MS);
  };

  box.onwheel = (e) => {
    e.preventDefault();
    nudge(Math.exp(-0.002 * e.deltaY * (e.deltaMode ? 16 : 1)), middle(e));
  };
  box.onpointerdown = (e) => {
    if (e.button !== 0 || fingers.size >= 2 || !loaded) return;
    box.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e);
    halt();
    start = fingers.size === 1 ? e : null;
    if (start) taps.down(e);
    else taps.drop();
    pull = [0, 0];
    axis = null;
    draw();
  };
  box.onpointermove = (e) => {
    const before = fingers.get(e.pointerId);
    if (!before) return;
    fingers.set(e.pointerId, e);
    const other = [...fingers.values()].find((f) => f.pointerId !== e.pointerId);
    if (other) {
      const reach = (f) => Math.max(1, Math.hypot(f.clientX - other.clientX, f.clientY - other.clientY));
      const at = middle({ clientX: (e.clientX + other.clientX) / 2, clientY: (e.clientY + other.clientY) / 2 });
      view = zoomAbout(view, within((view.zoom * reach(e)) / reach(before)), at, base(), ratio());
      shift((before.clientX - e.clientX) / 2, (before.clientY - e.clientY) / 2);
      return draw();
    }
    const moved = [before.clientX - e.clientX, before.clientY - e.clientY];
    if (enlarged()) {
      shift(...moved);
      const took = Math.max(8, e.timeStamp - before.timeStamp) / 1000;
      speed = speed.map((v, i) => v * 0.5 + (moved[i] / took) * 0.5);
    } else if (start) {
      const total = [e.clientX - start.clientX, e.clientY - start.clientY];
      if (!axis && Math.hypot(...total) > AXIS_PX) axis = Math.abs(total[0]) >= Math.abs(total[1]) ? 'x' : 'y';
      pull = [axis === 'x' && onSwipe ? total[0] : 0, axis === 'y' && e.pointerType === 'touch' ? Math.max(0, total[1]) : 0];
    }
    draw();
  };
  box.onpointercancel = () => {
    taps.drop();
    if (axis === 'y') pull = [0, 0];
  };
  box.onlostpointercapture = (e) => {
    const before = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    // Stopping before letting go means "stay here".
    if (still || fingers.size || !before || e.timeStamp - before.timeStamp > 80) speed = [0, 0];
    const [across, down] = pull;
    start = null;
    if (Math.abs(across) > SWIPE_PX) return onSwipe(across < 0 ? 1 : -1);
    if (down > CLOSE_PX) return onClose();
    pull = [0, 0];
    draw();
    wake();
    if (before && taps.up({ clientX: before.clientX, clientY: before.clientY, timeStamp: e.timeStamp }) === 2) twice(before);
  };

  const observer = new ResizeObserver(draw);
  observer.observe(box);
  img.onload = () => {
    loaded = true;
    img.style.width = img.naturalWidth + 'px';
    draw();
    ready(box);
  };
  img.onerror = fail;
  img.src = './media/' + record.file;
  return {
    /** Arrows move about an enlarged picture; otherwise they are the album's. */
    key(e) {
      const by = { '+': 1.5, '=': 1.5, '-': 1 / 1.5, _: 1 / 1.5 }[e.key];
      if (by) return nudge(by, [0, 0]), true;
      const push = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!push || !enlarged()) return false;
      glide = chase = null;
      if (still) shift(push[0] * 90, push[1] * 90);
      else speed = speed.map((v, i) => (push[i] ? push[i] * KEY_PUSH : v));
      wake();
      draw();
      return true;
    },
    unmount() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      loaded = false;
      img.onload = img.onerror = null;
    },
  };
}

// The whole page, not the dialog: only then does the way out stay the same.
function toggleFull() {
  const page = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen().catch(refused);
  else page.requestFullscreen?.({ navigationUI: 'hide' }).catch(refused);
}
const refused = error => console.warn('[exoscape] fullscreen', error);

// `onChange` hears which record is in view, or null once the archive closes.
export function createArchive(root, onView, onChange) {
  const dialog = root.querySelector('.viewer');
  const stage = dialog.querySelector('.stage');
  const pager = dialog.querySelector('.pager');
  const credits = dialog.querySelector('.credits');
  const strip = dialog.querySelector('.filmstrip');
  let records, index, seen, muteSound, film, idle, visiting;
  const nearby = new Map();

  function clear() {
    clearTimeout(idle);
    clearTimeout(visiting);
    dialog.classList.remove('around', 'hushed');
    seen?.unmount();
    muteSound?.();
    film?.unmount();
    seen = muteSound = film = null;
    stage.querySelectorAll('video, audio').forEach(media => {
      media.onerror = media.onended = media.onplay = media.onpause = media.ontimeupdate = null;
      media.pause();
      media.removeAttribute('src');
      media.load();
    });
    stage.replaceChildren();
    stage.classList.remove('loading');
  }

  /** Words over a panorama step aside once nobody is reaching for them. */
  function stir(ms = IDLE_MS) {
    clearTimeout(idle);
    if (!dialog.classList.contains('around')) return;
    dialog.classList.remove('hushed');
    idle = setTimeout(() => {
      if (dialog.querySelector(':focus-visible:not(.image-view, .viewer)')) stir();
      else dialog.classList.add('hushed');
    }, ms);
  }
  function tapped(e) {
    if (e.pointerType !== 'touch') return;
    if (dialog.classList.contains('hushed')) return stir();
    clearTimeout(idle);
    dialog.classList.add('hushed');
  }

  /** Fetches the photographs on either side, so that turning a page is instant. */
  function fetchNearby() {
    for (const step of [1, -1]) {
      const { kind, file } = records[(index + step + records.length) % records.length];
      if (kind !== 'photo' || nearby.has(file)) continue;
      const img = new Image();
      img.src = './media/' + file;
      nearby.set(file, img);
    }
  }

  function render(i, focus) {
    const lookingAround = focus === 'view';
    // The page being turned stays until the next one can be shown.
    const old = stage.querySelector('div.image-view.shown') || stage.querySelector('.leaving');
    clear();
    if (old) {
      old.className = 'image-view leaving';
      old.inert = true;
      old.querySelector('.here')?.remove();
      stage.append(old);
    }
    index = (i + records.length) % records.length;
    const item = records[index];
    journal.mark("photo/"+item.id);
    const body = BODIES.find(b => observations[b.id].includes(item));
    const marker = body?.pois?.find(p => p.id === item.poi);
    const coords = marker ? '  ·  지점 ' + Math.abs(marker.lat).toFixed(2) + '°' + (marker.lat < 0 ? 'S' : 'N')
      + '  ' + Math.abs(marker.lon).toFixed(2) + '°' + (marker.lon < 0 ? 'W' : 'E') : '';
    dialog.querySelector('.record-meta').textContent = [item.region || body?.nav, kindLabel[item.kind], item.mission].filter(Boolean).join('  /  ') + coords;
    dialog.querySelector('h2').textContent = item.title;
    dialog.querySelector('.caption p').textContent = item.description;
    credits.replaceChildren(item.credit + '  ', sourceLink('원본', item.source));
    pager.hidden = strip.hidden = records.length < 2;
    Array.from(strip.children).forEach((btn, n) => btn.setAttribute('aria-current', String(n === index)));
    const thumb = strip.children[index];
    if (thumb) strip.scrollLeft = thumb.offsetLeft - strip.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2;
    pager.querySelector('span').textContent = pad(index + 1) + ' / ' + pad(records.length);

    function fail() {
      clear();
      stage.textContent = '촬영 기록을 불러오지 못했습니다. 아래 원본 링크를 이용해 주세요.';
    }

    function ready(view) {
      stage.classList.remove('loading');
      view.classList.add('shown');
      const past = stage.querySelector('.leaving');
      if (past) past.animate({ opacity: [1, 0] }, { duration: FADE_MS, fill: 'forwards' }).onfinish = () => past.remove();
      if (view.localName === 'canvas') stir(READ_MS);
      fetchNearby();
    }

    if (item.kind === 'video') {
      old?.remove();
      const next = records.findIndex(record => record.id === item.followUp);
      const carryOn = next >= 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      film = mountVideo(stage, item, {
        fail,
        onEnd: () => { if (carryOn) visiting = setTimeout(() => render(next, 'view'), VISIT_MS); },
        onPlay: () => clearTimeout(visiting),
      });
      if (next >= 0) {
        const visit = document.createElement('button');
        visit.className = 'visit';
        visit.textContent = '착륙지 360° 둘러보기 →';
        visit.style.setProperty('--wait', VISIT_MS + 'ms');
        visit.onclick = () => render(next, 'view');
        stage.append(visit);
      }
    } else {
      stage.classList.add('loading');
      // Without WebGL the panorama is still a photograph.
      const around = item.kind === 'panorama' && canLookAround();
      dialog.classList.toggle('around', around);
      seen = around ? mountPanorama(stage, item, { ready, fail, onTap: tapped })
        : mountPhoto(stage, item, { ready, fail, onClose: () => dialog.close(),
          onSwipe: records.length > 1 && (step => render(index + step)) });
    }

    if (item.audio) {
      muteSound = mountSound(stage, item.audio);
      credits.append(document.createElement('br'), item.audio.credit + '  ', sourceLink('현장음 원본', item.audio.source));
      const hint = document.createElement('div');
      hint.className = 'pan-hint';
      hint.textContent = '드래그로 둘러보기';
      stage.append(hint);
      stage.querySelector('.image-view')?.addEventListener('pointermove', e => {
        if (e.buttons) hint.classList.add('done');
      });
    }
    // Replacing the stage can drop the keyboard's place; keep it in the archive.
    if (lookingAround || !dialog.contains(document.activeElement))
      (lookingAround ? stage.querySelector('.image-view') : dialog).focus({ preventScroll: true });
    onChange({ photo: item.id });
  }

  function open(list, i = 0) {
    records = list;
    strip.replaceChildren(...records.map((item, n) => {
      const b = document.createElement('button');
      b.title = item.title;
      const img = new Image();
      img.src = './media/thumb/' + item.id + '.webp';
      img.alt = item.title;
      b.append(img);
      b.onclick = () => { if (n !== index) render(n); };
      return b;
    }));
    if (!dialog.open) dialog.showModal();
    // Never leave the keyboard on the close button: Space would shut the photo.
    dialog.focus({ preventScroll: true });
    onView(true);
    render(i, records[i].kind === 'panorama' && 'view');
  }
  pager.firstElementChild.onclick = () => render(index - 1);
  pager.lastElementChild.onclick = () => render(index + 1);
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (!dialog.open) { clear(); nearby.clear(); dialog.classList.remove('bare'); onView(false); onChange({ photo: null }); }
  });
  dialog.addEventListener('keydown', e => {
    if (e.code === 'Space' && film && !e.target.matches('button,a')) {
      e.preventDefault();
      if (!e.repeat) film.toggle();
    }
    if (e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (seen?.key(e)) return e.preventDefault();
    if (e.key.startsWith('Arrow')) {
      if (records.length > 1 && e.key === 'ArrowLeft') render(index - 1);
      if (records.length > 1 && e.key === 'ArrowRight') render(index + 1);
      return;
    }
    if (e.repeat) return;
    // The physical key: a Korean layout types ㅗ here.
    if (e.code === 'KeyF') toggleFull();
    else if (e.code === 'KeyH') dialog.classList.toggle('bare');
    else stir();
  });
  // Escape brings hidden words back before it closes anything.
  dialog.addEventListener('cancel', e => {
    if (!dialog.classList.contains('bare')) return;
    e.preventDefault();
    dialog.classList.remove('bare');
  });
  dialog.addEventListener('pointermove', e => { if (!e.buttons && e.pointerType === 'mouse') stir(); });
  dialog.addEventListener('focusin', e => { if (e.target.matches(':focus-visible') && !e.target.matches('.image-view, .viewer')) stir(); });
  // A clicked button gives the keyboard back to the picture.
  dialog.addEventListener('click', e => {
    if (!e.detail || !e.target.closest('button') || !dialog.open) return;
    (stage.querySelector('.image-view:not(.leaving)') || dialog).focus({ preventScroll: true });
    if (!e.target.closest('.close')) stir();
  });
  /** Shows a record from history, turning the page when it is already here. */
  function show(list, i) {
    const at = dialog.open ? records.findIndex(r => r.id === list[i].id) : -1;
    if (at < 0) open(list, i);
    else if (at !== index) render(at);
  }
  return { open, show };
}
