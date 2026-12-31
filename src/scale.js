import * as T from 'three';
import { globe, particles, stars, smooth, clamp } from './voyage.js';
import { caption, createHeavens, createSun, direction, flare, starColor, turnTo, world } from './lightride.js';
import { dots, galaxy, iceShell, laniakea, localGroup, webPoints } from './deep-space.js';
import { bright, figures } from './data/bright-stars.js';
import { more } from './data/more-stars.js';
import { headKeys, linkNames, ringPicture, starName } from './gaze.js';
import { horizontal, localTime } from './horizon.js';
import { longitude, orbitTrail } from './orbits.js';
import { STARS_URL } from './config.js';
import { holeLayer } from './hole.js';
import { NOISE_GLSL } from './shaders.js';
import { warmUp } from './warmup.js';

const levels = [
  ['서울', '지구 위의 출발점', ''],
  ['한반도', '푸른 점이 출발한 위치입니다.', ''],
  ['지구', '대기의 얇은 경계를 지나 지구 전체가 보입니다.', '지름 12,742 km'],
  ['달 궤도', '빛이 지구에서 달까지 가는 데 약 1.3초가 걸립니다.', '약 38만 km'],
  ['태양계', '행성은 오늘 있는 방향에 두었습니다. 거리는 바깥쪽을 줄이고 크기는 키웠습니다.', '해왕성까지 약 30 AU'],
  ['오르트 구름', '태양계를 둥글게 감싼 얼음 천체의 껍질로 추정합니다. 너무 어두워 본 적이 없어 밝기와 모양은 연출입니다.', '수만 AU'],
  ['우리은하', '태양은 은하 중심에서 멀리 떨어진 나선팔 사이에 있습니다.', '폭 약 10만 광년'],
  ['국부 은하군', '큰 은하 셋과 작은 은하 수십 개가 모여 있습니다. 위치는 관측값이고 은하 크기는 네 배로 키웠습니다.', '수백만 광년'],
  ['라니아케아', '은하들이 한곳을 향해 흐르는 초은하단입니다. 우리은하는 가장자리에 있습니다. 흐름의 모양은 연출입니다.', '약 5억 광년'],
  ['우주 거미줄', '은하들이 모인 긴 실 사이로 거대한 빈 공간이 드러납니다.', '수십억 광년'],
  ['관측 가능한 우주', '당신이 살아가는 모든 순간이 저 작은 점 안에 있습니다.', '지름 약 930억 광년'],
  ['다시, 우리은하', '이번에는 안으로 들어갑니다. 별이 가장 빽빽한 은하 중심을 향합니다.', '중심까지 약 2만 7천 광년'],
  ['은하 중심', '별들이 보이지 않는 무언가를 빠르게 돌고 있습니다.', '수 광년'],
  ['궁수자리 A*', '태양 약 430만 배의 질량이 빛을 휘게 합니다. 원반의 모습은 연출입니다.', '지평선 지름 약 2,500만 km'],
];

// Everything we can see: the web of galaxies out to the oldest light.
function horizonBall() {
  const { mesh: web, fade } = dots(
    webPoints(70000)
      .filter(([at]) => at.length() < 2.35)
      .map(([at, tint, width]) => [at.multiplyScalar(0.73), tint.multiplyScalar(0.8), width]),
  );
  const rim = new T.Mesh(
    new T.SphereGeometry(1.76, 96, 64),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { alpha: { value: 0 } },
      vertexShader: `varying vec3 n, v, at; void main(){ at=position; vec4 q=modelViewMatrix*vec4(position,1.);
        n=normalize(normalMatrix*normal); v=normalize(-q.xyz); gl_Position=projectionMatrix*q; }`,
      fragmentShader: `varying vec3 n, v, at; uniform float alpha; ${NOISE_GLSL}
        void main(){ float edge=1.-max(0.,dot(normalize(n),normalize(v)));
          float spots=fbm(at*4.5);
          vec3 col=mix(vec3(.22,.36,.85),vec3(1.,.6,.3),smoothstep(.38,.62,spots));
          gl_FragColor=vec4(col,alpha*(pow(edge,3.)*.75+.05)*(.55+.9*spots)); }`,
    }),
  );
  return { web, rim, fade };
}

const TAU = Math.PI * 2;
const EARTH = 6371; // km
const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);
// Shows the Milky Way, Andromeda and Triangulum side by side. The galaxy alone
// is seen the same way, so that one scene grows into the next.
const TILT = -0.76, ROLL = 0.4;
/** Distances from the sun with the outer solar system drawn in. */
const reach = (au) => (2.1 * Math.log1p(au * 2.2)) / Math.log1p(30.3 * 2.2);
const planets = [
  ['mercury', 0.39, 0.022], ['venus', 0.72, 0.034], ['earth', 1, 0.036], ['mars', 1.52, 0.027],
  ['jupiter', 5.2, 0.088], ['saturn', 9.54, 0.07], ['uranus', 19.2, 0.05], ['neptune', 30.1, 0.05],
];

