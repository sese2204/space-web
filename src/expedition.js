// Free exploration: fly a lander down anywhere, then drive, fly or walk on.
import * as T from 'three';
import { createLand } from './land.js';
import { collide, crafts, flare, guide, heading, place, skirt, step, turn, verdict } from './physics.js';
import { loadCraft, loadRelics } from './craft.js';
import { bulk, labels, sites, weigh } from './sites.js';
import { spacecraft } from './spacecraft.js';
import { createHangar } from './hangar.js';
import { createChase } from './chase.js';
import { createStroll } from './stroll.js';
import { createRide } from './ride.js';
import { createBlips } from './blips.js';
import { createDust, createTracks, scour } from './dust.js';
import { createControls, pads } from './controls.js';
import { instruments } from './instruments.js';
import { createSeeker, metres } from './seeker.js';
import { advise, average, bonus, book, briefly, CEILING, clocked, closing, doneCount, findGoals, findShots, furnish, help, intro, jobs, deeds, landingScore, laserFacts, levelSpot, mineralOf, near2, nextStop, photoScore, REACH, sameRock, samples, spotOf, startTour, worded, worth } from './errands.js';
import { besideOrbit, createErrandView, photograph, reliefMap } from './errand-view.js';
import { BEAM, createSurvey } from './laser.js';

const { clamp } = T.MathUtils;
const CARD_WAIT = 3.4; // seconds the last result stays before the closing card
const HARD = 2.6; // metres per second from which a rover's wheels throw stones
const THIRST = 8; // an eighth of the tank on one flight leaves nothing extra
const FALLEN = 0.8; // radians
const KNOCKED = 1.6; // seconds a helicopter that was hit leaves its rotors off
const NEARING = 70; // metres from which a lander is told about the place it comes to
const AIDED = 15; // metres: whoever lets the computer fly below this has had help landing
const SPARED = 0.97; // how far the heat of Venus goes once there is nothing left to do there
const STAGE_ROOM = 9; // metres from the old descent stage at which two sets of legs clear each other

