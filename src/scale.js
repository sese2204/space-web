import * as T from 'three';
import { globe, particles, stars, smooth, clamp, random } from './voyage.js';

import { horizontal, localTime } from './horizon.js';
import { STARS_URL } from './config.js';
import { holeLayer } from './hole.js';
import { NOISE_GLSL } from './shaders.js';

const levels = [
  ['서울', '지구 위의 출발점', '도시'],
  ['한반도', '푸른 점이 출발한 위치입니다.', '지역'],
  ['지구', '대기의 얇은 경계를 지나 지구 전체가 보입니다.', '지름 12,742 km'],
  ['달 궤도', '빛이 지구에서 달까지 가는 데 약 1.3초가 걸립니다.', '약 38만 km'],
  ['태양계', '해왕성 너머로 멀어집니다.', '약 30 AU'],
  ['오르트 구름', '장주기 혜성의 고향으로 추정되는 얼음 천체의 영역입니다.', '수만 AU'],
  ['우리은하', '태양은 은하 중심에서 멀리 떨어진 나선팔 사이에 있습니다.', '폭 약 10만 광년'],
  ['국부 은하군', '우리은하와 안드로메다은하를 이웃으로 둔 은하 무리입니다.', '수백만 광년'],
  ['라니아케아', '수많은 은하가 흐르는 거대한 초은하단입니다.', '약 5억 광년'],
  ['우주 거미줄', '은하들이 모인 긴 실 사이로 거대한 빈 공간이 드러납니다.', '수십억 광년'],
  ['관측 가능한 우주', '당신이 살아가는 모든 순간이 저 작은 점 안에 있습니다.', '지름 약 930억 광년'],
  ['다시, 우리은하', '이번에는 안으로 들어갑니다. 별이 가장 빽빽한 은하 중심을 향합니다.', '중심까지 약 2만 7천 광년'],
  ['은하 중심', '별들이 보이지 않는 무언가를 빠르게 돌고 있습니다.', '수 광년'],
  ['궁수자리 A*', '태양 약 430만 배의 질량이 빛을 휘게 합니다. 원반의 모습은 연출입니다.', '지평선 지름 약 2,500만 km'],
];

function cloud(index) {
  const rng = random(763);
  const nodes = Array.from({ length: index === 8 ? 62 : 300 }, () =>
    new T.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(5),
  );
  const links = nodes.map((a) =>
    nodes
      .filter((b) => b !== a)
      .sort((b, c) => a.distanceToSquared(b) - a.distanceToSquared(c))
      .slice(0, 4),
  );
  return particles(
    32000,
    (r) => {
      const k = Math.floor(r() * nodes.length);
      const pos = nodes[k].clone().lerp(links[k][Math.floor(r() * 4)], r() ** 2);
      const spread = 0.04 + r() ** 5 * 0.24;
      return [...pos.toArray().map((v) => v + (r() - 0.5) * spread), r() < 0.09 ? 0xffc48b : 0x768bd9];
    },
    0.013,
  );
}

// Everything we can see: the web of galaxies out to the oldest light.
function horizonBall() {
  const web = cloud(9),
    at = web.geometry.attributes.position,
    v = new T.Vector3(),
    rng = random(91);
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    if (v.length() > 2.35) v.setLength(2.35 * rng() ** 0.3);
    v.multiplyScalar(0.72);
    at.setXYZ(i, v.x, v.y, v.z);
  }
  web.geometry.computeBoundingSphere();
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
  return { web, rim };
}

function spiral(index) {
  return particles(
    24000,
    (r, i) => {
      const radius = r() ** 1.5 * 2.2,
        scatter = r() ** 2;
      const a = radius * 2.8 + (i % 3) * 2.094 + scatter * 3;
      const x = Math.cos(a) * radius,
        z = Math.sin(a) * radius;
      const y = (r() - 0.5) * (0.09 + scatter * 0.35);
      const color = radius < 0.42 || r() < 0.13 ? 0xffc58d : 0x82acff;
      if (index === 6) return [x, y, z, color];
      const n = i % 17;
      return [
        Math.sin(n * 4) * 2 + x * 0.21,
        Math.cos(n * 3) * 1.4 + y * 0.21,
        Math.sin(n * 6) + z * 0.21,
        color,
      ];
    },
    0.014,
  );
}

