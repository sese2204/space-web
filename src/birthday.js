import * as T from 'three';
import { smooth, clamp, random } from './voyage.js';
import { STARS_URL } from './config.js';
import { createStreaks } from './streaks.js';
import { birthMoment, birthStar, lifetime, lightMinutes, moonOn, wanderersOver, YEAR } from './starlight.js';
import { neighbors } from './data/neighbors.js';
import { createFlow, createHeavens, createSun, direction, flare, starColor, turnTo, world } from './lightride.js';
import { dateForm } from './birth-date.js';
import { CARD, drawCard } from './birth-card.js';

const TAU = Math.PI * 2;
const LIGHT_YEAR = 5; // scene units between the named stars
const korean = (ms) => {
  const d = new Date(ms + 9 * 3600000);
  return d.getUTCFullYear() + '년 ' + (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일';
};
const mix = T.MathUtils.lerp;
const span = (p, a, b) => clamp((p - a) / (b - a));

/** A name that keeps its size on screen, however far away it is. */
function caption(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.font = '500 32px "Space Grotesk", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#e3efff';
  ctx.fillText(text, 256, 32);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const mark = new T.Sprite(
    new T.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }),
  );
  mark.scale.set(0.3, 0.0375, 1);
  mark.center.set(0.5, 1.7);
  return mark;
}

// A fly-by: rush in from afar, linger near `hold`, then sweep past the camera.
function flyBy(object, u, hold, exit) {
  object.visible = u > 0 && u < 1;
  const s = u * 2 - 1,
    late = Math.max(0, s);
  object.position.set(
    hold[0] + exit[0] * late ** 2,
    hold[1] + exit[1] * late ** 2,
    s < 0 ? hold[2] + 0.9 * s - 74 * (-s) ** 3.2 : hold[2] + 0.9 * s + (exit[2] - hold[2]) * s ** 3,
  );
}

