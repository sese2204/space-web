import { journal } from './journal.js';
import { observations } from './observations.js';
import { BODIES } from './bodies.js';
import { canLookAround, mountPanorama } from './panorama.js';
import { mountSound, mountVideo } from './player.js';

const kindLabel = { photo: '사진', panorama: '360° 파노라마', video: '영상' };
const pad = n => String(n).padStart(2, '0');
function sourceLink(label, href) {
  const link = document.createElement('a');
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = label + ' ↗';
  return link;
}

// Photos support drag, wheel and pinch. At their own size a sideways drag
// belongs to the album: `onSwipe` receives -1 or 1.
const SWIPE_PX = 48;
function mountPhoto(stage, record, fail, onSwipe) {
  const view = document.createElement('div');
  view.className = 'image-view';
  view.tabIndex = 0;
  view.setAttribute('role', 'img');
  view.setAttribute('aria-label', record.title);
  const zoom = document.createElement('button');
  zoom.className = 'zoom';
  const img = new Image();
  let factor = 1, x = 0, y = 0;
  let width, height, swipe = 0;
  const pointers = new Map();
  // Small originals only turn to mush when stretched further.
  const limit = () => Math.max(1.6, Math.min(5, img.naturalWidth * 1.6 * factor / width));
  function draw() {
    if (!img.naturalWidth || !view.clientWidth || !view.clientHeight) return;
    const w = view.clientWidth, h = view.clientHeight;
    const ratio = img.naturalWidth / img.naturalHeight;
    width = Math.min(w, h * ratio) * factor;
    height = width / ratio;
    const dx = Math.max(0, (width - w) / 2);
    const dy = Math.max(0, (height - h) / 2);
    x = Math.max(-dx / width, Math.min(dx / width, x));
    y = Math.max(-dy / height, Math.min(dy / height, y));
    view.style.backgroundSize = width + 'px auto';
    view.style.backgroundPosition = (w / 2 - width * (0.5 + x)) + 'px ' + (h / 2 - height * (0.5 + y)) + 'px';
    view.style.translate = swipe + 'px 0';
    view.classList.toggle('draggable', factor > 1);
    zoom.textContent = factor > 1 ? '− 원래 크기' : '＋ 확대';
  }
  function move(dx, dy) {
    if (!width) return;
    x += dx / width;
    y += dy / height;
    draw();
  }
  function resize(ratio, clientX, clientY) {
    if (!width) return;
    const next = Math.max(1, Math.min(limit(), factor * ratio));
    const rect = view.getBoundingClientRect();
    // Keep the pixel beneath the cursor (or touch midpoint) in place.
    x += (clientX - rect.left - rect.width / 2) / width * (1 - factor / next);
    y += (clientY - rect.top - rect.height / 2) / height * (1 - factor / next);
    factor = next;
    draw();
  }
  view.onwheel = e => {
    e.preventDefault();
    resize(Math.exp(-.002*e.deltaY), e.clientX, e.clientY);
  };
  view.onpointerdown = e => {
    if (e.button !== 0 || pointers.size >= 2) return;
    view.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    if (pointers.size > 1) swipe = 0;
  };
  view.onpointermove = e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    pointers.set(e.pointerId, e);
    const other = [...pointers.values()].find(p => p.pointerId !== e.pointerId);
    if (!other) {
      if (factor > 1) return move(prev.clientX-e.clientX, prev.clientY-e.clientY);
      if (onSwipe) swipe += e.clientX - prev.clientX;
      return draw();
    }
    const distance = p => Math.hypot(p.clientX-other.clientX, p.clientY-other.clientY);
    resize(distance(e)/Math.max(1,distance(prev)), (e.clientX+other.clientX)/2, (e.clientY+other.clientY)/2);
  };
  view.onlostpointercapture = e => {
    pointers.delete(e.pointerId);
    const moved = swipe;
    swipe = 0;
    draw();
    if (Math.abs(moved) > SWIPE_PX) onSwipe(moved < 0 ? 1 : -1);
  };
  view.onkeydown = e => {
    if (factor === 1) return;
    const steps = { ArrowLeft: [-70, 0], ArrowRight: [70, 0], ArrowUp: [0, -70], ArrowDown: [0, 70] };
    if (steps[e.key]) {
      e.preventDefault();
      e.stopPropagation();
      move(...steps[e.key]);
    }
  };
  zoom.onclick = () => {
    factor = factor > 1 ? 1 : Math.min(2, limit());
    draw();
  };
  stage.append(view, zoom);
  const observer = new ResizeObserver(draw);
  observer.observe(view);
  img.onload = () => {
    view.style.backgroundImage = 'url("' + img.src + '")';
    view.style.backgroundRepeat = 'no-repeat';
    draw();
    stage.classList.remove('loading');
  };
  img.onerror = fail;
  img.src = './media/' + record.file;
  return () => {
    observer.disconnect();
    img.onload = img.onerror = null;
  };
}

// `onChange` hears which record is in view, or null once the archive closes.
export function createArchive(root, onView, onChange) {
  const dialog = root.querySelector('.viewer');
  const stage = dialog.querySelector('.stage');
  const pager = dialog.querySelector('.pager');
  const credits = dialog.querySelector('.credits');
  const strip = dialog.querySelector('.filmstrip');
  let records, index, unmount, muteSound, film;

  function clear() {
    unmount?.();
    muteSound?.();
    film?.unmount();
    unmount = muteSound = film = null;
    stage.querySelectorAll('video, audio').forEach(media => {
      media.onerror = media.onended = media.onplay = media.onpause = media.ontimeupdate = null;
      media.pause();
      media.removeAttribute('src');
      media.load();
    });
    stage.replaceChildren();
    stage.classList.remove('loading');
  }

  function render(i, focus) {
    const lookingAround = focus === 'view';
    clear();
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

    if (item.kind === 'video') {
      film = mountVideo(stage, item, fail);
      const next = records.findIndex(record => record.id === item.followUp);
      if (next >= 0) {
        const visit = document.createElement('button');
        visit.className = 'visit';
        visit.textContent = '착륙지 360° 둘러보기 →';
        visit.onclick = () => render(next, 'view');
        stage.append(visit);
      }
    } else {
      stage.classList.add('loading');
      // Without WebGL the panorama is still a photograph.
      const around = item.kind === 'panorama' && canLookAround();
      unmount = around ? mountPanorama(stage, item, fail)
        : mountPhoto(stage, item, fail, records.length > 1 && (step => render(index + step)));
    }

    if (item.audio) {
      muteSound = mountSound(stage, item.audio);
      credits.append(document.createElement('br'), item.audio.credit + '  ', sourceLink('현장음 원본', item.audio.source));
      const hint = document.createElement('div');
      hint.className = 'pan-hint';
      hint.textContent = '드래그로 둘러보기';
      stage.append(hint);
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
    if (!dialog.open) { clear(); onView(false); onChange({ photo: null }); }
  });
  dialog.addEventListener('keydown', e => {
    if (e.code === 'Space' && film && !e.target.matches('button,a')) {
      e.preventDefault();
      if (!e.repeat) film.toggle();
    }
    if (e.target.matches('input') || records.length < 2) return;
    if (e.key === 'ArrowLeft') render(index - 1);
    if (e.key === 'ArrowRight') render(index + 1);
  });
  /** Shows a record from history, turning the page when it is already here. */
  function show(list, i) {
    const at = dialog.open ? records.findIndex(r => r.id === list[i].id) : -1;
    if (at < 0) open(list, i);
    else if (at !== index) render(at);
  }
  return { open, show };
}
