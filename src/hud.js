import { journal } from './journal.js';
import { createExplorer, allTrips } from './explore.js';
import { createLobby } from './lobby.js';
import { HOME } from './route.js';
import { OVERVIEW, BODIES, navIndexOfBody } from './bodies.js';

const stations = [OVERVIEW, ...BODIES], EARTH = navIndexOfBody('earth');

export function createHud(root, start, { onGo, onRecenter, onRun, onToday, onView, onChange }) {
  const q = sel => root.querySelector(sel);
  const nav = q('.station-nav');
  const station = q('.station');
  const facts = q('.facts');
  const focus = q('.focus-toggle');
  const dateBar = q('.date-bar');
  const explorer = createExplorer(root, onView, (change) => {
    onChange(change);
    if (!change.trip) lobby.refresh();
  });
  const lobby = createLobby(root, allTrips(), explorer.begin);
  let current, home = false;

  const homeButton = document.createElement('button');
  homeButton.className = 'nav-item';
  homeButton.dataset.body = HOME;
  homeButton.innerHTML = '<i aria-hidden="true"></i><span>추천<span class="rest"> 체험</span></span>';
  homeButton.setAttribute('aria-label', '추천 체험');
  homeButton.onclick = q('.mission-row').onclick = goHome;
  nav.append(homeButton);

  const buttons = stations.map((body, i) => {
    const b = document.createElement('button');
    b.className = 'nav-item' + (body.parentNav ? ' is-moon' : '');
    b.dataset.body = body.id || 'system';
    b.innerHTML = '<i aria-hidden="true"></i><span></span>';
    b.querySelector('span').textContent = body.label;
    b.setAttribute('aria-label', body.label);
    b.title = body.id ? body.name : '태양계 전체 · 시간 여행 · 심우주 사진';
    // The menu is the way home when a globe has been turned out of sight.
    b.onclick = () => (i === current && !home ? recenter() : go(i));
    nav.append(b);
    return b;
  });

  function keepVisible() {
    const btn = home ? homeButton : buttons[current];
    if (nav.scrollWidth > nav.clientWidth) {
      // Centre the choice, then lean over if its first moon would stay hidden.
      const moon = !home && buttons[current + 1]?.classList.contains('is-moon') && !buttons[current + 1].hidden && buttons[current + 1];
      const pinned = homeButton.offsetWidth + 8;
      const middle = btn.offsetLeft + btn.offsetWidth / 2 - (nav.clientWidth + pinned) / 2;
      const reach = moon ? moon.offsetLeft + moon.offsetWidth + 26 - nav.clientWidth : 0;
      nav.scrollLeft = !home ? Math.min(btn.offsetLeft - pinned, Math.max(middle, reach)) : 0;
    } else if (home) nav.scrollTop = 0;
    else {
      const group = BODIES.filter(b => b.parentNav && b.parentNav === stations[current].id);
      const end = buttons[current + group.length];
      const bottom = end.offsetTop + end.offsetHeight;
      if (bottom > nav.scrollTop + nav.clientHeight) nav.scrollTop = bottom - nav.clientHeight;
      if (btn.offsetTop < nav.scrollTop) nav.scrollTop = btn.offsetTop;
    }
  }

  const whole = document.documentElement;
  function nameFocus() {
    const hidden = root.classList.contains('focused'), full = !!document.fullscreenElement;
    const label = full ? '전체 화면 끝내기 (F)' : hidden ? '정보 보이기 (H)' : document.fullscreenEnabled ? '전체 화면 (F)' : '정보 숨기기 (H)';
    focus.setAttribute('aria-pressed', String(hidden || full));
    focus.setAttribute('aria-label', label);
    focus.title = label;
  }
  function toggleHud() {
    const hidden = root.classList.toggle('focused');
    nameFocus();
    if (!hidden) keepVisible();
  }
  /** Fills the display and clears the words away, or undoes both. */
  let asking = false; // the display is on its way
  function toggleFull() {
    if (asking) return;
    if (document.fullscreenElement) return document.exitFullscreen();
    toggleHud();
    // Where the browser refuses, as on iPhones, hiding the words has to do.
    if (!root.classList.contains('focused') || !whole.requestFullscreen) return;
    asking = true;
    Promise.resolve(whole.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}).finally(() => (asking = false));
  }
  focus.onclick = toggleFull;
  document.addEventListener('fullscreenchange', () => {
    // The browser takes Escape for itself, so the words come back from here.
    if (!document.fullscreenElement && root.classList.contains('focused')) toggleHud();
    else nameFocus();
  });
  nameFocus();
  document.addEventListener('keydown', e => {
    if (root.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    // The physical key: a Korean layout types ㅗ here.
    if (e.code === 'KeyF') toggleFull();
    else if (e.code === 'KeyH' || (e.key === 'Escape' && root.classList.contains('focused'))) toggleHud();
    else if (e.key === 'Escape' && facts.open) facts.open = false;
  });

  function setStation(i) {
    current = i;
    const body = stations[i];
    if (body.id) dateBar.hidden = true;
    station.dataset.body = body.id || 'system';
    if (body.id) journal.mark('body/'+body.id);
    q('.designation').textContent = body.name;
    q('h1').textContent = body.label;
    q('.blurb').textContent = body.blurb;
    q('.hint-text').textContent = body.id==='earth' ? '드래그로 회전 · 휠을 끝까지 내리면 우주 여행' : body.hint;
    facts.open = false;
    q('.facts summary').textContent = body.id ? body.label + ' 정보' : '정보 · 방문 기록';
    const stats = body.stats.slice();
    if (!body.id) {
      stats.push({k:'방문한 천체',v:journal.count('body/')+' / '+BODIES.length});
      stats.push({k:'열어 본 촬영 기록',v:journal.count('photo/')+'개'});
    }
    q('.stats').replaceChildren(...stats.flatMap(({ k, v }) => {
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
      button.setAttribute('aria-current', String(idx === i && !home));
      button.classList.toggle('visited',journal.has('body/'+stations[idx].id));
      const owner = stations[idx].parentNav;
      button.hidden = !!owner && owner !== parent;
    });
    homeButton.setAttribute('aria-current', String(home));
    keepVisible();
  }

  const note = q('.scale-note'), noteText = note.textContent;
  let running = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const run = q('.run');
  const nameRun = () => { run.textContent = running ? '멈춤' : '흐르게'; };
  run.onclick = () => { running = !running; nameRun(); onRun(running); };
  q('.today').onclick = onToday;
  q('.date').onclick = () => explorer.begin({ at: 'system', type: 'time' });
  nameRun();
  function showDate(ms) {
    dateBar.hidden = ms === null;
    note.textContent = ms === null ? noteText : '행성의 방향은 날짜로 계산 · 거리와 크기는 조정';
    if (ms !== null) q('.date').textContent = new Date(ms).toISOString().slice(0,10).replaceAll('-','.');
  }

  function rest() {
    if (root.classList.contains('focused')) toggleHud();
    facts.open = false;
    station.scrollTop = 0;
  }
  function recenter() {
    rest();
    onRecenter();
  }
  function travel(i) {
    rest();
    const there = i === current;
    home = false;
    root.classList.remove('lobbying');
    setStation(i);
    if (!there) onGo(i);
  }
  /** The lobby floats over Earth, so stepping between the two moves no camera. */
  function enterHome() {
    if (home) return;
    rest();
    const there = current === EARTH;
    home = true;
    root.classList.add('lobbying');
    setStation(EARTH);
    lobby.refresh();
    if (!there) onGo(EARTH);
  }
  function goHome() {
    if (home) return recenter();
    enterHome();
    onChange({ station: HOME });
  }
  // A second tap on the same globe shouldn't move the camera away from
  // the spot someone has just rotated into view.
  function go(i) {
    if (current === i && !home) return rest();
    travel(i);
    onChange({ station: stations[i].id || 'system' });
  }
  /** Brings the interface to a view the address asked for. */
  function show(view) {
    explorer.leave(view);
    const i = Math.max(0, navIndexOfBody(view.station));
    if ((view.from || view.station) === HOME) enterHome();
    else if (i !== current || home) travel(i);
    explorer.enter(view);
  }
  facts.ontoggle = () => {
    if (facts.open) {
      if (!current) q('.stats dd:last-child').textContent = journal.count('photo/')+'개';
      station.scrollTop = station.scrollHeight;
    }
    else station.scrollTop = 0;
  };
  // Leave the globe in place while the user expands the information sheet.
  const sheets = new ResizeObserver(() => {
    // A frame later: this resizes other observed boxes.
    requestAnimationFrame(() => {
      const sheet = home ? q('.lobby') : station;
      if (sheet.clientHeight && !facts.open) root.style.setProperty('--sheet-height', sheet.clientHeight + 'px');
    });
  });
  sheets.observe(station);
  sheets.observe(q('.lobby'));
  setStation(start);
  window.addEventListener('resize', keepVisible);
  return { station: () => current, showPoi: explorer.showPoi, zoomOut: explorer.zoomOut, back: explorer.back, showDate, go, show };
}
