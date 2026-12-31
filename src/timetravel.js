// Time travel: a planetarium you fly over, with a lever for time and real
// eclipses to stop at.
import * as T from 'three';
import { clamp, smooth, typing } from './voyage.js';
import { STARS_URL } from './config.js';
import { orbitTrail } from './orbits.js';
import { caption, createHeavens, createSun, direction, world } from './lightride.js';
import { dateForm } from './birth-date.js';
import { lunarSky, solarSky } from './eclipse.js';
import { createGaze, shadowLean } from './gaze.js';
import { DAY, KST, RANGE, dateLink, dayStart, eclipses, homecoming, localEclipse, lunarView, moonAngle, noon, position, seoul, shadowPoint, sightings, solarPace, solarView } from './clock.js';

const planets = [
  ['mercury', '수성', 0.12, 0xc4b4a3], ['venus', '금성', 0.19, 0xf5c281], ['earth', '지구', 0.2, 0x71b3ff],
  ['mars', '화성', 0.15, 0xff8463], ['jupiter', '목성', 0.52, 0xe2a77a], ['saturn', '토성', 0.36, 0xf7da92],
  ['uranus', '천왕성', 0.29, 0x89e9ef], ['neptune', '해왕성', 0.28, 0x739aff],
];
const NAME = 0.1; // half the width of a three-letter name, in widths of its picture
// Distances are squeezed by a logarithm so that every orbit stays readable.
const reach = (au) => 0.9 + (9.1 * Math.log1p(au * 2.2)) / Math.log1p(30.3 * 2.2);
const two = (n) => String(n).padStart(2, '0');
function korean(ms) {
  const d = new Date(ms + KST);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), time: [d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()].map(two).join(':') };
}
const plain = (ms) => ((k) => k.y + '년 ' + k.m + '월 ' + k.d + '일')(korean(ms));
const place = ({ lat, lon }) =>
  (lat < 0 ? '남위 ' : '북위 ') + Math.abs(lat).toFixed(1) + '° · ' + (lon < 0 ? '서경 ' : '동경 ') + Math.abs(lon).toFixed(1) + '°';

// A penumbral eclipse leaves the moon grey, so its button must not promise red.
const paleMoon = 'background:radial-gradient(circle at 24% 30%,#8d8f94 30%,#d9dade 78%);box-shadow:0 0 12px #d9dade40';

/** Lever position (-1..1) to days a second. The middle is a stop. */
export function pace(v) {
  const a = Math.abs(v);
  return a < 0.07 ? 0 : Math.sign(v) * 10 ** ((a - 0.07) * 3 - 0.02);
}
function paceName(rate) {
  if (!rate) return '멈춤';
  const a = Math.abs(rate),
    amount = a < 45 ? Math.max(1, Math.round(a)) + '일' : a < 330 ? Math.round(a / 30.4) + '달' : (a / 365.25).toFixed(1) + '년';
  return '1초에 ' + amount + (rate < 0 ? '씩 과거로' : '씩 미래로');
}