export async function build({ scene, camera, light, state, info, tool, seek, root, signal, renderer }) {
  const response = await fetch(STARS_URL, { signal });
  const catalogue = await response.json();
  const unit = { value: 1 },
    sun = new T.Vector3(0, 0, -1);
  const ambient = scene.children.find((o) => o.isHemisphereLight);
  light.intensity = 3.6;
  const heavens = createHeavens(renderer, catalogue, unit),
    flow = createFlow(unit),
    streaks = createStreaks(T, 620),
    daylight = flare('#ffd9a0', 0.95),
    earth = world('earth', sun),
    moon = world('moon', sun),
    jupiter = world('jupiter', sun),
    saturn = world('saturn', sun),
    goal = createSun(),
    beacon = flare('#ffffff', 0.34),
    homeSun = flare('#ffe2b0', 0.11);
  signal.addEventListener('abort', () => heavens.dispose(), { once: true });
  moon.group.rotation.y = -Math.PI / 2; // the near side
  jupiter.group.rotation.set(0.12, 2.4, 0.05);
  saturn.group.rotation.set(0.3, 0, -0.12);

  // Real directions and distances; names appear as we come near.
  const guides = neighbors.map((entry) => {
    const [distance, name, , ra, dec, mag] = entry;
    const same = catalogue.find((c) => Math.abs(c[0] - ra) < 0.02 && Math.abs(c[1] - dec) < 0.2);
    const color = starColor(same?.[3] ?? 0.6),
      glow = flare(color, 0.1),
      mark = caption(name);
    glow.mesh.add(mark);
    return { distance, name, color, mag, glow, mark, at: direction(ra, dec).multiplyScalar(distance * LIGHT_YEAR) };
  });
  const passing = new T.Group();
  passing.add(...guides.map((g) => g.glow.mesh));
  const homeMark = caption('태양 · 지구');
  homeSun.mesh.position.set(0, 0, 900);
  homeSun.mesh.add(homeMark);
  scene.add(
    heavens.group, flow, streaks.object, passing, goal.group, beacon.mesh, homeSun.mesh, daylight.mesh,
    earth.group, moon.group, jupiter.group, saturn.group,
  );

  const now = Date.now(),
    v = new T.Vector3(),
    ahead = new T.Vector3(0, 0, -1),
    over = new T.Vector3(0, 1, 0.12);
  heavens.face(direction(18.2, -8)); // the bright summer Milky Way before a date is known
  const voyage = root.querySelector('.voyage');
  let birth = null,
    star,
    phase,
    life,
    age,
    nightSky,
    minutes,
    clock = 0,
    turns = new T.Quaternion();

  const card = document.createElement('div');
  card.className = 'birth-card';
  card.hidden = true;
  card.innerHTML = `<img alt=""><div><button class="share">공유</button><button class="save">이미지 저장</button>
    <button class="hide">닫기</button></div>`;
  // Everyone's own picture: that night's moon in front of their star, with the
  // real sky in that direction behind them.
  const lens = new T.PerspectiveCamera(40, CARD[0] / CARD[1], 0.1, 2000);
  function portrait() {
    const ratio = renderer.getPixelRatio(),
      size = renderer.getSize(new T.Vector2());
    for (const o of [earth.group, jupiter.group, saturn.group, passing, flow, streaks.object, daylight.mesh, homeSun.mesh, beacon.mesh]) o.visible = false;
    goal.group.visible = moon.group.visible = true;
    // The day itself decides the layout, so the same birthday always matches.
    const rng = random((Math.abs(Math.floor(birth / 86400000)) % 99991) + 17);
    rng();
    const side = rng() < 0.5 ? -1 : 1;
    goal.group.position.set(side * mix(0.5, 1.05, rng()), mix(0.75, 1.35, rng()), -6.2);
    goal.group.scale.setScalar(mix(0.7, 1.3, rng()));
    goal.time.value = rng() * 900; // its own spots and streamers
    moon.group.position.set(-side * mix(0.28, 0.5, rng()), mix(0.12, 0.3, rng()), -4.1);
    moon.group.scale.setScalar(0.62);
    const bearing = Math.atan2(moon.group.position.x, -moon.group.position.z) + T.MathUtils.degToRad(phase.angle);
    sun.set(Math.sin(bearing), 0.1, -Math.cos(bearing)).normalize();
    light.position.copy(sun).multiplyScalar(100);
    ambient.intensity = 0.12 + 0.85 * (1 - phase.lit) ** 2;
    unit.value = CARD[1] / 900;
    renderer.setPixelRatio(1);
    renderer.setSize(...CARD, false);
    renderer.render(scene, lens);
    const view = document.createElement('canvas');
    [view.width, view.height] = CARD;
    view.getContext('2d').drawImage(renderer.domElement, 0, 0); // only readable right after drawing
    moon.group.scale.setScalar(1);
    goal.group.scale.setScalar(1);
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.x, size.y, false);
    trip.update(state.p, 0, 0);
    renderer.render(scene, camera);
    return view;
  }

  let file,
    url,
    request = 0; // closing or changing the date drops a card still being drawn
  const hideCard = () => {
    request++;
    card.hidden = true;
  };
  async function showCard() {
    const mine = ++request,
      view = portrait();
    state.playing = false;
    const blob = await drawCard({ view, star, moon: phase, life, date: korean(birth) });
    if (signal.aborted || !blob || mine !== request) return;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    file = new File([blob], 'Exoscape-birthday.png', { type: 'image/png' });
    const img = card.querySelector('img');
    img.src = url;
    img.alt = korean(birth) + '의 우주. ' + star.name + ', 약 ' + star.distance.toFixed(1) + '광년.';
    card.querySelector('.share').hidden = !navigator.canShare?.({ files: [file] });
    card.hidden = false;
  }
  signal.addEventListener('abort', () => url && URL.revokeObjectURL(url), { once: true });
  card.querySelector('.hide').onclick = hideCard;
  card.querySelector('.save').onclick = () => {
    const a = document.createElement('a');
    a.download = file.name;
    a.href = url;
    a.click();
  };
  card.querySelector('.share').onclick = () => navigator.share({ files: [file] }).catch(() => {});

  const picker = dateForm({
    today: new Date(now + 9 * 3600000),
    check: (value) => birthMoment(value, now),
    submit(ms) {
      birth = Math.min(ms, now);
      star = birthStar(birth, now);
      phase = moonOn(ms);
      life = lifetime(birth, now);
      age = (now - birth) / YEAR;
      nightSky = wanderersOver(ms);
      minutes = { jupiter: lightMinutes('Jupiter', ms), saturn: lightMinutes('Saturn', ms) };
      const heading = direction(star.ra, star.dec);
      heavens.face(heading);
      const chosen = guides.find((g) => g.name === star.name);
      goal.tint.copy(chosen.color);
      beacon.uniforms.tint.value.copy(chosen.color);
      for (const g of guides) g.local = g.at.clone().applyQuaternion(heavens.group.quaternion);
      picker.form.hidden = true;
      state.yaw = state.pitch = 0;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      seek(still ? 0.19 : 0);
      state.playing = !still;
    },
  });
  voyage.append(picker.form, card);
  picker.focus();

  const change = tool('생일 바꾸기', () => {
    seek(0);
    birth = null;
    hideCard();
    picker.form.hidden = false;
    picker.focus();
  });
  const reveal = tool('카드 만들기', showCard);

  /** Where the light of that day is now, relative to the chosen star. */
  function whereabouts() {
    const gap = Math.round(Math.abs(star.ageThen));
    if (gap < 1) return '그날의 빛이 바로 지금 이 별에 닿고 있습니다.';
    return star.ageThen > 0 ? '그날의 빛은 약 ' + gap + '년 전에 이 별을 지났습니다.' : '그날의 빛은 약 ' + gap + '년 뒤 이 별에 닿습니다.';
  }

  // The sun's glare disappears behind whichever globe covers it.
  function glare(bodies) {
    let open = 1;
    for (const { group } of bodies) {
      if (!group.visible) continue;
      const distance = group.position.length();
      const gap = v.copy(group.position).angleTo(sun) - Math.asin(Math.min(1, 1 / distance));
      open = Math.min(open, smooth(gap, -0.035, 0.03));
    }
    return open;
  }

  function story(p, travelled) {
    if (birth === null) return info('실제 별 위치 · 비행은 연출', '내가 태어난 날의 우주', '그날 지구를 떠난 빛은 지금도 우주를 날고 있습니다. 그 빛에 올라타 보세요.', '');
    if (p < 0.13) {
      const k = 1 - (1 - span(p, 0, 0.12)) ** 3;
      return info('시간을 되감는 중', k < 0.999 ? '그날로 돌아갑니다' : korean(birth), '지구는 그날부터 태양을 ' + life.laps.toFixed(1) + '바퀴 돌았습니다.', korean(now + (birth - now) * k));
    }
    if (p < 0.27) {
      const planets = nightSky.filter((s) => s.id !== 'Moon').map((s) => s.label);
      return info(
        '달의 모양과 행성 위치 계산 · 서울 밤 9시', '그날의 달, ' + phase.name,
        (phase.lit < 0.01 ? '달이 태양 쪽에 있어 보이지 않는 밤이었습니다. ' : '밝은 면은 ' + Math.round(phase.lit * 100) + '%였습니다. ') +
          (planets.length ? '맑았다면 서울 밤하늘에서 ' + planets.join('·') + '도 볼 수 있었습니다.' : '맨눈으로 볼 행성은 모두 지평선 아래에 있었습니다.'),
        korean(birth),
      );
    }
    if (p < 0.42) return info('그날의 실제 거리 계산', '목성을 스쳐 갑니다', '당신이 태어난 날 지구를 떠난 빛은 ' + Math.round(minutes.jupiter) + '분 뒤 목성에 닿았습니다.', '출발 후 ' + Math.round(minutes.jupiter) + '분');
    if (p < 0.565) return info('그날의 실제 거리 계산', '토성의 고리 위로', Math.floor(minutes.saturn / 60) + '시간 ' + Math.round(minutes.saturn % 60) + '분 뒤에는 토성을 지났습니다.', '출발 후 ' + Math.round(minutes.saturn) + '분');
    if (p < 0.835) {
      const beyond = travelled > age;
      const last = neighbors.findLast((s) => s[0] <= Math.min(travelled, age));
      return info(
        '실제 별 위치와 거리 · 사이의 별은 연출',
        '만 ' + Math.floor(Math.min(travelled, age)) + '살',
        beyond ? '그날의 빛은 지금 여기를 지나고 있습니다. 가장 가까운 이름 있는 별까지 조금 더 가 봅니다.'
          : last ? '그날의 빛이 ' + last[1] + '에 닿았습니다. 지구에서 ' + last[0].toFixed(1) + '광년입니다.'
            : '태양계를 벗어났습니다. 가장 가까운 별까지도 4년이 넘게 걸립니다.',
        new Date(Math.min(now, birth + travelled * YEAR)).getUTCFullYear() + '년',
      );
    }
    if (p < 0.9) return info('HYG 항성 목록 · ' + star.constellation, star.name,
      '지구에서 약 ' + star.distance.toFixed(1) + '광년. ' + whereabouts(), '약 ' + star.distance.toFixed(1) + '광년');
    if (p < 0.948) return info('태양의 밝기는 강조', '뒤를 돌아봅니다', '저 작은 점이 태양입니다. 당신이 살아온 모든 날이 저 곁에 있습니다.', '약 ' + star.distance.toFixed(1) + '광년');
    return info(
      '아주 큰 망원경을 가정한 연출', korean(birth) + '의 지구',
      '우리가 타고 온 빛은 그날 지구를 떠났습니다. 그 빛의 자리에서 돌아보면, 지구는 아직 당신이 태어난 날입니다.',
      korean(birth),
    );
  }

  const trip = {
    duration: 58,
    animating: true,
    hideTrack: true,
    blocked: () => birth === null,
    reset: hideCard,
    update(p, time, dt) {
      const ready = birth !== null;
      if (!ready) {
        p = state.p = 0;
        state.playing = false;
      }
      trip.hideTrack = !ready;
      change.hidden = reveal.hidden = !ready;
      reveal.classList.toggle('primary', p > 0.985);
      clock += dt;
      unit.value = renderer.domElement.height / 900;
      const far = Math.max(1, 0.62 / camera.aspect); // step back on narrow screens

      // Look back at the end, then narrow the lens like a telescope.
      const back = smooth(p, 0.893, 0.928),
        zoom = smooth(p, 0.946, 0.985);
      camera.position.set(0, 0, 0);
      camera.rotation.order = 'YXZ';
      const sway = 1 - zoom;
      camera.rotation.set(
        clamp(state.pitch + Math.sin(clock * 0.31) * 0.006 * sway, -1.5, 1.5),
        state.yaw + back * Math.PI + Math.sin(clock * 0.23) * 0.008 * sway,
        Math.sin(p * 21) * 0.045 * smooth(p, 0.05, 0.12) * (1 - smooth(p, 0.8, 0.9)),
      );
      const warp =
        0.5 * smooth(p, 0.232, 0.275) * (1 - smooth(p, 0.29, 0.325)) +
        0.5 * smooth(p, 0.385, 0.42) * (1 - smooth(p, 0.435, 0.47)) +
        0.92 * smooth(p, 0.535, 0.6) * (1 - smooth(p, 0.76, 0.84));
      const fov = 52 + warp * 13 - zoom * 10;
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      streaks.update(camera, ahead, warp, dt * 60);

      const looking = p > 0.93;
      flyBy(moon.group, span(p, 0.045, 0.315), [0.75 * Math.min(1, camera.aspect), -0.12, -4 * far], [2.4, 0.4, 6]);
      flyBy(jupiter.group, span(p, 0.26, 0.445), [1.05 * Math.min(1, camera.aspect), -0.1, -2.7 * far], [1.1, 0.2, 6]);
      flyBy(saturn.group, span(p, 0.4, 0.595), [-0.35 * Math.min(1, camera.aspect), -0.42, -5.1 * far], [-0.6, -0.9, 7]);
      jupiter.mesh.rotation.y = clock * 0.035;

      // The sun wheels backwards with the years and stops where that night's
      // moon needs it: its angle from the moon is the phase itself.
      const rewind = smooth(p, 0, 0.125);
      const bearing = Math.atan2(moon.group.position.x, -moon.group.position.z);
      let azimuth = 0.3,
        height = -0.125;
      if (ready) {
        const target = bearing + T.MathUtils.degToRad(phase.angle);
        // Light Jupiter from the left and Saturn from the right: the sides we pass.
        const left = target + Math.atan2(Math.sin(-2.1 - target), Math.cos(-2.1 - target));
        const outer = mix(left, left - 2.1, smooth(p, 0.405, 0.45));
        azimuth = mix(mix(0.3, target - TAU * 3, rewind) + TAU * 3 * rewind, outer, smooth(p, 0.255, 0.3));
        height = mix(-0.125, 0.1, rewind);
      }
      sun.set(Math.sin(azimuth) * Math.cos(height), Math.sin(height), -Math.cos(azimuth) * Math.cos(height));
      if (looking) sun.set(-0.62, 0.3, -0.72).normalize();
      light.position.copy(sun).multiplyScalar(100);
      // Earthshine: the thinner the crescent, the more of the dark side shows.
      const earthshine = ready ? (1 - phase.lit) ** 2 * smooth(p, 0.09, 0.13) * (1 - smooth(p, 0.26, 0.3)) : 0;
      ambient.intensity = 0.09 + 0.85 * earthshine;

      earth.group.visible = p < 0.2 || zoom > 0;
      if (looking) {
        earth.group.position.set(0, -0.08, Math.exp(mix(Math.log(900), Math.log(3.5 * Math.max(1, 0.8 / camera.aspect)), zoom)));
        turnTo(earth.group, 30, 127 - (clock * 0.5) % 360, v.set(-0.1, 0.12, -1), over);
      } else {
        const leave = smooth(p, 0.06, 0.2) ** 1.6;
        earth.group.position.set(0, -1.2 - leave * 2.4, -0.9 + leave * 5);
        turnTo(earth.group, 37, 127, over, ahead);
        earth.group.quaternion.multiply(turns.setFromAxisAngle(v.set(0, 1, 0), clock * 0.004 - rewind * TAU));
      }
      if (earth.clouds) earth.clouds.rotation.y = clock * 0.006;

      daylight.mesh.position.copy(sun).multiplyScalar(1000);
      daylight.uniforms.power.value = looking || p > 0.6 ? 0 : glare([earth, moon, jupiter, saturn]) * (1 - smooth(p, 0.5, 0.6));
      daylight.mesh.visible = daylight.uniforms.power.value > 0.01;

      // Between the stars: one year of life per light year.
      const cruise = span(p, 0.565, 0.83),
        eased = cruise * cruise * (3 - 2 * cruise),
        travelled = ready ? star.distance * eased : 0;
      flow.visible = p > 0.53 && p < 0.93;
      flow.material.uniforms.travel.value = eased * 2300 + clock * 0.4;
      flow.material.uniforms.power.value = smooth(p, 0.54, 0.6) * (1 - 0.85 * smooth(p, 0.82, 0.86));
      passing.visible = ready && p > 0.55 && back < 1;
      if (passing.visible)
        for (const g of guides) {
          const mesh = g.glow.mesh;
          mesh.position.copy(g.local);
          mesh.position.z += travelled * LIGHT_YEAR;
          const ly = mesh.position.length() / LIGHT_YEAR;
          mesh.visible = g.name !== star.name && ly < 60;
          if (!mesh.visible) continue;
          g.glow.uniforms.size.value = Math.min(0.6, 0.12 + 0.9 / (ly + 1));
          g.glow.uniforms.power.value = smooth(p, 0.55, 0.61) * (1 - smooth(ly, 25, 60));
          g.mark.material.opacity = (1 - smooth(ly, 9, 20)) * smooth(p, 0.57, 0.62) * (1 - smooth(p, 0.8, 0.84));
        }

      const near = smooth(p, 0.7, 0.875);
      goal.group.visible = beacon.mesh.visible = p > 0.53 && back < 1;
      goal.group.position.set(0.8 * Math.min(1, camera.aspect), -0.12, -Math.exp(mix(Math.log(900), Math.log(3.3 * far), near)));
      goal.time.value = clock;
      beacon.mesh.position.copy(goal.group.position);
      beacon.uniforms.size.value = 0.14 + 0.5 * near;
      beacon.uniforms.power.value = smooth(p, 0.54, 0.6) * (1 - smooth(near, 0.8, 0.97));

      homeSun.mesh.visible = back > 0 && zoom < 1;
      homeSun.uniforms.power.value = back * (1 - smooth(zoom, 0.1, 0.7));
      homeMark.material.opacity = smooth(back, 0.6, 1) * (1 - smooth(zoom, 0, 0.3));
      story(p, travelled);
    },
  };
  return trip;
}
