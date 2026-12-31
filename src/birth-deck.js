// Five cards dealt face down in front of Earth. The scene behind goes on; this
// file only moves the paper.
import { cardFile, shareData } from './birth-card.js';
import { shuffle } from './starlight.js';

const FLIP = 1250; // ms from the touch of a finger to a card lying still
const DEAL = 70; // ms between two dealt cards
const SHAPE = 1080 / 1350;
const LAYERS = 5; // sheets that give the card its thickness
const DEG = Math.PI / 180;

// The Big Dipper at its real places, [degrees across, declination].
const DIPPER = [[27.4, 49.3], [24, 54.9], [16.1, 56], [6.8, 57], [2.6, 53.7], [-5.2, 56.4], [-6.2, 61.8]];

/** The back of every card: orbits, the moon's month and the Big Dipper twice. */
function backArt() {
  const ring = (r, more = '') => `<circle r="${r}" ${more}/>`;
  const orbits = [58, 84, 112, 146].map((r, i) => {
    const a = [0.7, 2.6, 4.4, 5.7][i];
    return ring(r, 'opacity=".55"') + `<circle cx="${r * Math.cos(a)}" cy="${r * Math.sin(a)}" r="${[4, 5.5, 4.5, 8][i]}" fill="#f1cf93" stroke="none"/>`;
  }).join('');
  const month = Array.from({ length: 12 }, (_, i) => {
    const a = i * 30, lit = (1 - Math.cos(a * DEG)) / 2, R = 13;
    const bulge = R * Math.abs(1 - 2 * lit), waxing = a < 180;
    const side = waxing ? 1 : 0, inner = lit < 0.5 === waxing ? 0 : 1;
    const face = lit > 0.99 ? `<circle r="${R}" fill="#f1cf93"/>` : `<path fill="#f1cf93" stroke="none" d="M0-${R}A${R} ${R} 0 0 ${side} 0 ${R}A${bulge.toFixed(2)} ${R} 0 0 ${inner} 0-${R}"/>`;
    return `<g transform="translate(${(190 * Math.sin(a * DEG)).toFixed(1)} ${(190 * -Math.cos(a * DEG)).toFixed(1)})"><circle r="${R}" fill="#0b1630"/>${lit > 0.01 ? face : ''}</g>`;
  }).join('');
  const rays = Array.from({ length: 16 }, (_, i) => `<path d="M0-${i % 2 ? 30 : 42}L3.4-12h-6.8Z" fill="#f1cf93" stroke="none" transform="rotate(${i * 22.5})"/>`).join('');
  const stars = DIPPER.map(([x, y]) => [(-x + 10.6) * -6.4, (55.5 - y) * 11]);
  const dipper = `<g transform="translate(0 -256)"><path opacity=".6" d="M${stars.join('L')}L${stars[3]}"/>${stars.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.2" fill="#fff" stroke="none"/>`).join('')}</g>`;
  let seed = 7;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dust = Array.from({ length: 90 }, () => `<circle cx="${(chance() * 480 - 240).toFixed()}" cy="${(chance() * 610 - 305).toFixed()}" r="${(0.6 + chance() * 1.3).toFixed(1)}" opacity="${(0.25 + chance() * 0.6).toFixed(2)}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-270 -337.5 540 675"><defs><radialGradient id="g" r=".75"><stop stop-color="#24427c"/><stop offset=".5" stop-color="#101f45"/><stop offset="1" stop-color="#070d20"/></radialGradient></defs>
    <path fill="url(#g)" d="M-270-337.500h540v675h-540z"/><g fill="#cfe0ff">${dust}</g>
    <g fill="none" stroke="#e3bd7c" stroke-width="1.6"><rect x="-250" y="-317.500" width="500" height="635" rx="20" stroke-width="2.4"/><rect x="-241" y="-308.500" width="482" height="617" rx="14" opacity=".5"/>
    ${orbits}${ring(168, 'opacity=".8"')}${ring(212, 'opacity=".8"')}${month}${rays}${ring(9, 'fill="#fff" stroke="none"')}${dipper}<g transform="rotate(180)">${dipper}</g></g></svg>`;
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}

/** Where each of five cards lies. Sizes are fractions of a card held up close. */
export function layout(mode, width, height, count = 5) {
  const wide = width > height * 1.35 && height < 520; // a phone on its side
  const tall = wide ? height - 28 : Math.min(height - 158, 780, (width - 32) / SHAPE);
  const w = Math.round(tall * SHAPE),
    h = w / SHAPE;
  const hero = { x: wide ? -width * 0.17 : 0, y: wide ? 0 : -34, turn: 0, scale: 1 };
  if (mode === 'all') {
    const room = [width - 24, height - (wide ? 70 : 150)];
    let best = { size: 0 };
    for (let columns = 1; columns <= count; columns++) {
      const rows = Math.ceil(count / columns),
        size = Math.min(room[0] / columns, (room[1] / rows) * SHAPE, 330);
      if (size > best.size) best = { size, columns, rows };
    }
    const { size, columns, rows } = best;
    const spots = Array.from({ length: count }, (_, i) => {
      const row = Math.floor(i / columns),
        held = Math.min(columns, count - row * columns);
      return { x: ((i % columns) - (held - 1) / 2) * size, y: (row - (rows - 1) / 2) * (size / SHAPE) - (wide ? 12 : 10), turn: 0, scale: (size - 12) / w };
    });
    return { w, h, hero, spots, wide };
  }
  const size = Math.min(width * 0.36, height * 0.44 * SHAPE, 270),
    gap = Math.min((width - size * 1.34) / (count - 1), size * 0.76),
    lean = 7;
  const spots = Array.from({ length: count }, (_, i) => {
    const off = i - (count - 1) / 2;
    return { x: off * gap, y: off * off * size * 0.045 + height * (wide ? 0.02 : 0.05), turn: off * lean, scale: size / w };
  });
  return { w, h, hero, spots, wide };
}

export function createDeck({ host, url, draw, onOpen, onClose }) {
  const root = document.createElement('div');
  root.className = 'birth-deck';
  root.hidden = true;
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', '생일 카드 다섯 장');
  root.innerHTML = `<p class="lead" role="status"></p><i class="halo" aria-hidden="true"></i>
    <div class="table">${`<div class="birth-card"><div class="turn">${'<i class="sheet"></i>'.repeat(LAYERS)}<i class="back"><b></b></i><div class="front"><img alt="" draggable="false"><b></b></div></div><button></button></div>`.repeat(5)}</div>
    <div class="tell" aria-hidden="true"><strong></strong><span></span></div>
    <div class="acts"><button class="more"></button><button class="save">이미지 저장</button><button class="share">공유</button><button class="hide">닫기</button></div>`;
  root.style.setProperty('--back', backArt());
  host.append(root);
  const $ = (name) => root.querySelector(name);
  const lead = $('.lead'),
    paper = [...root.querySelectorAll('.birth-card')].map((el) => ({
      el, turn: el.querySelector('.turn'), img: el.querySelector('img'), hit: el.querySelector('button'), glints: [...el.querySelectorAll('b')],
    }));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let cards = [], // what lies in each place, already shuffled
    ms = 0,
    mode = 'fan', // fan, one or all
    held = -1,
    round = 0, // raised whenever a flip in the air no longer matters
    busy = false;
  const opened = () => cards.filter((c) => c.open).length;

  function place() {
    const spread = layout(mode === 'all' ? 'all' : 'fan', host.clientWidth, host.clientHeight);
    root.classList.toggle('wide', spread.wide);
    root.style.setProperty('--w', spread.w + 'px');
    root.style.setProperty('--h', spread.h + 'px');
    paper.forEach(({ el }, i) => {
      const own = mode === 'one' && i === held,
        s = own ? spread.hero : spread.spots[i];
      // Cards left on the table sink back while one is held up.
      const sink = mode === 'one' && !own ? spread.h * 0.22 : 0;
      el.style.transform = `translate3d(${s.x}px,${s.y + sink}px,0) rotate(${s.turn}deg) scale(${s.scale})`;
      el.style.zIndex = own ? 9 : i;
      el.classList.toggle('held', own);
    });
    root.style.setProperty('--x', spread.hero.x + 'px');
  }

  function render() {
    const left = cards.length - opened(),
      card = mode === 'one' && cards[held];
    root.dataset.mode = mode;
    lead.textContent = card ? '' : mode === 'all' ? '그날의 다섯 장' : left === 5 ? '한 장을 골라 보세요' : left ? '남은 카드 ' + left + '장' : '';
    paper.forEach(({ el, hit }, i) => {
      el.classList.toggle('open', !!cards[i]?.open);
      hit.disabled = mode === 'one';
      hit.setAttribute('aria-label', cards[i]?.open ? cards[i].name + ' 다시 보기' : i + 1 + '번째 카드 뒤집기');
    });
    const shown = card && card.open && !busy;
    $('.acts').hidden = busy;
    $('.more').hidden = $('.save').hidden = !shown;
    $('.more').textContent = left ? '한 장 더' : '모두 펼치기';
    $('.share').hidden = !shown || !card.share;
    $('.tell').hidden = !shown;
    if (!shown) return;
    $('.tell strong').textContent = card.title;
    $('.tell span').textContent = [card.sub, card.line].filter(Boolean).join(' · ');
    lead.textContent = card.name + ' · ' + opened() + ' / 5';
  }

  /** The picture of a card, drawn once and ready to be shown without a blink. */
  const load = (i) => (cards[i].ready ??= make(cards[i], paper[i].img));
  async function make(card, img) {
    const blob = await draw(card);
    if (gone || !cards.includes(card)) return; // the trip was left, or another birthday was dealt meanwhile
    card.file = new File([blob], cardFile(ms, card), { type: 'image/png' });
    card.url = URL.createObjectURL(blob);
    card.share = shareData(card.file, url, (data) => !!navigator.canShare?.(data));
    img.src = card.url;
    img.alt = [card.date, card.title, card.sub, card.line, ...card.facts.map((f) => f.join(' '))].filter(Boolean).map((t) => t.replace(/\.$/, '')).join('. ') + '.';
    await img.decode();
  }

  /** Lift, a breath of hesitation, the turn with light running over it, and rest. */
  function flip({ turn, glints }) {
    const timing = { duration: FLIP, fill: 'none' };
    const pose = (offset, y, z, x, easing = 'ease-in-out') => ({ offset, easing, transform: `translateZ(${z}px) rotateX(${x}deg) rotateY(${y}deg)` });
    const turning = turn.animate([
      pose(0, 180, 0, 0, 'cubic-bezier(.3,0,.3,1)'), pose(0.3, 196, 50, 5, 'cubic-bezier(.55,0,.35,1)'),
      pose(0.72, -9, 70, -3, 'cubic-bezier(.3,0,.4,1)'), pose(1, 0, 0, 0),
    ], timing);
    for (const [i, b] of glints.entries())
      b.animate([
        { offset: 0, opacity: 0, transform: 'translateX(-70%)' }, { offset: i ? 0.5 : 0.22, opacity: 0, transform: 'translateX(-70%)' },
        { offset: i ? 0.66 : 0.4, opacity: 1 }, { offset: i ? 0.95 : 0.55, opacity: 0, transform: 'translateX(70%)' }, { offset: 1, opacity: 0 },
      ], timing);
    $('.halo').animate([
      { opacity: 0, transform: 'scale(.6)' }, { offset: 0.42, opacity: 0.15, transform: 'scale(.8)' },
      { offset: 0.58, opacity: 1, transform: 'scale(1.06)' }, { opacity: 0, transform: 'scale(1.3)' },
    ], { duration: FLIP * 1.5, easing: 'ease-out' });
    return turning.finished.catch(() => {});
  }

  async function pick(i) {
    if (busy || mode === 'one') return;
    const mine = ++round,
      card = cards[i],
      fresh = !card.open;
    held = i;
    mode = 'one';
    busy = fresh;
    place();
    render();
    if (fresh) {
      try {
        await load(i);
      } catch (error) {
        console.error(error);
        if (mine !== round) return;
        card.ready = null; // the next touch tries again
        busy = false;
        mode = 'fan';
        place();
        render();
        lead.textContent = '카드를 그리지 못했습니다. 다시 골라 주세요.';
        return;
      }
      if (mine !== round) return;
      card.open = true;
      paper[i].el.classList.add('open');
      if (!calm.matches) await flip(paper[i]);
      if (mine !== round) return;
      busy = false;
      render();
    }
    $('.more').focus({ preventScroll: true });
  }

  function toTable() {
    round++;
    for (const animation of paper[held]?.turn.getAnimations() ?? []) animation.finish();
    busy = false;
    mode = opened() === cards.length ? 'all' : 'fan';
    const from = held;
    held = -1;
    place();
    render();
    paper[from]?.hit.focus({ preventScroll: true });
  }

  function open() {
    if (!root.hidden || !cards.length) return;
    mode = opened() === cards.length ? 'all' : 'fan';
    held = -1;
    root.hidden = false;
    place();
    render();
    if (!calm.matches)
      paper.forEach(({ el }, i) =>
        el.animate([{ transform: `translate3d(0,${host.clientHeight * 0.75}px,0) rotate(${(i - 2) * 2}deg) scale(.4)`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: el.style.transform }], {
          duration: 850, delay: i * DEAL, easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'backwards',
        }));
    onOpen();
    paper[0].hit.focus({ preventScroll: true });
  }

  function close() {
    if (root.hidden) return;
    round++;
    busy = false;
    root.hidden = true;
    onClose();
  }

  /** One step back: the held card returns to the table, then the table clears. */
  function back() {
    if (root.hidden) return false;
    if (mode === 'one') toTable();
    else close();
    return true;
  }

  const forget = () => cards.forEach((c) => c.url && URL.revokeObjectURL(c.url));
  let gone = false;
  const release = () => ((gone = true), forget());
  /** Lays out another birthday, face down and shuffled. */
  function deal(list, day) {
    forget();
    ms = day;
    cards = shuffle(list).map((card) => ({ ...card, open: false }));
    for (const { img } of paper) img.removeAttribute('src');
    round++;
  }

  paper.forEach(({ hit }, i) => (hit.onclick = () => pick(i)));
  $('.more').onclick = toTable;
  $('.hide').onclick = close;
  $('.save').onclick = () => {
    const a = document.createElement('a');
    a.download = cards[held].file.name;
    a.href = cards[held].url;
    a.click();
  };
  $('.share').onclick = () =>
    navigator.share(cards[held].share).catch((error) => {
      if (error.name !== 'AbortError') lead.textContent = '공유할 수 없습니다. 이미지 저장을 이용해 주세요.';
    });
  root.onclick = (e) => {
    if (!e.target.closest('button') && !e.target.closest('.held')) back();
  };
  root.onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key],
      at = paper.findIndex(({ hit }) => hit === document.activeElement);
    if (step && at >= 0) paper[(at + step + paper.length) % paper.length].hit.focus();
  };
  // A held card leans a little towards the mouse, as paper in a hand would.
  root.onpointermove = (e) => {
    if (e.pointerType !== 'mouse' || mode !== 'one' || busy || calm.matches) return;
    const { el } = paper[held],
      box = el.getBoundingClientRect(),
      lean = (at, from, size) => Math.max(-1, Math.min(1, ((at - from) / size) * 2 - 1));
    el.style.setProperty('--ry', lean(e.clientX, box.left, box.width) * 5 + 'deg');
    el.style.setProperty('--rx', lean(e.clientY, box.top, box.height) * -5 + 'deg');
  };

  return {
    deal, open, close, back, place, release,
    get isOpen() { return !root.hidden; },
    /** Draws one more picture ahead of time; false once all are ready. */
    async prepare() {
      const i = cards.findIndex((c) => !c.ready);
      if (i < 0) return false;
      await load(i);
      return true;
    },
  };
}