export async function build({ scene, camera, light, state, info, tool, seek, root, signal, renderer, canvas, start }) {
  const response = await fetch(STARS_URL, { signal });
  const catalogue = await response.json();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  light.intensity = 0;
  scene.children.find((o) => o.isHemisphereLight).intensity = 0.16;
  scene.add(new T.PointLight(0xfff1dc, 3.4, 0, 0));
  const unit = { value: 1 },
    heavens = createHeavens(renderer, catalogue, unit),
    sun = createSun();
  heavens.face(direction(18.2, -28));
  sun.group.scale.setScalar(0.42);
  sun.tint.setRGB(1, 0.74, 0.4);
  scene.add(heavens.group, sun.group);
  const bodies = planets.map(([id, label, size, color]) => {
    const toSun = new T.Vector3(1, 0, 0),
      globe = world(id, toSun),
      trail = orbitTrail(T, color),
      mark = caption(label);
    globe.group.scale.setScalar(size);
    trail.material.opacity = 0.75;
    mark.center.set(0.5, 1);
    scene.add(globe.group, trail, mark);
    return { id, size, toSun, globe, trail, mark, name: id[0].toUpperCase() + id.slice(1), at: new T.Vector3() };
  });
  const earth = bodies[2],
    moonSun = new T.Vector3(1, 0, 0),
    moon = world('moon', moonSun);
  moon.group.scale.setScalar(0.055);
  scene.add(moon.group);
  const day = solarSky(),
    night = lunarSky();
  scene.add(day.quad, night.quad);

  let ms = Date.now(),
    lever = 0,
    jump = null,
    event = null, // the eclipse being watched
    fade = 0,
    near = false,
    distance = 30,
    zoom = 1,
    clock = 0,
    next = [],
    checked = 0;
  const view = new T.Vector3(0, 0.53, 0.85),
    target = new T.Vector3(),
    sunAt = new T.Vector3(),
    v = new T.Vector3();

  const voyage = root.querySelector('.voyage'),
    deck = root.querySelector('.deck');
  voyage.classList.add('chrono');
  const panel = document.createElement('div');
  panel.className = 'time-panel';
  panel.innerHTML = `<div class="sights" aria-label="찾아갈 천문 현상"></div>
    <button class="big-date" title="날짜 입력"><b></b><i>.</i><b></b><i>.</i><b></b></button>
    <div class="lever"><input type="range" min="-1" max="1" step=".01" value="0" aria-label="시간의 빠르기">
    <div><span>과거</span><b role="status"></b><span>미래</span></div></div>`;
  // One line above the controls, for a link that could not be followed or a hint.
  const notice = document.createElement('p');
  notice.className = 'toast time-note';
  notice.setAttribute('role', 'status');
  notice.style.cssText = 'position:relative;inset:auto;transform:none;margin:0 auto 12px';
  notice.hidden = true;
  let noticeLeft = 0,
    hinted = false;
  function say(text, seconds) {
    notice.textContent = text;
    notice.hidden = !text;
    noticeLeft = seconds;
  }
  deck.prepend(notice, panel);
  const gaze = createGaze(canvas, state, signal, () => !!event);
  const digits = [...panel.querySelectorAll('.big-date b')],
    bigDate = panel.querySelector('.big-date'),
    sights = panel.querySelector('.sights'),
    throttle = panel.querySelector('.lever input'),
    rateText = panel.querySelector('.lever b');
  function setLever(value) {
    const stopping = lever && !value && !jump;
    lever = value;
    throttle.value = value;
    rateText.textContent = paceName(pace(value));
    throttle.setAttribute('aria-valuetext', rateText.textContent);
    if (stopping) findSights();
  }
  throttle.oninput = () => {
    if (jump) return setLever(0);
    setLever(Math.abs(+throttle.value) < 0.07 ? 0 : +throttle.value);
  };

  // Left and right push the lever, Space lets it spring back.
  window.addEventListener('keydown', (e) => {
    if (event || jump || !picker.form.hidden || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || document.querySelector('.viewer[open]')) return;
    if (e.code === 'Space' && /BUTTON|SUMMARY/.test(e.target.tagName)) return;
    const push = { ArrowRight: 0.08, ArrowLeft: -0.08, Space: 0 }[e.code];
    if (push === undefined) return;
    e.preventDefault();
    const to = push && clamp(lever + push, -1, 1);
    setLever(Math.abs(to) < 0.07 ? 0 : to);
  }, { signal });

  function findSights() {
    checked = performance.now();
    next = sightings(ms);
    sights.replaceChildren(
      ...next.map((e) => {
        const b = document.createElement('button');
        b.className = 'sight' + (e.star ? ' star' : '') + (e.lunar ? ' lunar' : '');
        b.innerHTML = '<i aria-hidden="true"></i><span><strong></strong><small></small></span>';
        if (e.kind === 'penumbral') b.querySelector('i').style.cssText = paleMoon;
        const k = korean(e.peak);
        b.querySelector('strong').textContent = e.label + (e.note ? ' · ' + e.note : '');
        b.querySelector('small').textContent = k.y + '. ' + k.m + '. ' + k.d;
        b.onclick = () => visit(e);
        return b;
      }),
    );
  }

  function travel(to, then) {
    const gap = Math.abs(to - ms) / DAY;
    jump = { from: ms, to: clamp(to, ...RANGE), t: 0, length: still ? 0.01 : clamp(1.6 + Math.log10(1 + gap) * 0.75, 1.6, 5), then };
    setLever(0);
  }

  // ---- Eclipses -------------------------------------------------------
  function sites(e) {
    if (e.lunar) return [];
    const home = Math.abs(e.peak - homecoming.peak) < DAY ? [homecoming.place] : [];
    const best = e.lat === undefined ? shadowPoint(e.peak) : { lat: e.lat, lon: e.lon };
    const list = [...home, seoul, { ...best, name: '가장 깊은 곳', far: true }]
      .map((spot) => ({ ...spot, seen: localEclipse(e.peak, spot) }))
      .filter((spot) => spot.seen);
    // Begin wherever the sun is covered the most, but prefer home on a tie.
    return list;
  }
  let spots = [],
    spot;
  function visit(e) {
    if (jump) return;
    near = true;
    zoom = 0.2;
    travel(e.peak, () => watch(e));
  }
  function watch(e) {
    // Seoul may know this eclipse only by its local peak; look up the rest.
    const world = e.lunar || e.lat !== undefined ? e : eclipses(e.peak - DAY).find((x) => !x.lunar);
    event = { ...e, deepest: world.peak, lat: world.lat, lon: world.lon };
    spots = sites({ ...event, peak: world.peak });
    spot = event.star || e.note?.startsWith('서울') ? spots[0] : spots.find((s) => s.far) || spots[0];
    if (!e.lunar && !spot) {
      leave();
      return say('이 일식을 볼 수 있는 곳을 찾지 못했습니다.', 6);
    }
    gaze.home();
    seek(still ? 0.5 : 0);
    state.playing = !still;
    if (!hinted) say('드래그하면 하늘을 둘러보고, 휠이나 두 손가락으로 ' + (e.lunar ? '달' : '태양') + '을 당겨 봅니다.', 6);
    hinted = true;
    refresh();
  }
  function leave() {
    if (event) ms = Math.max(event.peak, event.deepest);
    event = null;
    gaze.home();
    say('', 0);
    seek(0);
    zoom = 1;
    near = false;
    findSights();
    refresh();
  }
  const back = tool('궤도로 돌아가기', leave),
    peak = tool('가장 깊은 순간', () => {
      state.yaw = state.pitch = 0;
      seek(0.5);
    }),
    move = tool('', () => {
      spot = spots[(spots.indexOf(spot) + 1) % spots.length];
      refresh();
    });
  const today = tool('지금으로', () => !jump && travel(Date.now(), findSights)),
    inner = tool('안쪽 행성 가까이', () => {
      near = !near;
      zoom = 1;
      refresh();
    });
  function refresh() {
    const on = !!event;
    voyage.classList.toggle('watching', on);
    back.hidden = peak.hidden = !on;
    today.hidden = inner.hidden = panel.hidden = on;
    move.hidden = !on || spots.length < 2;
    if (!move.hidden) {
      const other = spots[(spots.indexOf(spot) + 1) % spots.length];
      move.textContent = (other.far ? '가장 깊게 가려지는 곳' : other.name) + '에서 보기';
    }
    inner.textContent = near ? '태양계 전체' : '안쪽 행성 가까이';
  }

  const picker = dateForm({
    ask: '언제로 갈까요?', action: '이 날로 이동', hints: ['2035', '09', '02'], years: [1900, 2100],
    note: '1900년부터 2100년까지 갈 수 있습니다.',
    wrong: '1900년부터 2100년 사이의 날짜를 입력해 주세요.',
    tail: '입니다.',
    check(value) {
      const at = noon(value);
      return at >= RANGE[0] && at <= RANGE[1] ? at : null;
    },
    submit(at) {
      close();
      travel(at, findSights);
    },
  });
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'quiet';
  cancel.textContent = '취소';
  const close = () => {
    picker.form.hidden = true;
    voyage.classList.remove('asking');
    canvas.focus({ preventScroll: true });
  };
  cancel.onclick = close;
  picker.form.querySelector('button').after(cancel);
  picker.form.hidden = true;
  voyage.append(picker.form);
  bigDate.onclick = () => {
    if (jump) return;
    setLever(0);
    voyage.classList.add('asking');
    picker.form.hidden = false;
    picker.focus();
  };

  if (start) {
    const link = dateLink(String(start), ms);
    ms = link.ms;
    say(link.notice, 9);
  }
  seek(0);
  setLever(start || still ? 0 : 0.34);
  findSights();
  refresh();

  // Slow down around the deepest moment, where seconds matter.
  const local = (p) => {
    const u = p * 2 - 1;
    if (!event.lunar) return spot.seen.peak + solarPace(u, spot.seen.total, u < 0 ? spot.seen.before : spot.seen.after);
    return event.peak + Math.sign(u) * Math.abs(u) ** 1.25 * (event.half ?? 150) * 60000;
  };
  function tellSolar(at, view, p) {
    const { covered } = view,
      gap = Math.hypot(view.x, view.y),
      name = spot.far ? place(spot) : spot.name;
    const total = covered >= 0.99999,
      ring = view.ratio < 1 && gap < 1 - view.ratio;
    const title = total ? '개기일식' : ring ? '금환일식' : covered > (p < 0.5 ? 0.999 : 0.997) && view.ratio >= 1 ? '다이아몬드 반지' : covered < 0.001 ? (p < 0.5 ? '달이 다가옵니다' : '태양이 돌아왔습니다') : Math.abs(p - 0.5) < 0.01 ? '가장 많이 가려진 순간' : p < 0.5 ? '태양이 가려집니다' : '빛이 돌아옵니다';
    const text = total ? '달이 태양을 완전히 덮었습니다. 이 몇 분 동안만 맨눈에 코로나가 보입니다.'
      : ring ? '달이 조금 멀리 있어 태양을 다 가리지 못하고, 빛의 고리가 남습니다.'
      : !covered && p > 0.5 ? '달이 태양 앞을 완전히 벗어났습니다. 해를 볼 때는 여전히 태양 필터가 필요합니다.'
        : '태양 면적의 ' + Math.floor(covered * 1000) / 10 + '%가 가려졌습니다. 실제로 볼 때는 반드시 태양 필터가 필요합니다.';
    const k = korean(at);
    info(plain(at) + ' · ' + name + ' · 위치와 크기 계산', title, text, '한국 시각 ' + k.time);
  }
  function tellLunar(at, view, p) {
    const d = Math.hypot(view.x, view.y),
      total = d < view.umbra - 1,
      part = d < view.umbra + 1;
    const k = korean(at);
    info(plain(at) + ' · 그림자의 위치와 크기 계산', total ? '붉은 달' : part ? '지구 그림자에 물린 달' : d < view.penumbra + 1 ? '반그림자 속의 달' : '보름달',
      (total ? '지구 대기를 스치며 휘어 든 노을빛이 달을 물들입니다. ' : part ? '둥근 가장자리가 지구의 그림자입니다. ' : event.kind === 'penumbral' ? '반그림자만 스쳐, 알아보기 어려울 만큼만 어두워집니다. ' : '아직 알아보기 어려울 만큼 옅은 그림자입니다. ') +
        (view.altitude > 0 ? '서울에서는 고도 ' + Math.round(view.altitude) + '°에 떠 있습니다.' : '이 순간 서울에서는 지평선 아래에 있습니다.'),
      '한국 시각 ' + k.time);
    return total ? 1 : clamp((view.umbra + 1 - d) / 2);
  }

  return {
    duration: 40,
    get tilt() {
      return event ? gaze.tilt : [-0.52, 0.94];
    },
    get grip() {
      return event ? gaze.grip : 1;
    },
    // Escape puts the date form or an eclipse away before it leaves the trip.
    back() {
      if (!picker.form.hidden) close();
      else if (event) leave();
      else return false;
      return true;
    },
    reset: gaze.home,
    animating: true,
    get hideTrack() {
      return !event;
    },
    get heavy() {
      return fade > 0.99;
    },
    get mark() {
      const k = korean(event ? event.peak : ms);
      return k.y + two(k.m) + two(k.d);
    },
    zoom(delta) {
      if (!event && !jump) zoom = clamp(zoom * Math.exp(delta * 0.0012), 0.35, 1.7);
    },
    dispose: () => heavens.dispose(),
    update(p, time, dt) {
      clock += still ? 0 : dt;
      unit.value = renderer.domElement.height / 900;
      sun.time.value = clock;
      if (!notice.hidden && (noticeLeft -= dt) <= 0) notice.hidden = true;
      if (!event) {
        state.playing = false;
        state.p = 0;
      }
      if (jump) {
        jump.t = Math.min(1, jump.t + dt / jump.length);
        const k = jump.t ** 3 * (jump.t * (jump.t * 6 - 15) + 10);
        ms = jump.from + (jump.to - jump.from) * k;
        if (jump.t === 1) {
          const { then } = jump;
          jump = null;
          then?.();
        }
      } else if (!event && lever) {
        ms = clamp(ms + pace(lever) * DAY * dt, ...RANGE);
        if (ms === RANGE[lever > 0 ? 1 : 0]) setLever(0);
        if ((next.some((e) => !e.past && e.peak < dayStart(ms)) || lever < 0) && performance.now() - checked > 700) findSights();
      }
      const k = korean(ms);
      [k.y, two(k.m), two(k.d)].forEach((text, i) => {
        if (digits[i].textContent !== String(text)) digits[i].textContent = text;
      });

      const target2 = event ? 1 : 0;
      fade = still ? target2 : clamp(fade + Math.sign(target2 - fade) * dt * 0.9);
      day.quad.visible = fade > 0 && !(event?.lunar ?? night.quad.visible);
      night.quad.visible = fade > 0 && !day.quad.visible;
      if (event) {
        const at = local(p),
          layer = event.lunar ? night : day,
          wide = canvas.width > canvas.height;
        const u = layer.uniforms;
        u.screen.value.set(canvas.width, canvas.height);
        u.time.value = clock;
        u.lift.value = wide ? 0.09 : 0.16;
        gaze.update(dt, u, { lift: u.lift.value, half: (0.5 * canvas.height) / Math.min(canvas.width, canvas.height), moon: event.lunar });
        if (event.lunar) {
          const view = lunarView(at);
          u.size.value = wide ? 0.25 : 0.33;
          u.offset.value.set(view.x, view.y);
          const [x, y] = shadowLean(view, u.size.value, u.zoom.value);
          u.shift.value.x += x;
          u.shift.value.y += y;
          u.umbra.value = view.umbra;
          u.penumbra.value = view.penumbra;
          u.depth.value = tellLunar(at, view, p);
        } else {
          const view = solarView(at, spot);
          u.size.value = wide ? 0.13 : 0.17;
          u.offset.value.set(view.x, view.y);
          u.ratio.value = view.ratio;
          u.covered.value = view.covered;
          u.sea.value = spot === spots[0] && event.star ? 1 : 0;
          tellSolar(at, view, p);
        }
      } else
        info('Astronomy Engine · 간격과 크기는 조정', jump ? '시간을 건너는 중' : '시간 여행',
          jump ? plain(jump.to) + '로 갑니다.' : '레버를 밀면 시간이 흐릅니다. 날짜를 눌러 원하는 날로 갈 수도 있습니다.', '');
      day.uniforms.alpha.value = night.uniforms.alpha.value = smooth(fade, 0, 1);
      if (fade === 1) {
        for (const o of [heavens.group, sun.group, moon.group]) o.visible = false;
        for (const b of bodies) b.globe.group.visible = b.trail.visible = b.mark.visible = false;
        return;
      }
      heavens.group.visible = sun.group.visible = moon.group.visible = true;

      const spin = clock * 0.25;
      for (const b of bodies) {
        const { longitude, radius } = position(b.name, ms),
          r = reach(radius);
        b.at.set(Math.cos(longitude) * r, 0, -Math.sin(longitude) * r);
        b.globe.group.position.copy(b.at);
        b.toSun.copy(b.at).negate().normalize();
        b.globe.mesh.rotation.y = spin;
        b.trail.scale.setScalar(r);
        b.trail.rotation.y = longitude;
        b.mark.position.copy(b.at);
        b.globe.group.visible = b.trail.visible = b.mark.visible = true;
      }
      const facing = Math.atan2(earth.at.z, -earth.at.x), // towards the sun, anticlockwise
        angle = facing + moonAngle(ms);
      moon.group.position.set(earth.at.x + Math.cos(angle) * 0.37, 0, earth.at.z - Math.sin(angle) * 0.37);
      moonSun.copy(moon.group.position).negate().normalize();

      const closing = zoom < 0.3; // diving at Earth for an eclipse
      const low = canvas.clientHeight <= 490 && camera.aspect > 1.3, // a phone on its side: the controls lie in one low band
        fit = (low ? 0.8 : 1) / Math.min(1, camera.aspect * 1.05),
        goal = (closing ? 2.1 : near ? 10.5 : 24) * (closing ? 1 : fit * zoom),
        ease = still ? 1 : 1 - Math.exp(-dt * (closing ? 1.5 : 2.4));
      distance *= (goal / distance) ** ease;
      target.lerp(closing ? earth.at : v.set(0, 0, 0), ease);
      const up = clamp(0.56 + state.pitch, 0.04, 1.5),
        turn = state.yaw - clock * 0.012;
      v.set(Math.sin(-turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up));
      // Approach Earth from outside its orbit, so the sun is never in the way.
      if (closing) v.set(earth.at.x - earth.at.z * 0.9, reach(1) * 0.32, earth.at.z + earth.at.x * 0.9).normalize();
      if (closing || view.distanceTo(v) > 0.02) view.lerp(v, ease).normalize();
      else view.copy(v);
      camera.position.copy(view).multiplyScalar(distance).add(target);
      camera.up.set(0, 1, 0);
      camera.lookAt(target);
      camera.translateY(-distance * (closing ? 0.03 : low ? 0.045 : camera.aspect > 1 ? 0.165 : 0.11));
      camera.updateMatrixWorld();
      for (const b of bodies) {
        const far = b.at.distanceTo(camera.position),
          crowd = !near && !closing && ['mercury', 'venus', 'mars'].includes(b.id) ? 0 : 1;
        // A name near the edge moves inwards, as far as its own half width.
        v.copy(b.at).project(camera);
        const wide = 0.3 / Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / camera.aspect, // of its picture, on a screen 2 across
          past = Math.abs(v.x) + wide * NAME - 0.98;
        // A name hanging down over the sun goes above its planet instead.
        const { x, y } = sunAt.setScalar(0).project(camera),
          lens = Math.tan(T.MathUtils.degToRad(camera.fov / 2)),
          disc = 0.5 / (camera.position.length() * lens),
          over = v.y > y && v.y - y < disc + 0.05 / lens && Math.abs(v.x - x) * camera.aspect < disc + (0.3 * NAME) / lens;
        b.mark.position.y = b.at.y + b.size * (over ? 1.25 : b.id === 'saturn' ? -1.1 : -1.25);
        b.mark.center.y = over ? 0 : 1;
        b.mark.center.x = 0.5 + (Math.sign(v.x) * clamp(past / wide, 0, NAME));
        b.mark.material.opacity = crowd * smooth(far, 0.8, 2.2) * (1 - fade);
      }
    },
  };
}