function orbit(radius) {
  const pts = new T.EllipseCurve(0, 0, radius, radius).getPoints(160);
  const ring = new T.Line(
    new T.BufferGeometry().setFromPoints(pts),
    new T.LineBasicMaterial({ color: 0x536481 }),
  );
  ring.rotation.x = -1;
  return ring;
}

export function build({ scene, camera, canvas, info, state, tool, seek, root, signal }) {
  const layers = levels.map(() => new T.Group());
  const earth = globe(1, 'earth'),
    pin = new T.Mesh(new T.SphereGeometry(0.004), new T.MeshBasicMaterial({ color: 0x80ebff }));
  const sky = stars();
  scene.add(...layers, sky, earth, pin);
  camera.position.z = 5;
  const moon = globe(0.085, 'moon');
  moon.position.x = 1.52;
  layers[3].add(moon, orbit(1.52));
  layers[4].add(globe(0.12, 'sun'));
  for (const [i, name] of [
    'mercury',
    'venus',
    'earth',
    'mars',
    'jupiter',
    'saturn',
    'uranus',
    'neptune',
  ].entries()) {
    const radius = 0.23 + i * 0.23,
      planet = globe(i < 4 ? 0.031 : 0.066, name, false);
    planet.position
      .set(Math.cos(i * 2) * radius, Math.sin(i * 2) * radius, 0)
      .applyAxisAngle(new T.Vector3(1, 0, 0), -1);
    layers[4].add(planet, orbit(radius));
  }
  layers[5].add(
    particles(
      7000,
      (r) => {
        const a = r() * 6.283,
          y = r() * 2 - 1,
          d = 1.2 + r(),
          s = Math.sqrt(1 - y * y);
        return [d * Math.sin(a) * s, d * y, d * Math.cos(a) * s, 0xa6c6ee];
      },
      0.012,
    ),
    globe(0.05, 'sun'),
  );
  layers[6].add(spiral(6));
  layers[7].add(spiral(7));
  layers[8].add(cloud(8));
  layers[9].add(cloud(9));
  const home = new T.Mesh(new T.SphereGeometry(0.013), new T.MeshBasicMaterial({ color: 0xabe8ff }));
  const ball = horizonBall();
  layers[10].add(home, ball.web, ball.rim);
  // The same galaxy again, this time flown into from the universe.
  const inner = spiral(6);
  layers[11].add(inner);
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
  layers[11].add(core);
  const hole = holeLayer();
  hole.quad.visible = false;
  scene.add(hole.quad);
  const city = document.createElement('select');
  city.ariaLabel = '출발 위치';
  const locations = [
    ['서울', 37.57, 126.98],
    ['부산', 35.18, 129.07],
    ['제주', 33.5, 126.53],
    ['뉴욕', 40.71, -74],
    ['시드니', -33.87, 151.2],
  ];
  locations.forEach(([name], i) => city.add(new Option(name, i)));
  const tools = root.querySelector('.tools');
  tools.append(city);
  function selectOrigin() {
    state.yaw = 0;
    seek(0);
  }
  city.onchange = selectOrigin;
  const locate = tool('내 위치에서 출발', (btn) => {
    seek(0);
    btn.disabled = true;
    btn.textContent = '위치 확인 중…';
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (signal.aborted) return;
        locations.push(['내 위치', coords.latitude, coords.longitude]);
        city.add(new Option('내 위치', locations.length - 1, true, true));
        btn.remove();
        selectOrigin();
      },
      () => {
        btn.disabled = false;
        btn.textContent = '위치 확인 실패 · 재시도';
      },
      { timeout: 10000 },
    );
  });
  locate.hidden = !navigator.geolocation;
  const local = new T.Group();
  scene.add(local);
  const horizon = orbit(100);
  horizon.rotation.x = -Math.PI / 2;
  local.add(horizon);
  let catalogue,
    active = false,
    lastView = '';
  const skyButton = tool('지금 하늘', async (btn) => {
    seek(state.p);
    if (!catalogue) {
      btn.disabled = true;
      try {
        const response = await fetch(STARS_URL, { signal });
        catalogue = await response.json();
        if (!response.ok || !Array.isArray(catalogue)) throw Error();
        const field = particles(
          catalogue.length,
          (_, i) => {
            const intensity = clamp((6.5 - catalogue[i][2]) * 0.21, 0.17, 1);
            return [0, 0, 0, new T.Color(0.72, 0.82, 1).multiplyScalar(intensity)];
          },
          0.54,
        );
        field.frustumCulled = false;
        local.add(field);
      } catch {
        catalogue = null;
        btn.textContent = '별 목록 재시도';
        return;
      } finally {
        btn.disabled = false;
      }
    }
    active = !active;
    btn.textContent = active ? '지구로' : '지금 하늘';
    seek(state.p);
    state.yaw = 0;
    state.pitch = active ? 0.48 : 0;
  });
  function returnHome() {
    state.yaw = state.pitch = 0;
    seek(0);
  }
  const back = tool('출발점으로', returnHome);
  root.querySelector('canvas').onclick = () => {
    if (state.p === 1) returnHome();
  };
  return {
    duration: 64,
    wheel: 4600,
    get heavy() {
      return hole.quad.visible;
    },
    get swipe() {
      return !active;
    },
    get hideTrack() {
      return active;
    },
    end: '처음부터',
    update(p, time) {
      const x = p * (levels.length - 1),
        idx = Math.round(x),
        [name, lat, lon] = locations[city.value];
      local.visible = active;
      sky.visible = !active;
      skyButton.hidden = x > 2 && !active;
      if (active) {
        earth.visible = pin.visible = false;
        back.hidden = true;
        layers.forEach((g) => (g.visible = false));
        hole.quad.visible = false;
        const date = new Date(),
          view = city.value + '-' + Math.floor(+date / 60000);
        if (lastView !== view) {
          lastView = view;
          const lst = localTime(date, lon),
            attr = local.children[1].geometry.attributes.position;
          catalogue.forEach(([ra, dec], i) => {
            const [x, y, z] = horizontal(ra, dec, lat, lst);
            attr.setXYZ(i, x * 100, y < 0 ? -5000 : y * 100, z * 100);
          });
          attr.needsUpdate = true;
        }
        camera.position.set(0, 0, 0);
        camera.rotation.set(clamp(state.pitch, 0, Math.PI / 2), state.yaw, 0, 'YXZ');
        const heading = ((Math.round((-state.yaw * 180) / Math.PI) % 360) + 360) % 360;
        info(
          'HYG · 현재 항성 위치',
          name + '의 하늘',
          '드래그로 방향을 바꿔 보세요. 낮에도 지평선 위 별을 표시합니다.',
          ['북', '북동', '동', '남동', '남', '남서', '서', '북서'][Math.round(heading / 45) % 8] +
            ' ' +
            heading +
            '°',
        );
        return;
      }
      camera.rotation.set(0, 0, 0);
      const [title, desc, unit] = levels[idx];
      info(
        '우주 규모 · 축척 조정',
        idx === 0 ? name : idx === 1 && +city.value > 2 ? '출발 지역' : title,
        idx === 0 ? '휠 또는 위로 밀어 멀어집니다. 위치는 기기에서만 사용합니다.' : desc,
        unit,
      );
      city.hidden = locate.hidden = x > 2;
      if (!navigator.geolocation) locate.hidden = true;
      back.hidden = x <= 2;
      const distance = 1 + 0.26 * Math.exp(Math.min(x, 3) * 1.2);
      camera.position.z = 5;
      const fit = Math.min(1, camera.aspect * 1.14);
      const size = (5 / distance) * Math.exp(Math.min(0, 3 - x) * 4) * (1 + (fit - 1) * smooth(x, 1, 2));
      earth.scale.setScalar(size);
      earth.material.transparent = true;
      earth.material.opacity = 1 - smooth(x, 3.25, 3.57);
      earth.visible = x < 3.57;
      earth.rotation.set((lat * Math.PI) / 180, -Math.PI / 2 - (lon * Math.PI) / 180, 0);
      earth.rotateOnWorldAxis(new T.Vector3(0, 1, 0), state.yaw);
      pin.position
        .set(0, 0, 1.005)
        .applyAxisAngle(new T.Vector3(0, 1, 0), state.yaw)
        .multiplyScalar(size);
      pin.scale.setScalar(5 - size);
      pin.visible = x < 2.6;
      sky.rotation.y = state.yaw + time * 0.002;
      root.querySelector('canvas').style.cursor = p === 1 ? 'pointer' : '';
      sky.material.opacity = 0.75 * (1 - smooth(x, 8.5, 10)) + 0.5 * smooth(x, 10.6, 11.4);
      hole.quad.visible = x > 11.9;
      if (hole.quad.visible) {
        const near = smooth(x, 11.9, 13);
        hole.uniforms.alpha.value = smooth(x, 11.9, 12.4);
        hole.uniforms.radius.value = 90 * (8.6 / 90) ** near;
        hole.uniforms.time.value = time;
        hole.uniforms.spin.value = state.yaw;
        hole.uniforms.tilt.value = clamp(0.46 - 0.32 * near + state.pitch, 0.018, 1.54);
        hole.uniforms.screen.value.set(canvas.width, canvas.height);
      }
      for (let i = 3; i <= 10; i++) { // the inward leg is handled below
        const layer = layers[i],
          d = x - i;
        layer.visible = Math.abs(d) < 1.15;
        if (!layer.visible) continue;
        const opacity =
          i === 10
            ? smooth(x, 9.33, 9.94) * (1 - smooth(x, 10.05, 10.5))
            : i <= 5
              ? smooth(d, -0.66, -0.24) * (1 - smooth(d, 0.25, 0.68))
              : 1 - smooth(Math.abs(d), 0.27, 1.1);
        const zoom = i === 10 ? 1 + 2 * (1 - smooth(x, 9.3, 10)) : Math.exp(-clamp(d, -0.65, 1.15) * 2.4);
        layer.scale.setScalar(fit * zoom * (i === 9 ? Math.exp(-smooth(x, 9.4, 10) * 3) : 1));
        layer.rotation.set(i === 6 || i === 7 ? 0.8 : -0.1, state.yaw + time * 0.013, -0.14);
        for (const o of layer.children) {
          o.material.transparent = true;
          o.material.opacity = opacity;
          if (o.isPoints) o.material.size = 0.019 * clamp(zoom, 0.45, 2);
        }
      }
      ball.rim.material.uniforms.alpha.value = ball.rim.material.opacity;
      // Falling inwards: the galaxy swells past the camera until only its
      // crowded centre is left.
      const dive = layers[11];
      dive.visible = x > 10.05 && x < 12.45;
      if (dive.visible) {
        const zoom = Math.exp((x - 11) * 3.3),
          show = smooth(x, 10.05, 10.6) * (1 - smooth(x, 12, 12.45));
        dive.scale.setScalar(fit * zoom);
        dive.rotation.set(0.8, state.yaw + time * 0.013, -0.14);
        for (const o of dive.children) {
          o.material.opacity = show;
          o.material.size = 0.019 * clamp(zoom, 0.45, 2.4);
        }
      }
    },
  };
}
