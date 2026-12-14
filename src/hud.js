import { createExplorer } from './explore.js';
import { OVERVIEW, BODIES } from './bodies.js';

const stations = [OVERVIEW, ...BODIES];

export function createHud(root, start, { onGo, onView }) {
  const q = sel => root.querySelector(sel);
  const nav = q('.station-nav');
  const station = q('.station');
  const facts = q('.facts');
  const focus = q('.focus-toggle');
  const explorer = createExplorer(root, onView);
  let current;

  const buttons = stations.map((body, i) => {
    const b = document.createElement('button');
    b.className = 'nav-item' + (body.parentNav ? ' is-moon' : '');
    b.dataset.body = body.id || 'system';
    b.innerHTML = '<i aria-hidden="true"></i><span></span>';
    b.querySelector('span').textContent = body.label;
    b.setAttribute('aria-label', body.label);
    b.title = body.id ? body.name : '태양계 전체 · 시간 여행 · 심우주 사진';
    b.onclick = () => go(i);
    nav.append(b);
    return b;
  });

  function keepVisible() {
    const btn = buttons[current];
    if (nav.scrollWidth > nav.clientWidth) {
      const reserved = buttons[0].offsetWidth;
      nav.scrollLeft = current ? btn.offsetLeft + (btn.offsetWidth - nav.clientWidth - reserved) / 2 : 0;
    } else {
      const group = BODIES.filter(b => b.parentNav && b.parentNav === stations[current].id);
      const end = buttons[current + group.length];
      const bottom = end.offsetTop + end.offsetHeight;
      if (bottom > nav.scrollTop + nav.clientHeight) nav.scrollTop = bottom - nav.clientHeight;
      if (btn.offsetTop < nav.scrollTop) nav.scrollTop = btn.offsetTop;
    }
  }

  function toggleHud() {
    const hidden = root.classList.toggle('focused');
    const label = hidden ? '정보 보이기' : '정보 숨기기';
    focus.setAttribute('aria-pressed', String(hidden));
    focus.setAttribute('aria-label', label);
    focus.title = label + ' (H)';
    if (!hidden) keepVisible();
  }
  focus.onclick = toggleHud;
  document.addEventListener('keydown', e => {
    if (root.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key.toLowerCase() === 'h' || (e.key === 'Escape' && root.classList.contains('focused'))) toggleHud();
    else if (e.key === 'Escape' && facts.open) facts.open = false;
  });

  function setStation(i) {
    current = i;
    const body = stations[i];
    station.dataset.body = body.id || 'system';
    q('.designation').textContent = body.name;
    q('h1').textContent = body.label;
    q('.blurb').textContent = body.blurb;
    q('.hint-text').textContent = body.hint;
    facts.open = false;
    q('.facts summary').textContent = body.id ? body.label + ' 정보' : '태양계 정보';
    q('.stats').replaceChildren(...body.stats.flatMap(({ k, v }) => {
      const key = document.createElement('dt');
      const value = document.createElement('dd');
      key.textContent = k;
      value.textContent = v;
      return [key, value];
    }));
    explorer.setStation(body);
    station.scrollTop = 0;
    const parent = body.parentNav || body.id;
    buttons.forEach((button, idx) => {
      button.setAttribute('aria-current', String(idx === i));
      const owner = stations[idx].parentNav;
      button.hidden = !!owner && owner !== parent;
    });
    keepVisible();
  }

  function go(i) {
    if (root.classList.contains('focused')) toggleHud();
    // A second tap on the same globe shouldn't move the camera away from
    // the spot someone has just rotated into view.
    if (current === i) {
      facts.open = false;
      station.scrollTop = 0;
      return;
    }
    setStation(i);
    onGo(i);
  }
  facts.ontoggle = () => {
    if (facts.open) station.scrollTop = station.scrollHeight;
    else station.scrollTop = 0;
  };
  // Leave the globe in place while the user expands the information sheet.
  new ResizeObserver(() => {
    if (station.clientHeight && !facts.open) {
      root.style.setProperty('--sheet-height', station.clientHeight + 'px');
    }
  }).observe(station);
  setStation(start);
  window.addEventListener('resize', keepVisible);
  return { station: () => current, showPoi: explorer.showPoi, go };
}