/** Sharper maps of Korea laid over the globe, fading out along their edges. */
function patches(radius) {
  const group = new T.Group();
  for (const [i, [file, west, east, south, north]] of [
    ['korea-region', 110, 145, 25, 50],
    ['korea-close', 124, 132, 33, 43.5],
  ].entries()) {
    const map = new T.TextureLoader().load('./media/maps/' + file + '.webp');
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    const rad = T.MathUtils.degToRad;
    const material = new T.MeshPhongMaterial({ map, transparent: true, depthWrite: false, shininess: 4, specular: 0x0a0e14 });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        '#include <map_fragment>\nvec2 rim=min(vMapUv,1.-vMapUv); diffuseColor.a*=smoothstep(0.,.13,min(rim.x,rim.y));',
      );
    };
    const mesh = new T.Mesh(new T.SphereGeometry(radius * (1.0003 + i * 0.0003), 96, 72, rad(west + 180), rad(east - west), rad(90 - north), rad(north - south)), material);
    mesh.renderOrder = -2 + i;
    group.add(mesh);
  }
  return group;
}

/** The planets where they are today, around a sun that lights them. */
function solarSystem() {
  const group = new T.Group(), now = Date.now(), solids = [], lines = [];
  const sun = createSun();
  sun.tint.set(1, 0.78, 0.46);
  group.add(sun.group);
  const home = new T.Vector3();
  for (const [name, au, size] of planets) {
    const angle = longitude(name, now), r = reach(au),
      at = new T.Vector3(Math.cos(angle) * r, 0, -Math.sin(angle) * r);
    const body = world(name, at.clone().negate().normalize()).group, trail = orbitTrail(T, 0x86aee6);
    body.position.copy(at);
    body.rotation.y = 1;
    trail.rotation.y = angle;
    trail.scale.setScalar(r);
    if (name === 'earth') home.copy(at);
    solids.push([body, size]);
    lines.push(trail.material);
    group.add(body, trail);
  }
  return {
    group,
    home,
    fade(v) {
      solids.forEach(([body, size]) => body.scale.setScalar(Math.max(1e-4, size * v)));
      sun.group.scale.setScalar(Math.max(1e-4, 0.085 * v));
      sun.power.value = v;
      lines.forEach((m) => (m.opacity = v * 0.85));
    },
    tick: (t) => (sun.time.value = t),
  };
}

function oort() {
  const group = new T.Group(), cloud = iceShell(1.9), sun = flare('#ffe0ae', 0.16), mark = caption('태양');
  group.add(...cloud.parts, sun.mesh, mark);
  return {
    group,
    marks: [mark],
    fade(v) {
      cloud.fade(v);
      sun.uniforms.power.value = v;
      mark.material.opacity = smooth(v, 0.5, 0.95);
    },
  };
}

function milkyWay() {
  const group = new T.Group(), { group: disc, fade } = galaxy('milkyway', 26000);
  disc.scale.setScalar(2.2);
  // The sun lies a little over half way out, off the main arms.
  const home = new T.Vector3(-0.72, 0, 0.9).setLength(2.2 * 0.53);
  const sun = dots([[home, new T.Color(0xc9f0ff), 10]]), mark = caption('태양계');
  mark.position.copy(home);
  group.add(disc, sun.mesh, mark);
  return {
    group,
    marks: [mark],
    home,
    fade(v) {
      fade(v);
      sun.fade(v);
      mark.material.opacity = smooth(v, 0.5, 0.95);
    },
  };
}

const WIDE = Math.tan(T.MathUtils.degToRad(26)); // half the height of the ordinary view
const CLOSER = [0.7, 4]; // how far the live sky can be drawn out and in
const FIND = 1.7; // how close the view comes to a star that was asked for