export async function mount(host, signal, item, open) {
  const site = item.site, spec = sites[site];
  host.innerHTML = `<section class="surface sortie">
    <canvas tabindex="0" aria-label="3D 지형. 드래그로 시선을 바꾸고 WASD와 Space로 조종하세요"></canvas>
    <div class="telemetry"><small></small><h2></h2><p role="status"></p></div>
    <div class="locator"><img alt="북쪽이 위인 지형 지도"></div>
    <dl class="gauges"></dl>
    <div class="toast" role="status">지형을 준비하고 있습니다…</div>
    <div class="garage" role="group" aria-label="탈것"></div>
    <div class="sortie-tools"></div>
    <figure class="find" hidden><canvas width="300" height="200"></canvas><figcaption></figcaption></figure>
    <button class="act" hidden><span></span><kbd>F</kbd></button>
    <div class="finish" role="status" hidden><h3></h3><strong></strong><p></p><div class="album"></div><div><button class="again">다시 하기</button><button>계속 다니기</button></div></div>
    <div class="walk-help"></div>
    ${pads}
  </section>`;
  const root = host.firstElementChild, q = (s) => root.querySelector(s), canvas = q('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = spec.exposure;
  const camera = new T.PerspectiveCamera(56, 1, 0.08, 14000);
  let frame, land;
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    land?.dispose();
    land?.scene.traverse((obj) => {
      if (obj.isInstancedMesh) obj.dispose();
      obj.geometry?.dispose();
      for (const m of [].concat(obj.material || [])) {
        for (const value of Object.values(m)) if (value?.isTexture) value.dispose();
        m.dispose();
      }
    });
    renderer.dispose();
    renderer.forceContextLoss();
  }, { once: true });

  const kinds = spec.units.filter((u) => u !== 'walk');
  // Only the craft to begin with is waited for.
  const first = kinds.includes(item.unit) ? item.unit : 'lander', firstType = first === 'lander' ? spec.lander : first, source = spacecraft(firstType, signal);
  const [ready, relics, model] = await Promise.all([
    createLand(site, renderer, signal),
    site === 'moon' ? loadRelics(signal, source) : null,
    loadCraft(firstType, signal, source),
  ]);
  signal.throwIfAborted();
  land = ready;
  const { scene, planet, shape } = land, { height } = shape;
  const dust = createDust(planet), tracks = createTracks();
  scene.add(dust.points, tracks.mesh, model.root);
  q('small').textContent = '자유 탐험  /  ' + spec.code;
  q('h2').textContent = spec.name;
  q('.locator img').src = land.photo ? land.photo.image.src : reliefMap(land);

  if (relics) {
    // Eagle's lower half still stands here. Where the flag lies is only suggested.
    const stage = place(crafts.eagle, height, 0, 0, 0);
    for (let i = 0; i < 480; i++) step(crafts.eagle, stage, { x: 0, z: 0, up: -1 }, planet, height, 1 / 60);
    relics.root.position.set(...stage.at);
    relics.root.quaternion.set(...stage.q);
    relics.root.children[0].position.y = -crafts.eagle.stand;
    relics.flag.position.set(-6.4, height(-6.4, 5) + 0.02, 5);
    relics.flag.rotation.y = 0.7;
    scene.add(relics.root, relics.flag);
    for (let k = 0; k < 7; k++) {
      const a = k * 0.9 + 0.4, x = Math.cos(a), z = Math.sin(a);
      for (let d = 3.6; d < 8 + 5 * Math.abs(Math.sin(k * 7)); d += 0.62) {
        const side = Math.round(d / 0.62) % 2 ? 0.13 : -0.13, bend = 0.5 * Math.sin(d * 0.5 + k), px = x * d - z * (side + bend), pz = z * d + x * (side + bend);
        tracks.press([px - x * 0.16, pz - z * 0.16], [px + x * 0.16, pz + z * 0.16], 0.065, shape.bare, 0);
      }
    }
  }
  const goals = [...(spec.goal ? [{ x: 0, z: 0, name: spec.goal, fact: '하강단이 그대로 서 있습니다. 깃발은 이륙할 때 쓰러졌습니다 · 자리는 연출' }] : []), ...findGoals(shape, land.limit)];
  const { stops, extras } = furnish(shape, goals, !!relics), units = {};
  if (spec.sight) {
    const shots = findShots(shape, spec.sight, units);
    stops.forEach((g, i) => (g.shot = shots[i]));
  }
  const errands = createErrandView(scene, shape, stops, extras, spec.units.includes('walk') && samples[site]);
  signal.addEventListener('abort', errands.dispose, { once: true });
  const state = { p: 0, yaw: 0, pitch: 0.24, zoom: 1, playing: false, thrust: 0, inside: () => active.id === 'walk' };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, chase = createChase(camera, shape, state, calm), { focus } = chase, blips = createBlips(state, signal);
  const ride = spec.units.includes('rover') ? createRide({ scene, shape, site, map: q('.locator'), width: land.width, blips, cheer }) : null;
  const newRocks = () => ride?.deal().forEach((rock, i) => (stops[i].rock = rock));
  newRocks();
  const starts = { lander: [-210, 165], rover: [0, 0], heli: [-4.5, -2.5], walk: [0, 0] }, tours = {};
  // The old landing site comes first for whoever flies down to it.
  const fresh = (id) => startTour(stops, id, ...starts[id], relics && id === 'lander' ? 0 : -1);
  let seeking = true;
  /** The heading from a place to the next stop of a craft. */
  const towards = (id, x, z) => {
    const g = stops[tours[id].aim], at = g && spotOf(g, id);
    return Math.atan2((at?.x ?? 0) - x, (at?.z ?? 0) - z);
  };

  const hangar = createHangar({ land, camera, signal, units, arrived, failed });
  for (const id of kinds) {
    const type = id === 'lander' ? spec.lander : id;
    units[id] = { id, type, craft: crafts[type], model: id === first ? model : hangar.ghost(), here: id === first, body: null, last: [] };
  }
  if (spec.units.includes('walk')) units.walk = { id: 'walk', at: new T.Vector3(), v: new T.Vector3(), stride: 0, last: null };
  function launch() {
    const u = units.lander;
    const [x, z] = starts.lander, way = towards('lander', x, z);
    u.body = place(u.craft, height, x, z, way, spec.from || (site === 'moon' ? 120 : 140));
    u.body.v = [Math.sin(way) * 13.6, -2, Math.cos(way) * 13.6];
    u.judged = 0;
    u.tank = 1;
    u.flown = true;
    u.aided = warned = false;
    warmth = 0;
    return u;
  }
  let warmth = 0, warned = false; // seconds spent in the heat of Venus
  // Craft start off towards their first stop, so tours come first; the helicopter's looks for the craft themselves.
  for (const id of spec.units) if (id !== 'heli') tours[id] = fresh(id);
  launch();
  if (units.rover) units.rover.body = place(units.rover.craft, shape.track, ...starts.rover, towards('rover', ...starts.rover));
  if (units.heli) (units.heli.body = place(units.heli.craft, height, ...starts.heli, 0.4)), (tours.heli = fresh('heli'));
  const tops = Object.fromEntries(spec.units.map((id) => [id, book.best(site, id)]));
  for (const u of Object.values(units)) {
    const dot = document.createElement('i');
    dot.title = labels[u.id];
    q('.locator').append(dot);
    u.dot = dot;
  }

  const controls = createControls(root, canvas, signal, state);
  const seeker = createSeeker(root, canvas, camera), spot = new T.Vector3();
  const flags = stops.map(() => document.createElement('i'));
  q('.locator').append(...flags);
  const card = q('.finish'), [redo, stay] = card.querySelectorAll('button'), act = q('.act'), find = q('.find'), slate = find.querySelector('canvas');
  const coarse = matchMedia('(pointer:coarse)');
  let offer = null, here = -1; // what the action key would work on right now, and the stop below a flyer
  /** Leads on to the nearest place still open, and offers what can be done here. */
  function lead(x, z, y) {
    const id = active.id, tour = tours[id];
    tour.aim = nextStop(stops, tour, x, z);
    const g = stops[tour.aim], at = g && spotOf(g, id), on = seeking && !tour.over;
    ride?.show(seeking && id === 'rover', clock);
    flags.forEach((el, i) => {
      const spot = spotOf(stops[i], id);
      el.hidden = !on || (tour.done[i] !== null && !active.craft?.engine);
      el.className = i === tour.aim ? 'goal' : tour.done[i] === null ? 'stop' : 'stop done';
      el.style.transform = `translate(${(spot.x / land.width) * 100}cqw,${(spot.z / land.width) * 100}cqw)`;
    });
    errands.show(tour, on, clock, x, z);
    const d = at ? near2(at.x, at.z, x, z) : Infinity, gap = y - height(x, z), close = d < REACH[id];
    offer = null;
    here = -1;
    if (on && active.craft?.engine) stops.forEach((s, i) => {
      const p = spotOf(s, id), off = near2(p.x, p.z, x, z);
      if (off < REACH[id] && (here < 0 || off < near2(spotOf(stops[here], id).x, spotOf(stops[here], id).z, x, z))) here = i;
    });
    if (id === 'walk') offer = errands.nearest(x, z, REACH.walk);
    else if (id === 'rover') offer = close ? survey.aimed(at) : null;
    else if (id === 'heli') offer = (gap < CEILING && !active.body.landed && stops[here]) || null;
    act.hidden = id === 'lander' || (id === 'walk' && !offer) || !!survey?.busy;
    act.classList.toggle('ready', !!offer);
    // Beside the thumbs there is no room for a hint, so the button gives it.
    const word = !offer && close && !(id === 'heli' && active.body.landed) ? { rover: '암석 쪽으로', heli: '더 낮게' }[id] : deeds[id];
    if (word && act.firstChild.textContent !== word) act.firstChild.textContent = word;
    // A stone within reach shows by itself.
    if (id === 'rover' && tour.over && seeking && card.hidden) return leadOn(x, z);
    if (!on || !g || (id === 'walk' && offer)) return seeker.hide();
    const lift = id === 'rover' ? at.r : id === 'walk' ? 0.35 : 1;
    seeker.point(spot.set(at.x, height(at.x, at.z) + lift, at.z), (id === 'rover' ? '분석할 암석 ' : id === 'walk' ? '표본 ' : named(g, id) + ' ') + metres(d));
    root.classList.toggle('low', parseFloat(q('.seeker').style.transform.split(',')[1]) > tall * 0.6);
    // The name of the place waits until whatever is being said has been read.
    if (tour.met.has(tour.aim) || d > (id === 'lander' ? NEARING : REACH.heli) || !q('.toast').hidden) return;
    tour.met.add(tour.aim);
    if (id !== 'rover') say(named(g, id) + ' · ' + (id === 'heli' ? g.shot : g).fact, 5);
  }
  /** With every rock done there are still hills to jump from. */
  function leadOn(x, z) {
    const hill = ride.hill(x, z);
    if (hill) seeker.point(spot.set(hill.x, height(hill.x, hill.z) + 1.4, hill.z), '점프 언덕 ' + metres(near2(hill.x, hill.z, x, z)));
  }
  const named = (stop, id) => (id === 'heli' ? stop.shot : stop).name;
  const mission = (id = active.id) => jobs[id] + ' ' + doneCount(tours[id]) + '/' + stops.length + (tops[id] === null ? '' : `<em>최고 ${briefly(id, tops[id])}</em>`);
  const flashGlint = (strong) => calm || glint.animate([{ opacity: strong }, { opacity: 0 }], { duration: 900, easing: 'ease-out' });
  /** Notes a result. A better one replaces it for as long as the tour lasts. */
  function achieve(i, points, note) {
    const tour = tours[active.id];
    if (tour.over) return;
    const first = tour.done[i] === null;
    if (first || points > tour.done[i]) tour.notes[i] = note;
    tour.done = tour.done.map((n, k) => (k === i ? Math.max(n ?? 0, points) : n));
    if (first) flashGlint(0.8);
    if (tour.done.every((n) => n !== null)) conclude(tour);
  }
  function conclude(tour) {
    const id = tour.unit, value = worth(tour), before = book.best(site, id), record = book.enter(site, id, value), said = closing(tour, value, before, record, extras.length);
    tour.over = true;
    tops[id] = book.best(site, id);
    if (id === 'rover') said[2] += '\n' + ride.summary();
    redo.textContent = id === 'rover' ? '새 암석 찾기' : '다시 하기';
    stay.textContent = walkNext(id) ? '내려서 걷기' : id === 'rover' ? '계속 달리기' : '계속 다니기';
    ['h3', 'strong', 'p'].forEach((tag, i) => (card.querySelector(tag).textContent = said[i]));
    card.querySelector('.album').replaceChildren(...(id === 'heli' ? album.filter(Boolean) : []));
    ending = CARD_WAIT;
    refresh();
  }
  /** Has the pilot landed where nobody has walked yet? */
  const walkNext = (id) => id === 'lander' && site === 'moon' && !tours.walk.begun;
  /** A word in the middle of the view, for a moment. */
  function cheer(text, strong) {
    pop.textContent = text;
    pop.classList.toggle('small', !strong);
    if (strong) flashGlint(0.7);
    pop.animate([{ opacity: 0, scale: calm ? 1 : 0.7 }, { opacity: 1, scale: 1, offset: 0.14 }, { opacity: 1, scale: 1, offset: 0.7 }, { opacity: 0, scale: 1 }], { duration: strong ? 1900 : 900 });
  }
  const pop = Object.assign(document.createElement('div'), { className: 'tally' });
  pop.setAttribute('aria-hidden', 'true');
  const glint = Object.assign(document.createElement('div'), { className: 'glint' });
  root.append(glint, pop);
  const object = (word) => word + ((word.match(/[가-힣](?=[^가-힣]*$)/)[0].charCodeAt() - 0xac00) % 28 ? '을' : '를');
  /** How to try again, in the words of the device at hand. */
  const retry = () => (coarse.matches ? object('「' + again.textContent + '」') + ' 눌러' : 'R을 눌러');
  let active = units.lander, manual = false, auto = null, noted = 0, airborne = 0;
  let ending = 0, shown = 0, album = []; // seconds until the card, and left for the small picture
  const survey = units.rover && createSurvey(scene, shape, units.rover, burst, (rock) => mineralOf(rock, stops));
  if (first === 'rover') survey.fit();

  function say(text, seconds = 3.2) {
    const el = q('.toast');
    el.textContent = text;
    el.hidden = false;
    noted = performance.now() + seconds * 1000;
  }
  const button = (parent, text, click) => {
    const el = document.createElement('button');
    el.textContent = text;
    el.onclick = () => {
      click(el);
      canvas.focus({ preventScroll: true });
    };
    q(parent).append(el);
    return el;
  };
  const tabs = spec.units.map((id, i) => {
    const el = button('.garage', labels[id], () => choose(id));
    controls.press('Digit' + (i + 1), () => choose(id));
    if (units[id].here === false) el.setAttribute('aria-busy', 'true');
    return el;
  });
  if (tabs.length < 2) q('.garage').hidden = true;
  const autoButton = button('.sortie-tools', '자동 착륙', () => {
    if (active.body.broken) return say('추락한 기체입니다. ' + retry() + ' 다시 시도하세요.');
    if (active.body.landed) return say('이미 땅에 있습니다. 먼저 떠오르세요.');
    auto = auto ? null : findSpot(active.body);
  });
  const assist = button('.sortie-tools', '수동 조종', (el) => {
    manual = !manual;
    el.setAttribute('aria-pressed', String(manual));
    say(manual ? '수동 조종: 추력과 기울기를 직접 다룹니다. 손을 떼면 떨어집니다.' : '보조 조종: 손을 떼면 그 자리에 떠 있습니다.');
  });
  assist.setAttribute('aria-pressed', 'false');
  const guideButton = button('.sortie-tools', '길 안내', (el) => {
    seeking = !seeking;
    el.setAttribute('aria-pressed', String(seeking));
  });
  guideButton.setAttribute('aria-pressed', 'true');
  const again = button('.sortie-tools', '처음부터', restart);
  act.onclick = () => (work(), canvas.focus({ preventScroll: true }));
  controls.press('KeyF', work);
  controls.press('KeyR', restart);
  if (item.view) button('.sortie-tools', '실제 사진', () => open([item.view]));

  function restart() {
    const id = active.id, over = tours[id].over;
    auto = null;
    survey?.stop();
    card.hidden = find.hidden = true;
    ending = 0;
    // A finished tour starts over from its beginning; a crash on the way keeps what was reached.
    if (over) {
      if (id === 'rover') newRocks();
      tours[id] = fresh(id);
      if (id === 'walk') errands.reset();
      if (id === 'heli') album = [];
    }
    if (id === 'lander') launch();
    else if (id === 'walk') enterWalk(over ? [starts.walk[0], 0, starts.walk[1]] : units.lander.body.at);
    else {
      const [x, z] = over ? starts[id] : [active.body.at[0], active.body.at[2]], rolls = id === 'rover';
      active.body = place(active.craft, rolls ? shape.track : height, x, z, over ? towards(id, x, z) : heading(active.body.q), rolls ? 0.3 : 0);
    }
    active.last = [];
    chase.reset();
    if (id === 'lander' || over) face();
    refresh();
    say(over ? (id === 'rover' ? '새 암석 ' + stops.length + '개가 기다립니다.' : '출발점에서 다시 시작합니다.') : { lander: '다시 하강합니다.', walk: '착륙선 옆으로 돌아왔습니다.' }[id] || '바로 세웠습니다.', 1.8);
  }
  redo.onclick = () => (restart(), canvas.focus({ preventScroll: true }));
  stay.onclick = () => ((card.hidden = true), walkNext(active.id) ? choose('walk') : active.id === 'rover' && ride.light(), canvas.focus({ preventScroll: true }));
  // Escape puts the card away before it leaves the trip. A browser may refuse to
  // hold off a second cancel, so the key is caught too.
  let away = -Infinity;
  const putAway = (e) => {
    // Some send the cancel of the same key press even so.
    if (e.type === 'cancel' && performance.now() - away < 250) return e.preventDefault();
    if (card.hidden || document.querySelector('.viewer[open], .instruments[open]')) return;
    e.preventDefault();
    card.hidden = true;
    away = performance.now();
  };
  root.closest('dialog')?.addEventListener('cancel', (e) => e.target === e.currentTarget && putAway(e), { signal });
  window.addEventListener('keydown', (e) => e.key === 'Escape' && !e.isComposing && putAway(e), { signal });
  /** Turns the view to the next stop, so that forward leads there. */
  function face() {
    const [x, z] = active.id === 'walk' ? [active.at.x, active.at.z] : [active.body.at[0], active.body.at[2]];
    state.yaw = active.id === 'rover' ? 0 : towards(active.id, x, z) + Math.PI;
  }
  function enterWalk(from) {
    // Step out on the side of the next stop, so nothing blocks the view. If the
    // old stage stands there, step out on whichever side is clear of it.
    const w = units.walk, way = towards('walk', from[0], from[2]), out = relics && near2(from[0], from[2], 0, 0) < 1 ? STAGE_ROOM + 1 : 6.5;
    const side = [0, 1.2, -1.2, 2.2, -2.2, Math.PI].map((a) => [from[0] + Math.sin(way + a) * out, from[2] + Math.cos(way + a) * out]).find(([x, z]) => !relics || near2(x, z, 0, 0) > STAGE_ROOM) || [from[0], from[2]];
    w.at.set(clamp(side[0], -land.limit, land.limit), 0, clamp(side[1], -land.limit, land.limit));
    w.at.y = height(w.at.x, w.at.z);
    w.v.set(0, 0, 0);
    w.down = true;
  }
  function choose(id) {
    // Only the last wish counts, also when it is to stay.
    for (const u of Object.values(units)) u.wanted = u.id === id && u.here === false;
    if (active.id === id) return;
    if (units[id].here === false) {
      tabs[spec.units.indexOf(id)].setAttribute('aria-busy', 'true');
      hangar.bring(units[id]);
      return say(object(labels[id]) + ' 불러오고 있습니다. 준비되면 바로 옮겨 탑니다.', 4);
    }
    const from = active.id === 'walk' ? active.at.toArray() : active.body.at;
    if (id === 'walk') {
      // Someone who steps out heads for whatever is nearest from there.
      tours.walk.aim = nextStop(stops, { ...tours.walk, aim: -1 }, from[0], from[2]);
      enterWalk(from);
    }
    active = units[id];
    if (active.knocked && active.body.tilt > FALLEN && !active.body.broken) active.body = place(active.craft, height, active.body.at[0], active.body.at[2], heading(active.body.q));
    active.knocked = 0;
    chase.leave(id === 'walk' ? active.at.toArray() : active.body.at);
    auto = null;
    survey?.stop();
    card.hidden = find.hidden = true;
    ending = 0;
    errands.drop();
    face();
    q('.toast').hidden = true;
    if (!tours[id].begun && seeking) say(welcome(id), 5);
    state.pitch = id === 'walk' ? -0.02 : 0.24;
    state.zoom = 1;
    refresh();
  }
  /** A craft that was still on its way can be used now. */
  function arrived(unit) {
    if (unit.id === 'rover') survey.fit();
    tabs[spec.units.indexOf(unit.id)].removeAttribute('aria-busy');
    if (unit.wanted) choose(unit.id);
  }
  function failed(unit) {
    tabs[spec.units.indexOf(unit.id)].removeAttribute('aria-busy');
    if (unit.wanted) say(object(labels[unit.id]) + ' 불러오지 못했습니다. 다시 누르면 한 번 더 받습니다.', 5);
    unit.wanted = false;
  }
  /** Whoever has a record already knows the rest. */
  const welcome = (id) => (tops[id] === null ? intro[id](stops.length) + (spec.rule ? '\n' + spec.rule : '') : intro[id](stops.length).split('.')[0] + '.\n최고 기록 ' + worded(id, tops[id]));
  function refresh() {
    tabs.forEach((el, i) => el.setAttribute('aria-pressed', String(spec.units[i] === active.id)));
    const flies = !!active.craft?.engine;
    autoButton.hidden = !flies;
    assist.hidden = active.id !== 'lander';
    q('.lift').dataset.mode = active.id;
    q('[data-hold=up]').textContent = { rover: '정지', walk: '점프' }[active.id] || '▲';
    q('[data-hold=down]').hidden = !flies;
    q('.walk-help').textContent = help[active.id] + (active.id === 'walk' ? '' : ' · 클릭하면 마우스로 시선 · 휠 거리');
    again.textContent = tours[active.id].over ? (active.id === 'rover' ? '새 암석 찾기' : '다시 하기') : active.id === 'lander' ? '다시 하강' : active.id === 'walk' ? '착륙선으로' : '바로 세우기';
    if (units.walk) root.classList.toggle('visor', active.id === 'walk');
  }

  /** The gentlest ground within reach of a falling lander. */
  const findSpot = ({ at, v }) => levelSpot(height, at[0] + v[0] * 2, at[2] + v[2] * 2, { avoid: relics && ((x, z) => Math.hypot(x, z) < 12) });

  function burst(at, amount, speed, spark) {
    for (let i = 0; i < amount; i++) {
      const a = Math.random() * 6.283, up = Math.random(), v = speed * (0.3 + Math.random());
      dust.throw(at[0], at[1], at[2], Math.cos(a) * v, up * speed * (spark ? 1.4 : 0.55), Math.sin(a) * v, spark
        ? { life: 0.5 + Math.random() * 1.4, size: 0.035 + Math.random() * 0.05, alpha: 1, spark: true }
        : { life: 1.5 + Math.random() * 2.5, size: 0.4 + Math.random() * 0.8, grow: 2.6, alpha: 0.42 });
    }
  }

  /** Splinters thrown up by a hard blow, on the way the craft was going. */
  function chips(at, speed, [vx, , vz]) {
    for (let i = 0; i < Math.min(26, speed * 5); i++) {
      const a = Math.random() * 6.283, v = speed * (0.2 + Math.random() * 0.5);
      dust.throw(at[0] + Math.cos(a) * 1.1, at[1], at[2] + Math.sin(a) * 1.1, vx * 0.45 + Math.cos(a) * v, 1 + Math.random() * speed * 0.6, vz * 0.45 + Math.sin(a) * v, { life: 0.8 + Math.random() * 1.2, size: 0.04 + Math.random() * 0.09, alpha: 1, chip: true });
    }
  }

  /** What the action key does depends on the craft. */
  function work() {
    if (active.id === 'rover') return fire();
    if (active.id === 'heli') return (snap = true);
    if (active.id === 'walk') return offer ? collect(offer) : say('가까이에 주울 표본이 없습니다.', 2);
  }
  /** Shows a result in the small frame for a few seconds. */
  function present(caption, seconds = 6) {
    find.querySelector('figcaption').textContent = caption;
    find.hidden = false;
    shown = seconds;
  }

  function collect(stone) {
    const tour = tours.walk, stop = stone.extra < 0 ? stone.index : -1;
    errands.take(stone);
    if (stop < 0 && !tour.over) tour.extras.add(stone.extra);
    say('표본 · ' + stone.kind.name + ' · ' + stone.kind.fact, 5);
    if (stop < 0) flashGlint(0.45);
    else achieve(stop, 1);
  }

  /** Takes the picture between two frames, with the camera under the helicopter. */
  function shoot() {
    snap = false;
    const b = active.body, gap = b.at[1] - height(b.at[0], b.at[2]), speed = Math.hypot(...b.v), stop = offer ? stops.indexOf(offer) : -1;
    const shot = offer?.shot, off = shot ? near2(b.at[0], b.at[2], shot.x, shot.z) : 0, score = photoScore(off, gap, speed, shot?.high), { points } = score;
    photograph(renderer, scene, errands.guides, b.at, heading(b.q), slate);
    const map = q('.locator img');
    if (shot?.across && map.naturalWidth) besideOrbit(slate, map, land.width, shot, heading(b.q));
    if (!calm) find.animate([{ filter: 'brightness(4)' }, { filter: 'none' }], { duration: 420, easing: 'ease-out' });
    if (stop < 0) return present('자유 사진 · 높이 ' + gap.toFixed(0) + ' m');
    present(shot.across ? '왼쪽은 방금 찍은 사진, 오른쪽은 궤도에서 본 같은 곳 · 대비를 높임' : points + '점 · ' + shot.name, shot.across ? 9 : 6);
    const old = tours.heli.done[stop];
    if (old === null || points > old) {
      const copy = document.createElement('canvas');
      [copy.width, copy.height] = [slate.width, slate.height];
      copy.getContext('2d').drawImage(slate, 0, 0);
      copy.title = points + '점';
      album[stop] = copy;
    }
    say('구도 ' + score.frame + '/50 · 높이 ' + score.level + '/25 · 멈춤 ' + score.steady + '/25', 6);
    achieve(stop, points, score);
  }

  function fire() {
    if (survey.busy) return;
    const r = survey.start(offer);
    if (!r) return say('앞쪽 ' + BEAM + ' m 안에 겨눌 만한 암석이 없습니다.');
    present('분석하는 중', 3);
  }
  function analyse(dt) {
    const news = survey.update(dt, slate);
    if (!news) return;
    if (news.lost) {
      find.hidden = true;
      return say('암석에서 너무 멀어졌습니다. 다시 겨눠 보세요.');
    }
    const { rock, kind, d } = news, tour = tours.rover, i = stops.findIndex((g, k) => sameRock(g.rock, rock) && tour.done[k] === null), count = doneCount(tour);
    present(kind.name + ' · 파장은 실제, 세기와 암석 자리는 연출', 8);
    // A kind already met tells about the laser instead.
    const known = tour.kinds.has(kind), fact = known ? laserFacts[Math.floor(rock.kind * 97) % laserFacts.length] : kind.fact;
    tour.kinds.add(kind);
    say((i < 0 ? d.toFixed(1) + ' m 앞' : '분석 ' + (count + 1) + '/' + stops.length) + ' · ' + kind.name + ' · ' + kind.sign + '\n' + fact, 8);
    if (i >= 0) achieve(i, 1);
  }

  /** What this place alone rewards: a cool cabin on Venus, a full tank on Mercury. */
  function favour(u) {
    if (spec.lasts) return bonus(warmth / spec.lasts);
    return spec.thrift ? bonus((u.tank - u.body.fuel) * THIRST) : 0;
  }

  /** Scores a landing on or near a pad. Returns the words for it, or null. */
  function rate(u, speed) {
    const { at } = u.body, tour = tours.lander;
    let best = null;
    stops.forEach((g, i) => {
      const off = near2(g.pad.x, g.pad.z, at[0], at[2]);
      if (!best || off < best.off) best = { g, i, off };
    });
    if (!best || !seeking || tour.over || best.off > REACH.lander * 3) return null;
    const { g, i, off } = best;
    if (off > REACH.lander) return '표적에서 ' + Math.round(off) + ' m · ' + REACH.lander + ' m 안에 내리면 점수를 얻습니다';
    const plain = landingScore(off, speed, u.craft.soft * 1.8, u.aided), extra = u.aided ? 0 : favour(u), old = tour.done[i];
    const score = { ...plain, points: Math.min(100, plain.points + extra) };
    achieve(i, score.points, score);
    return score.points + '점 · 정확도 ' + score.near + '/60 · 부드러움 ' + score.soft + '/40' + (extra ? (spec.lasts ? ' · 서늘함 +' : ' · 연료 절약 +') + extra : '') + '\n표적에서 ' + off.toFixed(1) + ' m · ' + speed.toFixed(1) + ' m/s'
      + (u.aided ? ' · 자동 착륙은 절반' : old === null ? '' : score.points > old ? ' · 전보다 ' + (score.points - old) + '점 올랐습니다' : ' · 이 표적 최고 ' + old + '점');
  }

  function touchdown(u) {
    const b = u.body, speed = b.hit;
    if (speed > 0.8) burst([b.at[0], height(b.at[0], b.at[2]) + 0.1, b.at[2]], Math.min(60, 8 + speed * 9) * (u.id === 'heli' ? 0.3 : 1), 1 + speed * 0.7);
    const how = verdict(u.craft, speed);
    if (u === active) chase.jolt(Math.min(1, speed * 0.09)), speed > HARD && blips.thud(Math.min(1, speed / 9));
    if (u.id === 'rover') return void (speed > HARD && chips([b.at[0], height(b.at[0], b.at[2]) + 0.1, b.at[2]], speed, b.v));
    if (how === 'crash' && !b.broken) {
      b.broken = true;
      b.smoke = 14;
      if (u.id === 'lander') b.lost = u.type === 'eagle' ? [2, 3] : [1];
      u.model.wreck(b);
      if (u === active) auto = null;
      burst(b.at, 130, 7, true);
      burst(b.at, 80, 5, false);
      b.w = [Math.random() * 5 - 2.5, Math.random() * 2, Math.random() * 5 - 2.5];
      if (u === active) say('추락했습니다 · 충돌 속도 ' + speed.toFixed(1) + ' m/s · ' + retry() + ' 다시 시도하세요.', 7);
    }
    if (!u.judged || speed > u.judged) u.judged = speed;
  }
  function settled(u) {
    const speed = u.judged, how = verdict(u.craft, speed), text = { perfect: '완벽한 착륙', soft: '안전한 착륙', hard: '거친 착륙' }[how];
    if (!text || u !== active || u.body.broken) return;
    const d = Math.hypot(u.body.at[0], u.body.at[2]);
    // The dust thrown up by the last second settles in a ring.
    if (speed > 0.5) burst([u.body.at[0], u.body.at[1] - u.craft.stand + 0.1, u.body.at[2]], u.id === 'heli' ? 5 : 26, 1.6);
    const rated = u.id === 'lander' && rate(u, speed);
    say(rated || text + ' · ' + speed.toFixed(1) + ' m/s' + (spec.goal && u.id === 'lander' ? ' · ' + spec.goal + '에서 ' + (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km') : ''), rated ? 6 : 5);
    if (walkNext(u.id)) invite = 6.5;
  }

  function fly(u, input, dt) {
    const b = u.body, before = b.landed, contact = b.contacts;
    step(u.craft, b, input, planet, u.id === 'rover' ? shape.track : height, dt);
    if (b.hit > 0.5 && (!contact || b.hit > 2)) touchdown(u);
    // One landing counts once, however long the feet take to settle.
    if (b.gap > 1.5 && u.id !== 'rover') u.flown = true;
    if (b.landed && !before && u.flown) settled(u), (u.judged = 0), (u.flown = u.aided = false);
    if (!b.contacts) u.judged = 0;
    if (b.landed) u.tank = b.fuel;
    if (b.landed && !b.broken) b.fuel = Math.min(1, b.fuel + dt * 0.06);
    for (const k of [0, 2])
      if (Math.abs(b.at[k]) > land.limit) {
        b.at[k] = clamp(b.at[k], -land.limit, land.limit);
        b.v[k] *= u.id === 'rover' ? 0 : -0.3;
        if (u === active) turnBack(b.at[0], b.at[2], u.id === 'rover' ? heading(b.q) : state.yaw + Math.PI, u.id === 'rover' && b, dt);
      }
    if (relics && b.gap < 16) skirt(b, STAGE_ROOM, dt);
    if (b.smoke > 0) {
      b.smoke -= dt;
      if (Math.random() < dt * 14) dust.throw(b.at[0] + Math.random() - 0.5, b.at[1] + 0.3, b.at[2] + Math.random() - 0.5, Math.random() * 0.6, planet.drag ? 0.9 : 0.4 + Math.random(), Math.random() * 0.6 - 0.3,
        planet.drag ? { life: 3 + Math.random() * 2, size: 0.5, grow: 2.4, alpha: 0.3, smoke: true } : { life: 1.6, size: 0.2, alpha: 0.2 });
    }
    u.model.tumble(dt, planet, shape.bare);
    if (b.at[1] > 900) b.v[1] = Math.min(0, b.v[1]);
    scour(dust, height, planet, b, u.craft, u.id === 'heli', dt);
  }

  /** At the edge: says which way leads back, and helps the nose of a rover round. */
  function turnBack(x, z, facing, rover, dt) {
    const way = Math.atan2(-x, -z) - facing, off = Math.atan2(Math.sin(way), Math.cos(way));
    say('실측 지형이 끝나는 곳입니다 · ' + (Math.abs(off) > 2.4 ? '뒤로 돌아가세요' : Math.abs(off) < 0.5 ? '앞쪽으로 가세요' : (off > 0 ? '왼쪽' : '오른쪽') + '으로 도세요'), 1.6);
    if (rover?.contacts && Math.abs(off) > 0.5) rover.w[1] += (Math.sign(off) * 1.1 - rover.w[1]) * Math.min(1, dt * 6);
  }

  /** No two craft share a place. Whatever stands firmly on its legs is not moved. */
  function meet() {
    const list = kinds.map((id) => units[id]);
    list.forEach((a, i) => list.slice(i + 1).forEach((o) => {
      const firm = (u) => (u.type === 'eagle' || u.type === 'viking') && u.body.contacts;
      const hard = collide(a.body, o.body, bulk[a.type] + bulk[o.type], [a, o].map((u) => (firm(u) ? Infinity : weigh[u.type])));
      if (hard < 0.8) return;
      for (const u of [a, o]) if (u.type === 'heli' && u !== active) u.knocked = KNOCKED;
      if (a !== active && o !== active) return;
      const spot = [(a.body.at[0] + o.body.at[0]) / 2, Math.min(a.body.at[1], o.body.at[1]) + 0.2, (a.body.at[2] + o.body.at[2]) / 2];
      burst(spot, Math.min(24, hard * 4), hard * 0.4, true);
      burst(spot, 8, 1.2);
      chase.jolt(Math.min(1, hard * 0.12));
      blips.thud(Math.min(1, hard / 10), true);
    }));
  }
  /** Is there higher ground just ahead on the present course? */
  function blocked({ at, v, landed }, stand) {
    if (landed || Math.hypot(v[0], v[2]) < 5) return false;
    return [0.7, 1.4, 2.2].some((t) => height(at[0] + v[0] * t, at[2] + v[2] * t) > at[1] + v[1] * t - stand * 0.8);
  }

  function drive(u, input, dt) {
    const b = u.body;
    fly(u, input, dt);
    const speed = Math.hypot(b.v[0], b.v[2]);
    const ended = b.contacts ? airborne : 0;
    if (!b.contacts) airborne += dt;
    else {
      if (airborne > 0.5) burst([b.at[0], height(b.at[0], b.at[2]) + 0.1, b.at[2]], Math.min(38, 14 + airborne * 14), 1.8);
      airborne = 0;
    }
    if (u === active) ride.update(b, dt, ended, seeking);
    u.craft.points.forEach((p, i) => {
      if (!p.wheel) return;
      const at = turn(b.q, [p.at[0], p.at[1], p.at[2]]), spot = [b.at[0] + at[0], b.at[2] + at[2]], last = u.last[i];
      if (!b.touch[i]) return (u.last[i] = null);
      if (!last) return (u.last[i] = [...spot, 0]);
      const d = Math.hypot(spot[0] - last[0], spot[1] - last[1]);
      if (d < 0.22) return;
      if (d < 2) tracks.press(last, spot, 0.2, shape.bare, last[2]);
      u.last[i] = [...spot, (last[2] + d) % 1000];
      if (speed > 1.5 && Math.random() < 0.75) {
        const y = height(...spot);
        dust.throw(spot[0], y + 0.08, spot[1], -b.v[0] * 0.12 + Math.random() - 0.5, 0.25 + Math.random() * speed * 0.13, -b.v[2] * 0.12 + Math.random() - 0.5, { life: 1.4 + Math.random() * 1.6, size: 0.22 + speed * 0.02, grow: 1.7, alpha: 0.06 + speed * 0.022 });
      }
    });
  }

  /** What stands in a walker's way: `[x, z, metres]`. */
  const obstacles = (y) => [...kinds.map((id) => units[id]).filter((u) => y > u.body.at[1] - 3 && u.body.gap < 2).map((u) => [u.body.at[0], u.body.at[2], bulk[u.type]]), ...(relics ? [[0, 0, bulk.stage]] : [])];
  const stroll = createStroll({ shape, planet, limit: land.limit, state, tracks, dust, burst, obstacles, turnBack });
  let gaugesNow = '';
  function gauges(list) {
    const key = list.map((g) => g[0]).join();
    if (key !== gaugesNow) {
      gaugesNow = key;
      q('.gauges').innerHTML = list.map((g) => `<div><dt>${g[0]}</dt><dd></dd>${g[2] === undefined ? '' : '<b><i></i></b>'}</div>`).join('');
    }
    [...q('.gauges').children].forEach((el, i) => {
      const [, text, level, alarm, fresh] = list[i];
      const dd = el.querySelector('dd');
      if (dd.textContent !== text) dd.textContent = text;
      el.classList.toggle('alarm', !!alarm);
      el.classList.toggle('fresh', !!fresh);
      if (level !== undefined) el.querySelector('b i').style.width = clamp(level, 0, 1) * 100 + '%';
    });
  }

  const advice = (gap) => (here < 0 ? '' : advise(active.id, stops[here], tours[active.id].done[here], gap, coarse.matches ? '▼' : 'C'));
  let invite = 0; // seconds until a pilot who has landed is asked out
  let snap = false, clock = 0, previous = performance.now(), wide = 0, tall = 0;
  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    if (w === wide && h === tall) return;
    wide = w;
    tall = h;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(2600000 / (w * h))));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
  }

  const updateSound = instruments(host, signal, state, item, () => 0, (callback) => {
    renderer.render(scene, camera);
    canvas.toBlob(callback);
  });
  document.addEventListener('visibilitychange', () => updateSound(document.hidden), { signal });
  await land.warm(); // every craft is in place: finish the shaders before the first picture
  refresh();
  face();
  say(welcome(active.id), 5);

  const idle = { x: 0, z: 0, up: 0, turn: 0 };
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - previous) / 1000);
    previous = now;
    const paused = document.hidden || !!document.querySelector('.viewer[open]') || renderer.getContext().isContextLost();
    updateSound(paused);
    if (paused) return;
    clock += dt;
    resize();
    const raw = controls.read();
    const tour = tours[active.id];
    tour.begun ||= !!(raw.x || raw.y || raw.up || auto);
    if (tour.begun && !tour.over) tour.spent += dt;
    const tally = (text) => (seeking && !tour.over ? [[mission(), text]] : []);
    for (const u of Object.values(units)) {
      if (u.id === 'walk') {
        if (u === active) stroll(u, raw, dt);
        continue;
      }
      const b = u.body, mine = u === active;
      if (u.id === 'rover') {
        drive(u, mine ? { drive: raw.rawY, steer: -raw.rawX, brake: raw.up > 0, fast: raw.fast } : { brake: true }, dt);
        u.model.show(b, dt);
        continue;
      }
      let input = idle;
      // Knocked over by a rover, it lies still until someone wants it.
      const down = !mine && u.knocked > 0;
      if (down) input = { ...idle, up: -1 };
      if (down && b.tilt < FALLEN) u.knocked -= dt;
      if (mine) {
        const f = [-Math.sin(state.yaw), -Math.cos(state.yaw)];
        input = { x: f[0] * raw.y - f[1] * raw.x, z: f[1] * raw.y + f[0] * raw.x, up: raw.up, turn: raw.turn, fast: raw.fast, manual: manual && u.id === 'lander' };
        if (raw.x || raw.y || raw.up) auto = null;
      }
      // Left alone, or on request, a flyer settles by itself.
      if (!down && ((mine && auto) || (!mine && !b.landed))) {
        input = guide(u.craft, b, mine ? auto : { x: b.at[0], z: b.at[2] }, planet, height);
        if (mine && b.landed) auto = null;
      }
      if (b.gap > AIDED) u.aided = false;
      else if ((mine && auto) || (!mine && !b.landed)) u.aided = true;
      if (u.id === 'heli' && Math.hypot(b.v[0], b.v[2]) > 2 && !b.landed) {
        const want = Math.atan2(b.v[0], b.v[2]) - heading(b.q);
        input = { ...input, turn: clamp(Math.atan2(Math.sin(want), Math.cos(want)) * 1.4, -1, 1) };
      }
      fly(u, input, dt);
      u.model.show(b, dt);
    }
    meet();
    autoButton.setAttribute('aria-pressed', String(!!auto));

    let text = '';
    if (active.id === 'walk') {
      const w = active;
      gauges([['속도', Math.hypot(w.v.x, w.v.z).toFixed(1) + ' m/s'], ['발밑 높이', Math.max(0, w.at.y - height(w.at.x, w.at.z)).toFixed(1) + ' m'], ...tally('모두 ' + (doneCount(tour) + tour.extras.size) + '개')]);
      text = '중력은 지구의 ' + Math.round((planet.gravity / 9.81) * 100) + '%입니다.';
      state.thrust = 0;
    } else {
      const b = active.body, gap = Math.max(0, b.at[1] - height(b.at[0], b.at[2]) - active.craft.stand), flat = Math.hypot(b.v[0], b.v[2]);
      if (active.id === 'rover') {
        gauges([...ride.rows(flat * 3.6, airborne), ...tally(clocked(tour.spent))]);
        text = b.tilt > 1.3 && flat < 1 ? '뒤집혔습니다. ' + retry() + ' 바로 세우세요.' : '실제보다 수백 배 빠릅니다.';
        state.thrust = Math.min(0.5, flat * 0.04);
      } else {
        const fall = -b.v[1];
        const list = [['고도', gap < 10 ? gap.toFixed(1) + ' m' : Math.round(gap) + ' m'], [fall >= 0 ? '하강 속도' : '상승 속도', Math.abs(fall).toFixed(1) + ' m/s', undefined, gap < 60 && fall > (auto ? 12 : flare(active.craft, planet, gap) + 1.5)], ['수평 속도', flat.toFixed(1) + ' m/s', undefined, gap < 12 && flat > 3]];
        if (active.craft.engine.burn) list.push(['연료', Math.round(b.fuel * 100) + '%', b.fuel, b.fuel < 0.2]);
        if (spec.lasts) list.push(['내부 온도', Math.round(20 + 100 * Math.min(1, warmth / spec.lasts)) + ' °C', warmth / spec.lasts, warmth / spec.lasts > 0.7]);
        gauges([...list, ...tally(doneCount(tour) ? '평균 ' + Math.round(average(tour)) + '점' : '0점')]);
        if (!auto && !b.broken && q('.toast').hidden && blocked(b, active.craft.stand)) say('앞의 땅이 더 높습니다. 올라가세요.', 1);
        text = b.broken ? '신호가 끊겼습니다.' : b.asleep && !b.landed ? '넘어졌습니다. ' + retry() + ' 다시 시도하세요.' : b.cut && !b.landed ? '엔진을 끄고 내려앉습니다.' : auto ? '평평한 곳을 찾아 내려갑니다.' : !manual && !b.landed && b.fuel > 0 && advice(gap) ? advice(gap) : b.landed ? (active.id === 'lander' && here >= 0 && tour.done[here] !== null && tour.done[here] < 95 ? advice(gap) : active.craft.engine.burn && b.fuel < 0.98 ? '연료를 다시 채우고 있습니다.' : '착륙 완료 · 다시 이륙할 수 있습니다.') : b.fuel <= 0 ? '연료가 떨어졌습니다.' : manual && active.id === 'lander' ? '수동 조종 중' : '손을 떼면 그 자리에 떠 있습니다.';
        state.thrust = b.broken ? 0 : active.id === 'heli' ? (b.spin || 0) * 0.35 : b.thrust;
      }
    }
    if (spec.lasts && !units.lander.body.broken) {
      warmth += dt;
      // With the errands done or put aside, the heat only warns.
      if (tour.over || !seeking) {
        if (warmth > spec.lasts * SPARED) {
          warmth = spec.lasts * SPARED;
          if (!warned && card.hidden) {
            warned = true;
            say('장비가 한계 가까이 달아올랐습니다. 더 뜨거워지지는 않습니다 · 연출\n베네라 13호는 이런 열 속에서 127분을 버텼습니다', 8);
          }
        }
      } else if (warmth > spec.lasts) {
        units.lander.body.broken = true;
        auto = null;
        say('464 °C의 열이 장비 안까지 스며들었습니다 · ' + retry() + ' 다시 시도하세요.', 8);
      }
    }
    if (q('p').textContent !== text) q('p').textContent = text;
    if (noted && now > noted) {
      q('.toast').hidden = true;
      noted = 0;
    }
    if (invite > 0 && (invite -= dt) <= 0 && active.id === 'lander' && active.body.landed && card.hidden) say('이제 내려서 걸어 보세요. 아래 「걷기」' + (coarse.matches ? '를 누르세요.' : '나 숫자 2를 누르세요.'), 6);
    if (shown > 0 && (shown -= dt) <= 0) find.hidden = true;
    if (ending > 0 && (ending -= dt) <= 0) (card.hidden = false), (q('.toast').hidden = find.hidden = true), controls.release();
    chase.aim(active, dt, clock, !!offer);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    errands.carry(camera, dt);
    if (survey) analyse(dt);
    lead(...(active.id === 'walk' ? [active.at.x, active.at.z, active.at.y] : [active.body.at[0], active.body.at[2], active.body.at[1]]));
    land.follow(focus, camera, clock);
    const near = active.craft ? Math.max(0, active.body.gap) : 9, girth = active.craft ? active.craft.stand + 0.9 : 1;
    land.shade(focus.x, focus.z, girth * (1 + near * 0.12), active.craft ? (planet.drag > 1 ? 0.62 : 0.34) / (1 + near * 0.3) : 0);
    dust.update(dt, shape.bare, (tall * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
    for (const u of Object.values(units)) {
      const [x, z, yaw] = u.id === 'walk' ? [u.at.x, u.at.z, -state.yaw] : [u.body.at[0], u.body.at[2], u === active && u.id !== 'rover' ? -state.yaw : Math.PI - heading(u.body.q)];
      u.dot.className = u === active ? 'here' : '';
      u.dot.hidden = u.id === 'walk' && u !== active;
      u.dot.style.transform = `translate(${(x / land.width) * 100}cqw,${(z / land.width) * 100}cqw) rotate(${yaw}rad)`;
    }
    if (snap) shoot();
    renderer.render(scene, camera);
  }
  if (units[item.unit]) choose(item.unit);
  resize();
  canvas.focus({ preventScroll: true });
  frame = requestAnimationFrame(tick);
  hangar.rest();
}
