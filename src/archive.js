import { journal } from './journal.js';
import { observations } from './observations.js';
import { BODIES } from './bodies.js';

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

// Keep the whole horizontal sweep continuous without inventing sky or ground
// outside Mastcam-Z's vertical coverage. Photos support drag, wheel and pinch.
function mountImage(stage, record, fail) {
  const panorama = record.kind === 'panorama';
  const view = document.createElement('div');
  view.className = 'image-view';
  view.tabIndex = 0;
  view.setAttribute('role', 'img');
  view.setAttribute('aria-label', record.title + (panorama ? ' · 방향키로 둘러보기' : ''));
  const zoom = document.createElement('button');
  zoom.className = 'zoom';
  const img = new Image();
  let factor = 1;
  let x = panorama ? 0.2 : 0, y = 0;
  let width, height;
  const pointers = new Map();
  function draw() {
    if (!img.naturalWidth || !view.clientWidth || !view.clientHeight) return;
    const w = view.clientWidth, h = view.clientHeight;
    const ratio = img.naturalWidth / img.naturalHeight;
    width = (panorama ? Math.max(w * 4, h * ratio * 1.5) : Math.min(w, h * ratio)) * factor;
    height = width / ratio;
    const dx = Math.max(0, (width - w) / 2);
    const dy = Math.max(0, (height - h) / 2);
    if (!panorama) x = Math.max(-dx / width, Math.min(dx / width, x));
    y = Math.max(-dy / height, Math.min(dy / height, y));
    view.style.backgroundSize = width + 'px auto';
    view.style.backgroundPosition = (w / 2 - width * (0.5 + x)) + 'px ' + (h / 2 - height * (0.5 + y)) + 'px';
    view.classList.toggle('draggable', panorama || factor > 1);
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
    const next = Math.max(1, Math.min(5, factor * ratio));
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
  };
  view.onpointermove = e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    pointers.set(e.pointerId, e);
    const other = [...pointers.values()].find(p => p.pointerId !== e.pointerId);
    if (!other) return move(prev.clientX-e.clientX, prev.clientY-e.clientY);
    const distance = p => Math.hypot(p.clientX-other.clientX, p.clientY-other.clientY);
    resize(distance(e)/Math.max(1,distance(prev)), (e.clientX+other.clientX)/2, (e.clientY+other.clientY)/2);
  };
  view.onlostpointercapture = e => pointers.delete(e.pointerId);
  view.onkeydown = e => {
    if (!panorama && factor === 1) return;
    const steps = { ArrowLeft: [-70, 0], ArrowRight: [70, 0], ArrowUp: [0, -70], ArrowDown: [0, 70] };
    if (steps[e.key]) {
      e.preventDefault();
      e.stopPropagation();
      move(...steps[e.key]);
    }
  };
  zoom.onclick = () => {
    factor = factor > 1 ? 1 : 2;
    draw();
  };
  stage.append(view, zoom);
  const observer = new ResizeObserver(draw);
  observer.observe(view);
  img.onload = () => {
    view.style.backgroundImage = 'url("' + img.src + '")';
    view.style.backgroundRepeat = panorama ? 'repeat-x' : 'no-repeat';
    if (panorama) y = -0.5;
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

export function createArchive(root, onView) {
  const dialog = root.querySelector('.viewer');
  const stage = dialog.querySelector('.stage');
  const pager = dialog.querySelector('.pager');
  const credits = dialog.querySelector('.credits');
  const strip = dialog.querySelector('.filmstrip');
  let records, index, unmount;

  function clear() {
    unmount?.();
    unmount = null;
    stage.querySelectorAll('video, audio').forEach(media => {
      media.onerror = media.onended = null;
      media.pause();
      media.removeAttribute('src');
      media.load();
    });
    stage.replaceChildren();
    stage.classList.remove('loading');
  }

  function render(i) {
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
    pager.querySelector('span').textContent = pad(index + 1) + ' / ' + pad(records.length);

    function fail() {
      clear();
      stage.textContent = '촬영 기록을 불러오지 못했습니다. 아래 원본 링크를 이용해 주세요.';
    }

    if (item.kind === 'video') {
      const video = document.createElement('video');
      video.playsInline = video.controls = true;
      video.setAttribute('aria-label', item.title);
      video.onerror = fail;
      video.src = './media/' + item.file;
      stage.append(video);
      const next = records.findIndex(record => record.id === item.followUp);
      if (next >= 0) {
        const visit = document.createElement('button');
        visit.className = 'visit';
        visit.textContent = '착륙지 360° 둘러보기 →';
        visit.onclick = () => render(next);
        stage.append(visit);
      }
      video.play().catch(() => {}); // Native controls remain available if autoplay is blocked.
    } else {
      stage.classList.add('loading');
      unmount = mountImage(stage, item, fail);
    }

    if (item.audio) {
      const panel = document.createElement('div');
      panel.className = 'sound';
      const audio = document.createElement('audio');
      audio.controls = true;
      audio.preload = 'none';
      audio.src = './media/' + item.audio.file;
      audio.setAttribute('aria-label', '화성 현장음 재생');
      audio.onerror = () => { panel.textContent = '현장음 원본 링크를 이용해 주세요.'; };
      panel.append('화성 현장음 · SOL 1', audio);
      stage.append(panel);
      credits.append(document.createElement('br'), item.audio.credit + '  ', sourceLink('현장음 원본', item.audio.source));
      const hint = document.createElement('div');
      hint.className = 'pan-hint';
      hint.textContent = '↔ 드래그로 둘러보기';
      stage.append(hint);
    }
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
    dialog.showModal();
    onView(true);
    render(i);
  }
  pager.firstElementChild.onclick = () => render(index - 1);
  pager.lastElementChild.onclick = () => render(index + 1);
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (!dialog.open) { clear(); onView(false); }
  });
  dialog.addEventListener('keydown', e => {
    if (e.target.matches('video,audio') || records.length < 2) return;
    if (e.key === 'ArrowLeft') render(index - 1);
    if (e.key === 'ArrowRight') render(index + 1);
  });
  return { open };
}