/** The sky over one place: catalogue stars, figures, compass and ground. */
function liveSky(catalogue, renderer) {
  const group = new T.Group(), far = 100;
  const heavens = createHeavens(renderer, catalogue, { value: 1 });
  heavens.group.children[1].visible = false; // it mixes in invented stars; only real ones are drawn here
  // The stars people look for stand out by brightness, as they do to the eye.
  const lead = dots(
    catalogue
      .filter((star) => star[2] < 4.2)
      .map(([ra, dec, mag, index]) => {
        const glow = clamp((4.6 - mag) / 5.2);
        return [direction(ra, dec).multiplyScalar(1100), starColor(index).multiplyScalar(0.6 + glow * 1.6), 3.5 + 17 * glow ** 1.6];
      }),
    { near: 0 },
  );
  // Fainter stars come out as the view closes in, as they do in binoculars.
  const [dim, dimmer] = [[4.2, 5.1], [5.1, 7]].map(([from, to]) =>
    dots(
      catalogue
        .filter((star) => star[2] >= from && star[2] < to)
        .map(([ra, dec, mag, index]) => [direction(ra, dec).multiplyScalar(1100), starColor(index).multiplyScalar(clamp(1.55 - (mag - 4.2) * 0.4)), 4.6 - (mag - 4.2) * 0.9]),
      { near: 0 },
    ),
  );
  heavens.group.add(lead.mesh, dim.mesh, dimmer.mesh);
  const strokes = figures.flatMap(([, ...lines]) => lines.flatMap((line) => line.slice(1).map((end, i) => [line[i], end])));
  const lines = new T.LineSegments(
    new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(strokes.length * 6), 3)),
    new T.LineBasicMaterial({ color: 0x6f9bd6, transparent: true, opacity: 0.42, depthWrite: false }),
  );
  lines.frustumCulled = false;
  const labels = [];
  const label = (text, size, strength, hidden = false) => {
    const mark = caption(text);
    labels.push({ mark, size, strength, hidden });
    group.add(mark);
    return mark;
  };
  // Whatever way we look, the brightest star in sight says what it is.
  const leaders = catalogue.filter((star) => star[2] < 4.6).sort((a, b) => a[2] - b[2]).map((star) => ({ star, at: new T.Vector3() }));
  const called = new Map();
  let shown = null;
  const ring = new T.Sprite(new T.SpriteMaterial({ map: Object.assign(new T.CanvasTexture(ringPicture()), { colorSpace: T.SRGBColorSpace }), transparent: true, opacity: 0, depthTest: false, depthWrite: false, sizeAttenuation: false }));
  group.add(ring);
  const names = bright.map(([text, ...at]) => [label(text, 0.82, 0.92), at, text]);
  const others = more.map(([text, ...at]) => [label(text, 0.72, 0.8, true), at, text]);
  const titles = figures.map(([text, ...parts]) => {
    const all = parts.flat(), mark = label(text, 0.82, 0.5);
    mark.center.set(0.5, 0.5);
    return [mark, all];
  });
  ['북', '북동', '동', '남동', '남', '남서', '서', '북서'].forEach((text, i) => {
    const a = (i / 4) * Math.PI, mark = label(text, i % 2 ? 0.9 : 1.35, i % 2 ? 0.6 : 1);
    mark.position.set(Math.sin(a) * far, 5, -Math.cos(a) * far);
    mark.center.set(0.5, 0);
    mark.renderOrder = 3;
  });
  const land = new T.Mesh(
    new T.SphereGeometry(90, 64, 48),
    new T.ShaderMaterial({
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec3 at; void main(){ at=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 at; ${NOISE_GLSL}
        void main(){ vec3 d=normalize(at); vec2 way=normalize(d.xz);
          float hill=.012+.05*fbm(vec3(way*3.2,2.))*fbm(vec3(way*9.,5.))*2.;
          float ground=1.-smoothstep(hill-.0015,hill+.0015,d.y);
          float glow=exp(-max(0.,d.y)*7.);
          gl_FragColor=mix(vec4(.1,.17,.32,glow*.62),vec4(.006,.01,.018,1.),ground); }`,
    }),
  );
  land.renderOrder = 2;
  group.add(heavens.group, lines, land);
  return {
    group,
    dispose: heavens.dispose,
    /** Fits stars and names to the view; `words` is the corner of the page text to keep clear. */
    look(camera, zoom, { width, height, words }) {
      const near = smooth(zoom, 1.3, 2.4);
      [lead, dim, dimmer].forEach((layer) => layer.swell(zoom ** 0.55));
      lead.fade(1 + 0.5 * near);
      dim.fade(1.1 + 0.9 * near);
      dimmer.fade(0.6 + 1.5 * smooth(zoom, 1.1, 2.6));
      camera.updateMatrixWorld();
      for (const { mark, size, strength, hidden } of labels) {
        mark.scale.set((0.3 * size) / zoom, (0.0375 * size) / zoom, 1);
        const at = mark.position.clone().project(camera),
          gap = Math.max(((at.x + 1) / 2) * width - 46 - words[0], ((1 - at.y) / 2) * height - words[1]);
        mark.material.opacity = strength * (hidden ? near : 1) * smooth(gap, -6, 22);
      }
      ring.scale.setScalar(0.046 / zoom);
      const at = new T.Vector3();
      const best = leaders.find(({ at: place }) => {
        if (place.y < 0.06) return false;
        at.copy(place).multiplyScalar(far).project(camera);
        const x = ((at.x + 1) / 2) * width, y = ((1 - at.y) / 2) * height;
        return at.z < 1 && x > 40 && x < width - 40 && y > 50 && y < height * 0.84 && (x > words[0] + 50 || y > words[1] + 24);
      });
      if (shown && shown !== best) called.get(shown).visible = false;
      shown = best;
      if (!best) return;
      if (!called.has(best)) {
        const mark = caption(starName(best.star));
        called.set(best, mark);
        group.add(mark);
      }
      const mark = called.get(best), text = starName(best.star);
      // Named stars have a label of their own; it only needs to be lit.
      const own = [...names, ...others].find(([, , title]) => title === text);
      mark.visible = !own;
      if (own) own[0].material.opacity = 0.95;
      mark.position.copy(best.at).multiplyScalar(far);
      mark.scale.set(0.246 / zoom, 0.03075 / zoom, 1);
    },
    /** Marks a star that was asked for; `strength` fades the ring. */
    point(name, strength) {
      const found = names.find(([, , title]) => title === name);
      ring.material.opacity = found ? strength * 0.9 : 0;
      if (found) ring.position.copy(found[0].position);
    },
    /** Where a named star stands: [heading, height] in radians. */
    where(name) {
      const { x, y, z } = names.find(([, , title]) => title === name)[0].position.clone().normalize();
      return [Math.atan2(-x, -z), Math.asin(y)];
    },
    /** Places everything for this moment; returns the highest named star and the brightest. */
    turn(lat, lst) {
      const place = ([ra, dec]) => new T.Vector3(...horizontal(ra, dec, lat, lst));
      heavens.group.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(place([0, 0]), place([0, 90]), place([6, 0]).negate()));
      const ends = lines.geometry.attributes.position;
      strokes.forEach((pair, i) => {
        const at = pair.map(place), up = at.every((v) => v.y > 0.01);
        at.forEach((v, k) => ends.setXYZ(i * 2 + k, ...(up ? v.multiplyScalar(far).toArray() : [0, -5000, 0])));
      });
      ends.needsUpdate = true;
      for (const [mark, points] of titles) {
        const at = points.map(place);
        mark.visible = at.every((v) => v.y > 0.02);
        mark.position.copy(at.reduce((sum, v) => sum.add(v), new T.Vector3()).normalize().multiplyScalar(far));
      }
      let top = names[0];
      for (const entry of names) {
        const [mark, star] = entry;
        mark.position.copy(place(star)).multiplyScalar(far);
        mark.visible = mark.position.y > 4;
        if (mark.position.y > top[0].position.y) top = entry;
      }
      for (const [mark, star] of others) {
        mark.position.copy(place(star)).multiplyScalar(far);
        mark.visible = mark.position.y > 4;
      }
      for (const one of leaders) one.at.copy(place(one.star));
      // The list of names runs from the brightest star down.
      return [top, names.find(([mark]) => mark.visible)].filter(Boolean).map(([, , title]) => title);
    },
  };
}

const locations = [
  ['서울', 37.57, 126.98],
  ['부산', 35.18, 129.07],
  ['제주', 33.5, 126.53],
  ['뉴욕', 40.71, -74],
  ['시드니', -33.87, 151.2],
];
const inKorea = (lat, lon) => lat > 33 && lat < 43 && lon > 124.5 && lon < 131.5;

/** Height above the ground in globe radii. Only Korea has a map fine enough for a low start. */
function altitude(x, low) {
  const over = (n) => 0.26 * Math.exp(Math.min(n, 3) * 1.2);
  return x > 2 ? over(x) : low * (over(2) / low) ** (x / 2);
}

/**
 * `item.from` lets the main view hand over its globe: { turn, sun } hold the
 * globe's orientation (quaternion) and the sun's direction, both as seen by
 * the camera, as plain arrays, and `at` is its place on the page: x, y, radius.
 */
export function build({ scene, camera, canvas, info, state, tool, seek, root, signal, item, light, renderer }) {
  const layers = levels.map(() => new T.Group());
  const sky = stars();
  scene.add(...layers, sky);
  camera.position.z = 5;

  const sun = new T.Vector3(0, 0, 1),
    { group: earth, body: globeBody, mesh: ground, clouds } = world('earth', sun),
    detail = new T.TextureLoader().load('./media/maps/earth.webp'),
    korea = patches(10);
  detail.colorSpace = T.SRGBColorSpace;
  detail.anisotropy = 8;
  ground.material.map = detail;
  ground.material.shininess = 40;
  ground.material.specular.set(0x1c2836); // no broad grey sheen beside the Korean maps
  globeBody.add(korea);
  scene.add(earth);
  const pin = new T.Mesh(new T.SphereGeometry(1, 20, 14), new T.MeshBasicMaterial({ color: 0x3fc4ff })),
    halo = flare('#1f9dff', 0.07);
  scene.add(pin, halo.mesh);
  const lamp = new T.PointLight(0xfff1dc, 0, 0, 0); // the sun of the small solar system
  scene.add(lamp);

  const moon = globe(0.085, 'moon'), path = orbitTrail(T, 0x9fc0ee);
  moon.position.x = 1.52;
  path.scale.setScalar(1.52);
  layers[3].add(moon, path);
  // Scenes that manage their own strength: [level, scene, view]
  const web = new T.Group(), threads = dots(webPoints(80000, 1.6));
  web.add(threads.mesh);
  const flat = [X.clone(), 0.62], face = [X.clone(), TILT, ROLL];
  const scenes = {
    4: [solarSystem(), flat],
    5: [oort(), flat],
    6: [milkyWay(), face],
    7: [localGroup(), face],
    8: [laniakea(), [X.clone(), 0.24]],
    9: [{ group: web, fade: threads.fade }, [X.clone(), -0.1]],
  };
  for (const [i, [{ group }]] of Object.entries(scenes)) layers[i].add(group);
  const home = new T.Mesh(new T.SphereGeometry(0.013), new T.MeshBasicMaterial({ color: 0xabe8ff, transparent: true }));
  const ball = horizonBall();
  layers[10].add(home, ball.web, ball.rim);
  // The same galaxy again, this time flown into from the universe.
  const inner = galaxy('milkyway', 26000);
  inner.group.scale.setScalar(2.2);
  const core = particles(
    5200,
    (r) => {
      const a = r() * 6.283,
        y = r() * 2 - 1,
        d = 0.004 + r() ** 2.6 * 0.5,
        s = Math.sqrt(1 - y * y);
      return [d * Math.cos(a) * s, d * y * 0.7, d * Math.sin(a) * s, r() < 0.4 ? 0xffe0b4 : 0xffb877];
    },
    0.014,
  );
  layers[11].add(inner.group, core);
  const hole = holeLayer();
  hole.quad.visible = false;
  scene.add(hole.quad);
  const warm = warmUp({ renderer, scene, camera }, [...layers.slice(3, 12), hole.quad]);

  // Where the journey begins: one button for each place.
  let origin = 0;
  const places = [], tags = new Map();
  function choose(i) {
    origin = i;
    places.forEach((button, k) => button.setAttribute('aria-pressed', k === i));
    tags.forEach((tag) => (tag.visible = false));
    state.yaw = heading = turned = 0;
    if (!active) seek(0);
  }
  const addPlace = (i) => {
    const button = tool(locations[i][0], () => choose(i));
    button.setAttribute('aria-pressed', i === origin);
    places.push(button);
    return button;
  };
  const spots = [...locations]; // a found position stays with this visit
  locations.forEach((_, i) => addPlace(i));
  let active = false;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const locate = tool('내 위치', (btn) => {
    btn.disabled = true;
    btn.textContent = '위치 확인 중…';
    state.playing = false;
    const asked = state.p;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (signal.aborted) return;
        spots.push(['내 위치', coords.latitude, coords.longitude]);
        btn.disabled = false;
        btn.textContent = '내 위치';
        btn.onclick = () => choose(spots.length - 1);
        places.push(btn);
        // Whoever has flown on meanwhile is not called back.
        if (active || Math.abs(state.p - asked) < 0.02) choose(spots.length - 1);
        else btn.setAttribute('aria-pressed', false);
      },
      () => {
        btn.disabled = false;
        btn.textContent = '위치 확인 실패 · 재시도';
      },
      { timeout: 10000 },
    );
  });
  let live = null,
    highest = [],
    sought = null, // { name, t }: the star the view is turning to, or has found
    lastP = state.p,
    lastView = '',
    zoom = 1,
    closer = 1,
    heading = 0,
    turned = 0,
    towards = [0, 0]; // where the mouse points, from the middle of the view
  const skyButton = tool('지금 하늘', async (btn) => {
    seek(state.p);
    if (!live) {
      btn.disabled = true;
      try {
        const response = await fetch(STARS_URL, { signal });
        const catalogue = await response.json();
        if (!response.ok || !Array.isArray(catalogue)) throw Error();
        live = liveSky(catalogue, renderer);
        scene.add(live.group);
      } catch {
        btn.textContent = '별 목록 재시도';
        return;
      } finally {
        btn.disabled = false;
      }
    }
    active = !active;
    btn.textContent = active ? '지구로' : '지금 하늘';
    seek(state.p);
    state.yaw = heading = turned = 0;
    zoom = closer = 1;
    sought = null;
    held.clear();
    state.pitch = active ? 0.27 : 0;
    setLens();
  });
  // The live sky has no track, so the arrows turn the head instead.
  const held = headKeys(signal, () => active, (key) => {
    if (key) pull(key === '-' ? 180 : -180);
    else sought = null;
  });
  /** Turns to a star named in the text, the short way round. */
  function seekStar(name) {
    towards = [0, 0];
    sought = { name, t: 0, from: [heading, state.pitch] };
    closer = Math.max(closer, FIND);
  }
  function turnHead(dt) {
    const across = held.has('ArrowLeft') - held.has('ArrowRight'), up = held.has('ArrowUp') - held.has('ArrowDown');
    state.yaw += (across * dt * 0.9) / zoom;
    state.pitch = clamp(state.pitch + (up * dt * 0.8) / zoom, 0, 1.48);
    if (!sought) return live.point('', 0);
    sought.t += dt;
    const [aim, height] = live.where(sought.name), k = still ? 1 : smooth(sought.t, 0, 1.5), [h, v] = sought.from;
    if (k < 1 || !sought.found) {
      heading = h + Math.atan2(Math.sin(aim - h), Math.cos(aim - h)) * k;
      turned = state.yaw;
      state.pitch = clamp(v + (height - v) * k, 0, 1.48);
      sought.found = k === 1;
    }
    live.point(sought.name, smooth(sought.t, 0.9, 1.5) * (1 - smooth(sought.t, 6, 7.5)));
  }
  function returnHome() {
    state.yaw = state.pitch = 0;
    seek(0);
  }
  const back = tool('출발점으로', returnHome);
  // A drag at the end looks around the hole; only a still press goes home.
  let pressed = [0, 0];
  canvas.addEventListener('pointerdown', (e) => {
    pressed = [e.clientX, e.clientY];
    if (sought && !sought.found) sought = null; // a hand on the sky takes over
    towards = [0, 0]; // two fingers close in on the middle
  }, { signal });
  canvas.onclick = (e) => {
    if (state.p === 1 && Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) < 6) returnHome();
  };
  const pull = (delta) => (closer = clamp(closer * Math.exp(-delta / 900), ...CLOSER));
  // The wheel closes in on what the mouse points at. A trackpad pinch arrives as
  // a wheel with Control and much smaller steps.
  canvas.addEventListener('wheel', (e) => {
    if (!active) return;
    const box = canvas.getBoundingClientRect();
    towards = [e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2];
    if (!e.ctrlKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    pull(e.deltaY * 6);
  }, { signal, passive: false });
  function setLens() {
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(WIDE / zoom));
    camera.updateProjectionMatrix();
  }
  const low = () => (inKorea(spots[origin][1], spots[origin][2]) ? 0.045 : 0.28);
  const from = item.from && {
    turn: new T.Quaternion(...item.from.turn),
    sun: new T.Vector3(...item.from.sun).normalize(),
    at: item.from.at,
  };
  const facing = new T.Quaternion(), spin = new T.Quaternion(), at = new T.Vector3();
  let clock = 0, globeSize = 0, settled = !from?.at;

  /** Starts with the globe where the main view left it, then drifts to the centre. */
  function settle() {
    if (settled || !globeSize) return;
    settled = clock > 2.2;
    const left = 1 - smooth(clock, 0.3, 2.2), box = canvas.getBoundingClientRect(), [x, y, radius] = from.at,
      own = (globeSize / Math.sqrt(25 - globeSize * globeSize)) * (box.height / 2) / Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    camera.zoom = (radius / own) ** left;
    if (!settled) camera.setViewOffset(box.width, box.height, (box.left + box.width / 2 - x) * left, (box.top + box.height / 2 - y) * left, box.width, box.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  function showSky(name, lat, lon, dt) {
    earth.visible = pin.visible = halo.mesh.visible = false;
    back.hidden = true;
    layers.forEach((g) => (g.visible = false));
    hole.quad.visible = false;
    const date = new Date(),
      view = origin + '-' + Math.floor(+date / 60000);
    if (lastView !== view) {
      lastView = view;
      highest = live.turn(lat, localTime(date, lon));
    }
    camera.position.set(0, 0, 0);
    turnHead(dt);
    const before = zoom;
    zoom *= (closer / zoom) ** (1 - Math.exp(-12 * dt));
    if (Math.abs(zoom - closer) < 0.001) zoom = closer;
    if (zoom !== before) {
      setLens();
      const slide = ((2 * WIDE) / Math.max(1, canvas.clientHeight)) * (1 / before - 1 / zoom);
      state.yaw -= towards[0] * slide;
      state.pitch = clamp(state.pitch - towards[1] * slide, 0, 1.48);
    }
    // Higher up the same sweep of the finger covers more of the compass.
    heading += (state.yaw - turned) / Math.max(0.3, Math.cos(state.pitch));
    turned = state.yaw;
    camera.rotation.set(clamp(state.pitch, 0, Math.PI / 2), heading, 0, 'YXZ');
    const box = canvas.getBoundingClientRect(), text = root.querySelector('.instrument p').getBoundingClientRect();
    live.look(camera, zoom, { width: box.width, height: box.height, words: [text.right - box.left, text.bottom - box.top] });
    const bearing = ((Math.round((-heading * 180) / Math.PI) % 360) + 360) % 360;
    info(
      'HYG · 현재 항성 위치 · 은하수 구름은 연출',
      name + '의 하늘',
      (highest[0] === highest[1]
        ? `지금 가장 높고 밝은 별은 ${highest[0]}입니다.`
        : `가장 높이 뜬 밝은 별은 ${highest[0]}, 가장 밝은 별은 ${highest[1]}입니다.`) + ' 이름을 누르면 그쪽을 봅니다. 당기면 더 어두운 별이 드러나고, 낮에도 별을 표시합니다.',
      ['북', '북동', '동', '남동', '남', '남서', '서', '북서'][Math.round(bearing / 45) % 8] + ' ' + bearing + '°' + (zoom > 1.05 ? ' · ' + zoom.toFixed(1) + '배' : ''),
    );
    linkNames(root.querySelector('.instrument p'), highest, seekStar);
  }

  function showEarth(x, fit, [name, lat, lon]) {
    const distance = 1 + altitude(x, low()),
      size = (5 / distance) * Math.exp(Math.min(0, 3 - x) * 4) * (1 + (fit - 1) * smooth(x, 1, 2));
    earth.visible = x < 3.6;
    earth.scale.setScalar(size * (1 - smooth(x, 3.3, 3.6)) + 1e-4);
    globeSize = size;
    earth.rotation.y = state.yaw;
    turnTo(globeBody, lat, lon, Z, Y);
    // Daylight on the ground; further out the night side comes into view.
    sun.set(-0.5, 0.36, 0.8).lerp(at.set(-0.86, 0.26, 0.44), smooth(x, 1, 2.6)).normalize();
    if (from) {
      const kept = smooth(x, 1.1, 2.5);
      facing.copy(globeBody.quaternion);
      globeBody.quaternion.slerp(from.turn, kept);
      sun.lerp(from.sun, kept).normalize();
    }
    light.position.copy(sun).multiplyScalar(100);
    light.intensity = (4.4 - 1.2 * smooth(x, 0.5, 2)) * (1 - smooth(x, 3.45, 3.7));
    clouds.material.opacity = 0.8 * smooth(x, 0.85, 1.9);
    clouds.visible = clouds.material.opacity > 0;
    korea.visible = x < 2.5;
    korea.children.forEach((mesh) => (mesh.material.opacity = 1 - smooth(x, 1.7, 2.5)));
    // The marker keeps its size on screen and goes behind the limb with its place.
    earth.updateMatrixWorld();
    const a = T.MathUtils.degToRad(lat), b = T.MathUtils.degToRad(lon);
    at.set(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b)).multiplyScalar(10.012);
    globeBody.localToWorld(at);
    const away = camera.position.distanceTo(at), front = at.z / size > 1 / distance;
    pin.position.copy(at);
    halo.mesh.position.copy(at);
    pin.scale.setScalar(away * 0.0042);
    pin.visible = halo.mesh.visible = x < 2.7 && front;
    if (!tags.has(name)) {
      const tag = caption(name);
      tag.center.set(0.5, 1.5);
      tags.set(name, tag);
      scene.add(tag);
    }
    const tag = tags.get(name);
    tag.visible = pin.visible;
    tag.position.copy(at);
    tag.material.opacity = 1 - smooth(x, 2.2, 2.7);
  }

  function showLayer(i, x, fit) {
    const layer = layers[i],
      d = x - i;
    layer.visible = Math.abs(d) < 1.15;
    if (!layer.visible) return;
    const opacity =
      i === 10
        ? smooth(x, 9.12, 9.55) * (1 - smooth(x, 10.05, 10.5))
        : i <= 5
          ? smooth(d, -0.66, -0.24) * (1 - smooth(d, 0.25, 0.68))
          : i === 6
            ? smooth(d, -0.8, -0.3) * (1 - smooth(d, 0.27, 0.42))
            : i === 7
              ? smooth(d, -0.75, -0.6) * (1 - smooth(d, 0.35, 0.75)) // the same galaxy takes over in place
              : 1 - smooth(Math.abs(d), i === 9 && d > 0 ? 0.1 : 0.32, i === 9 && d > 0 ? 0.45 : 1);
    layer.visible = opacity > 0;
    // A tall screen has no room for the moon's orbit to open much wider than it settles.
    const near = Math.max(0.6, 2.4 - 3.8 * (1 - fit));
    const zoom = i === 10 ? 1 + 2 * (1 - smooth(x, 9.3, 10)) : Math.exp(-clamp(d, -0.65, 1.15) * (i === 9 && d > 0 ? 0.9 : i === 3 && d < 0 ? near : 2.4));
    // The web has no edge to fit in: it gives way before one could be seen.
    const scale = (i === 9 ? 1 : fit) * zoom * (i === 7 && fit < 1 ? 0.8 : 1);
    layer.scale.setScalar(scale);
    layer.position.set(0, 0, 0);
    const turn = state.yaw + clock * 0.013;
    if (scenes[i]) {
      const [{ fade, tick, home: start, centre, marks = [] }, [axis, tilt, roll = -0.14]] = scenes[i];
      layer.quaternion.setFromAxisAngle(Z, roll).multiply(spin.setFromAxisAngle(axis, tilt)).multiply(spin.setFromAxisAngle(Y, i === 7 ? state.yaw : turn));
      fade(opacity * (i === 9 ? 3 : 1));
      tick?.(clock);
      marks.forEach((mark) => {
        mark.scale.set(0.3 / scale, 0.0375 / scale, 1); // names keep their size
        const { reach: clear } = mark.userData;
        if (clear) mark.center.y = 0.5 + Math.sign(clear) * (0.9 + (Math.abs(clear) * scale) / 0.19);
      });
      // Each scene opens around the place just left and then finds its centre.
      const settled = smooth(d, -0.5, 0.02);
      at.set(0, 0, 0);
      if (start) at.copy(start).multiplyScalar(1 - settled);
      if (centre) at.copy(centre).multiplyScalar(settled);
      layer.position.copy(at.multiplyScalar(-scale).applyQuaternion(layer.quaternion));
      if (i === 4) {
        lamp.position.copy(layer.position);
        lamp.intensity = 3.4 * smooth(opacity, 0, 0.3);
      }
      return;
    }
    layer.rotation.set(i === 3 ? 0.5 : -0.1, turn, -0.14);
    for (const o of layer.children) {
      o.material.transparent = true;
      o.material.opacity = opacity;
    }
    if (i === 10) {
      ball.fade(opacity * (1.9 - 0.9 * smooth(x, 9.5, 10))); // spread out, it needs more light
      home.material.opacity = opacity * smooth(x, 9.45, 9.8);
    }
  }

  return {
    duration: 64,
    wheel: 4600,
    living: true,
    dispose: () => live?.dispose(),
    // The ground stays under the finger: a drag turns the globe by what it spans.
    get grip() {
      const x = state.p * (levels.length - 1);
      // The sky keeps to the finger as well, at any zoom.
      return active ? (2 * WIDE) / zoom / Math.max(1, canvas.clientHeight) / 0.005 : clamp(altitude(x, low()) * 0.24, 0.01, 1);
    },
    get tilt() {
      return active ? [0, 1.48] : [-0.44, 1.1];
    },
    get heavy() {
      return hole.quad.visible;
    },
    // Up to the edge of the universe the trip backs away; after it, it falls in.
    get outward() {
      return state.p < 10 / (levels.length - 1);
    },
    zoom: pull,
    get animating() {
      return active && (zoom !== closer || held.size > 0 || (!!sought && sought.t < 8));
    },
    get swipe() {
      return !active;
    },
    get hideTrack() {
      return active;
    },
    end: '처음부터',
    /** Escape leaves the live sky before it leaves the trip. */
    back() {
      if (!active) return false;
      skyButton.onclick();
      return true;
    },
    update(p, time, dt) {
      warm.next();
      clock += dt;
      const x = p * (levels.length - 1),
        idx = x > 12.05 ? 13 : Math.round(x), // the hole is named once it can be seen
        moved = p !== lastP,
        place = spots[origin],
        [name, lat, lon] = place;
      lastP = p;
      // Setting off brings the starting point back to the middle.
      if (moved && !active && x < 3.5) state.yaw = Math.atan2(Math.sin(state.yaw), Math.cos(state.yaw)) * 0.95;
      if (live) live.group.visible = active;
      sky.visible = !active;
      const away = x > 2;
      places.forEach((button) => (button.hidden = away && !active));
      locate.hidden = !navigator.geolocation || (away && !active);
      skyButton.hidden = away && !active;
      if (active) {
        tags.forEach((tag) => (tag.visible = false));
        return showSky(name, lat, lon, dt);
      }
      camera.rotation.set(0, 0, 0);
      camera.position.set(0, 0, 5);
      const [title, desc, unit] = levels[idx];
      const sharp = inKorea(lat, lon);
      info(
        '우주 규모 · 축척 조정',
        idx === 0 ? name : idx === 1 && !sharp ? '출발 지역' : title,
        idx === 0 ? '휠 또는 위로 밀어 멀어집니다. 위치는 기기에서만 사용합니다.' : desc,
        unit || '고도 약 ' + (Math.round((altitude(x, low()) * EARTH) / 10) * 10).toLocaleString('ko-KR') + ' km',
      );
      back.hidden = !away;
      const fit = Math.min(1, camera.aspect * 1.14);
      showEarth(x, fit, place);
      settle();
      sky.rotation.y = state.yaw * 0.4 + clock * 0.002;
      root.querySelector('canvas').style.cursor = p === 1 ? 'pointer' : '';
      sky.material.opacity = 0.75 * (1 - smooth(x, 6.4, 7.4)) + 0.5 * smooth(x, 10.6, 11.4);
      hole.quad.visible = x > 11.9;
      if (hole.quad.visible) {
        const near = smooth(x, 11.9, 13);
        hole.uniforms.alpha.value = smooth(x, 11.9, 12.4);
        hole.uniforms.radius.value = 90 * (8.6 / 90) ** near;
        hole.uniforms.time.value = clock;
        hole.uniforms.spin.value = state.yaw;
        hole.uniforms.tilt.value = clamp(0.46 - 0.32 * near + state.pitch, 0.018, 1.54);
        hole.uniforms.screen.value.set(canvas.width, canvas.height);
      }
      for (let i = 3; i <= 10; i++) showLayer(i, x, fit); // the inward leg is handled below
      ball.rim.material.uniforms.alpha.value = ball.rim.material.opacity * smooth(x, 9.5, 9.95);
      // Falling inwards: the galaxy swells past the camera until only its
      // crowded centre is left.
      const dive = layers[11];
      dive.visible = x > 10.05 && x < 12.45;
      if (dive.visible) {
        const zoom = Math.exp((x - 11) * 3.3),
          show = smooth(x, 10.05, 10.6) * (1 - smooth(x, 12, 12.45));
        dive.scale.setScalar(fit * zoom);
        dive.quaternion.setFromAxisAngle(Z, ROLL).multiply(spin.setFromAxisAngle(X, TILT)).multiply(spin.setFromAxisAngle(Y, state.yaw + clock * 0.013));
        inner.fade(show, smooth(zoom, 3, 14));
        core.material.opacity = show * smooth(zoom, 1.2, 4);
        core.material.size = 0.019 * clamp(zoom, 0.45, 2.4);
      }
    },
  };
}
