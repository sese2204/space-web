import * as T from 'three';
import { clamp, particles, random, smooth, stars } from './voyage.js';
import { observations } from './observations.js';
import { NOISE_GLSL } from './shaders.js';

// [°C, bar, place, ground, sky at the horizon, sky overhead, haze, sunlight]
const conditions = {
  mercury: [427, 0, '태양에 노출된 낮', 0x8a7a6a, 0x000000, 0x000000, 0, [1, 0.96, 0.88, 4.6]],
  venus: [464, 93, '두꺼운 대기 아래', 0x8f5a26, 0xc9822d, 0x7d4514, 0.075, [1, 0.7, 0.36, 2.2]],
  mars: [-63, 0.006, '평균적인 지표 환경', 0xa3552f, 0xc99668, 0x6f4a35, 0.03, [1, 0.87, 0.74, 3]],
};
const LANDED = 0.24;

function lander() {
  const craft = new T.Group(),
    rng = random(19);
  // Crumpled foil comes from a small random height map.
  const n = 64,
    data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) data.fill(90 + rng() * 165, i * 4, i * 4 + 4);
  const crumple = new T.DataTexture(data, n, n);
  crumple.wrapS = crumple.wrapT = T.RepeatWrapping;
  crumple.magFilter = crumple.minFilter = T.LinearFilter;
  crumple.repeat.set(3, 1.4);
  crumple.needsUpdate = true;
  const metal = new T.MeshStandardMaterial({ color: 0xc3cad4, metalness: 0.55, roughness: 0.42 }),
    dark = new T.MeshStandardMaterial({ color: 0x23272e, metalness: 0.3, roughness: 0.7 }),
    white = new T.MeshStandardMaterial({ color: 0xe9e7e0, roughness: 0.65, side: T.DoubleSide }),
    foil = new T.MeshStandardMaterial({ color: 0xe0a03c, metalness: 0.62, roughness: 0.36, bumpMap: crumple, bumpScale: 2.2, flatShading: true });
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = craft) => {
    const part = new T.Mesh(geo, mat);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  };
  const rod = (a, b, width, mat = metal, parent = craft) => {
    const from = new T.Vector3(...a),
      way = new T.Vector3(...b).sub(from);
    const part = add(new T.CylinderGeometry(width, width, way.length(), 8), mat, 0, 0, 0, parent);
    part.position.copy(from).addScaledVector(way, 0.5);
    part.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), way.normalize());
    return part;
  };
  const hull = new T.Group();
  craft.add(hull);
  add(new T.CylinderGeometry(0.5, 0.54, 0.5, 8), foil, 0, 0.78, 0, hull);
  add(new T.CylinderGeometry(0.56, 0.56, 0.05, 8), dark, 0, 1.055, 0, hull);
  add(new T.CylinderGeometry(0.58, 0.5, 0.07, 8), metal, 0, 0.5, 0, hull);
  // Instruments on the deck.
  add(new T.BoxGeometry(0.2, 0.13, 0.26), white, -0.24, 1.14, 0.16, hull);
  add(new T.CylinderGeometry(0.09, 0.09, 0.16, 20), foil, 0.27, 1.16, 0.2, hull);
  add(new T.SphereGeometry(0.1, 20, 14), metal, 0.02, 1.13, -0.28, hull);
  rod([-0.1, 1.06, -0.1], [-0.1, 1.72, -0.1], 0.018, metal, hull);
  const head = add(new T.BoxGeometry(0.2, 0.1, 0.1), white, -0.1, 1.76, -0.1, hull);
  for (const x of [-0.055, 0.055]) {
    const eye = add(new T.CylinderGeometry(0.03, 0.03, 0.05, 16), dark, x, 0, 0.06, head);
    eye.rotation.x = Math.PI / 2;
  }
  const dish = new T.Group();
  const bowl = Array.from({ length: 14 }, (_, i) => new T.Vector2((i / 13) * 0.36, (i / 13) ** 2 * 0.13));
  add(new T.LatheGeometry(bowl, 40), white, 0, 0, 0, dish);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    rod([Math.cos(a) * 0.3, 0.09, Math.sin(a) * 0.3], [0, 0.3, 0], 0.007, metal, dish);
  }
  add(new T.SphereGeometry(0.028, 12, 10), dark, 0, 0.3, 0, dish);
  dish.position.set(0.2, 1.42, -0.08);
  dish.rotation.set(0.5, 0, -0.55);
  hull.add(dish);
  rod([0.2, 1.06, -0.08], [0.2, 1.42, -0.08], 0.022, metal, hull);
  for (const [x, z] of [[-0.42, -0.24], [0.44, 0.1]]) rod([x, 1.05, z], [x * 1.18, 1.95, z * 1.18], 0.006, metal, hull);
  // Two solar panels unfold after touchdown.
  const wings = [-1, 1].map((side) => {
    const hinge = new T.Group();
    hinge.position.set(side * 0.54, 1.02, 0);
    const cells = document.createElement('canvas');
    cells.width = 256;
    cells.height = 160;
    const ctx = cells.getContext('2d');
    ctx.fillStyle = '#b9c1cc';
    ctx.fillRect(0, 0, 256, 160);
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 5; j++) {
        ctx.fillStyle = ['#12204a', '#152653', '#101c40'][(i * 3 + j) % 3];
        ctx.fillRect(i * 32 + 1.5, j * 32 + 1.5, 29, 29);
      }
    const map = new T.CanvasTexture(cells);
    map.colorSpace = T.SRGBColorSpace;
    const sheet = add(new T.BoxGeometry(0.95, 0.018, 0.62), new T.MeshStandardMaterial({ map, metalness: 0.35, roughness: 0.3 }), side * 0.5, 0, 0, hinge);
    sheet.rotation.y = side < 0 ? Math.PI : 0;
    hull.add(hinge);
    return { hinge, side };
  });
  const lamp = add(new T.SphereGeometry(0.03, 14, 10), new T.MeshBasicMaterial({ color: 0x6dffb0 }), 0, 1.12, 0.42, hull);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4,
      [c, s] = [Math.cos(a), Math.sin(a)];
    rod([c * 0.5, 0.92, s * 0.5], [c * 0.98, 0.07, s * 0.98], 0.028);
    for (const w of [-0.3, 0.3]) rod([Math.cos(a + w) * 0.52, 0.53, Math.sin(a + w) * 0.52], [c * 0.86, 0.28, s * 0.86], 0.014);
    add(new T.CylinderGeometry(0.13, 0.17, 0.05, 20), metal, c * 0.98, 0.03, s * 0.98);
  }
  const nozzle = add(new T.CylinderGeometry(0.09, 0.2, 0.2, 24, 1, true), dark, 0, 0.36, 0);
  nozzle.material.side = T.DoubleSide;
  // Optional equipment.
  const quilt = add(
    new T.CylinderGeometry(0.565, 0.6, 0.56, 8),
    new T.MeshStandardMaterial({ color: 0xf2f4f7, metalness: 0.3, roughness: 0.5, bumpMap: crumple, bumpScale: 1.4, flatShading: true }),
    0, 0.78, 0, hull,
  );
  const vessel = new T.Group();
  add(new T.SphereGeometry(0.66, 48, 32), new T.MeshStandardMaterial({ color: 0x9fa9b8, metalness: 0.72, roughness: 0.34 }), 0, 0.8, 0, vessel).scale.y = 0.62;
  for (const y of [0.68, 0.8, 0.92]) {
    const band = add(new T.TorusGeometry(0.66 * Math.sqrt(1 - ((y - 0.8) / 0.41) ** 2), 0.016, 10, 64), metal, 0, y, 0, vessel);
    band.rotation.x = Math.PI / 2;
  }
  hull.add(vessel);
  return { craft, hull, foil, wings, lamp, quilt, vessel, head };
}

function terrain(site, ground) {
  const geo = new T.PlaneGeometry(90, 90, 180, 180),
    rng = random(site.length * 31),
    grid = Float32Array.from({ length: 4096 }, rng),
    pos = geo.attributes.position,
    tints = [],
    base = new T.Color(ground),
    c = new T.Color();
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j,
      at = (a, b) => grid[(b & 63) * 64 + (a & 63)],
      s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
    return T.MathUtils.lerp(T.MathUtils.lerp(at(i, j), at(i + 1, j), s), T.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), s), t);
  };
  const height = (x, y) => {
    let h = 0, a = 0.5, f = 0.09;
    for (let o = 0; o < 5; o++, a *= 0.48, f *= 2.1) h += a * noise(x * f + 40, y * f + 40);
    const r = Math.hypot(x, y);
    return (h - 0.45) * (0.5 + r * 0.17) * smooth(r, 1.4, 9);
  };
  for (let i = 0; i < pos.count; i++) {
    // Crowd the vertices towards the middle, where the camera is.
    const at = (v) => Math.sign(v) * (Math.abs(v) / 45) ** 2.1 * 45;
    const x = at(pos.getX(i)), y = at(pos.getY(i));
    pos.setXYZ(i, x, y, height(x, y) + 0.05 * (noise(x * 3.1, y * 3.1) - 0.5) * smooth(Math.hypot(x, y), 0.9, 2));
    c.copy(base).multiplyScalar(0.55 + 0.5 * noise(x * 0.7 + 9, y * 0.7) + 0.35 * noise(x * 5, y * 5 + 3));
    tints.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(tints, 3));
  geo.computeVertexNormals();
  const land = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  land.rotation.x = -Math.PI / 2;
  const chip = new T.IcosahedronGeometry(1, 1),
    v = chip.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const k = 0.76 + 0.34 * noise(v.getX(i) * 2.3 + 20, v.getY(i) * 2.3 + v.getZ(i) * 3.1 + 20);
    v.setXYZ(i, v.getX(i) * k, v.getY(i) * k * 0.66, v.getZ(i) * k);
  }
  chip.computeVertexNormals();
  const rocks = new T.InstancedMesh(chip, new T.MeshStandardMaterial({ color: base.clone().multiplyScalar(0.8), roughness: 1, flatShading: true }), 420),
    dummy = new T.Object3D();
  for (let i = 0; i < 420; i++) {
    const a = rng() * Math.PI * 2, r = 1.7 + rng() ** 2 * 26, size = (0.025 + rng() ** 5 * 0.34) * (0.7 + r * 0.05);
    dummy.position.set(Math.cos(a) * r, height(Math.cos(a) * r, -Math.sin(a) * r) + size * 0.15, Math.sin(a) * r);
    dummy.rotation.set(rng() * 0.6, rng() * 6, rng() * 0.6);
    dummy.scale.set(size * (0.8 + rng() * 0.7), size, size * (0.8 + rng() * 0.7));
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  return [land, rocks];
}

function sky(horizon, zenith, sun, airless) {
  const mesh = new T.Mesh(
    new T.SphereGeometry(300, 32, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        low: { value: new T.Color(horizon) }, high: { value: new T.Color(zenith) }, sun: { value: sun },
        time: { value: 0 }, bare: { value: airless ? 1 : 0 },
      },
      vertexShader: 'varying vec3 at; void main(){ at=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 at; uniform vec3 low, high, sun; uniform float time, bare; ${NOISE_GLSL}
        void main(){ vec3 d=normalize(at); float k=pow(clamp(d.y,0.,1.),.5);
          float cloud=fbm(vec3(d.xz/(abs(d.y)+.16)*.9+time*.02,1.));
          vec3 col=mix(low,high,k)*(1.+(cloud-.5)*.5*(1.-bare)*smoothstep(0.,.2,d.y));
          float s=max(0.,dot(d,sun));
          col+=mix(low*(.5*pow(s,8.)+.6*pow(s,60.)),vec3(1.,.95,.86)*(3.*smoothstep(.9988,.9993,s)+.5*pow(s,500.)+.1*pow(s,40.)),bare);
          gl_FragColor=vec4(col,1.); }`,
    }),
  );
  mesh.renderOrder = -5;
  return mesh;
}

// Fictional hardware limits, scaled to one short playable trial.
export function build({ item, scene, camera, light, state, info, tool, seek }) {
  const [temp, pressure, site, ground, low, high, haze, [r, g, b, power]] = conditions[item.site];
  const hot = temp > 0;
  const sun = new T.Vector3(-0.62, item.site === 'mercury' ? 0.42 : 0.5, 0.35).normalize();
  light.color.setRGB(r, g, b);
  light.intensity = power;
  light.position.copy(sun).multiplyScalar(60);
  const ambient = scene.children.find((o) => o.isHemisphereLight);
  ambient.color.set(haze ? low : 0x8b93a6);
  ambient.groundColor.set(ground);
  ambient.intensity = haze ? 1.35 : 0.42;
  if (haze) scene.fog = new T.FogExp2(new T.Color(low).multiplyScalar(0.96), haze);
  const dome = sky(low, high, sun, !haze);
  const probe = lander();
  scene.add(dome, probe.craft, ...terrain(item.site, ground));
  if (!haze) scene.add(stars());
  // A soft blob stands in for a cast shadow.
  const shade = new T.Mesh(
    new T.PlaneGeometry(5, 5),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { power: { value: 0 } },
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 p; uniform float power; void main(){ gl_FragColor=vec4(0.,0.,0.,power*exp(-dot(p,p)*1.15)); }',
    }),
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.022;
  const flame = new T.Mesh(
    new T.CylinderGeometry(0.15, 0.3, 1.5, 32, 1, true).translate(0, -0.75, 0),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec3 n, v; varying float down; void main(){ n=normalize(normalMatrix*normal); vec4 at=modelViewMatrix*vec4(position,1.);
        v=normalize(-at.xyz); down=-position.y/1.5; gl_Position=projectionMatrix*at; }`,
      fragmentShader: `varying vec3 n, v; varying float down; uniform float time;
        void main(){ float thick=pow(abs(dot(normalize(n),normalize(v))),1.6);
          float shock=.75+.25*sin(down*34.-time*30.);
          float fade=pow(1.-down,2.2);
          gl_FragColor=vec4(mix(vec3(1.,.55,.25),vec3(.75,.87,1.),fade)*thick*fade*shock*.95,1.); }`,
    }),
  );
  flame.position.y = 0.3;
  probe.craft.add(flame);
  const dust = particles(700, (q) => {
    const a = q() * Math.PI * 2;
    return [Math.cos(a), q(), Math.sin(a), ground];
  }, 0.16, 0.5);
  const grains = dust.geometry.attributes.position,
    seeds = grains.array.slice();
  dust.material.blending = T.NormalBlending;
  const sparks = particles(260, (q) => [q() - 0.5, q(), q() - 0.5, q() > 0.4 ? 0xffc266 : 0xff6a2a], 0.05);
  const cinders = sparks.geometry.attributes.position,
    aims = cinders.array.slice();
  scene.add(shade, dust, sparks);

  let thermal = false,
    reinforced = false,
    clock = 0;
  function equipment(label, change) {
    const button = tool(label, (btn) => {
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(on));
      change(on);
      seek(0);
      state.playing = true;
    });
    button.setAttribute('aria-pressed', 'false');
  }
  equipment('단열막', (on) => (thermal = on));
  equipment('내압 외피', (on) => (reinforced = on));

  // Every reading is a function of time, so the bar can be dragged both ways.
  const reading = (t) => ({ inside: 20 + (temp - 20) * t * (thermal ? 0.09 : 1), load: pressure * t });
  const crushed = (x) => x.load > (reinforced ? 110 : 5),
    beyond = (x) => x.inside > 80 || x.inside < -35;
  function failure() {
    for (let t = 0; t <= 1.0001; t += 0.005) {
      const x = reading(t);
      if (crushed(x) || beyond(x)) return { t, crush: crushed(x) };
    }
  }
  const cold = new T.Color(0xdcecff),
    gold = probe.foil.color.clone();
  return {
    duration: 22,
    animating: true,
    record: () => observations[item.site].find((entry) => entry.kind === 'photo'),
    update(p, time, dt) {
      clock += dt;
      dome.material.uniforms.time.value = clock;
      const t = clamp((p - LANDED) / (1 - LANDED)),
        end = failure(),
        failed = end && t >= end.t,
        since = failed ? (t - end.t) * 18 : 0;
      const { inside } = reading(failed ? end.t : t);
      const fall = 1 - clamp(p / LANDED);
      probe.craft.position.y = 7.5 * fall ** 1.7;
      probe.craft.rotation.set(0.05 * Math.sin(clock * 1.7) * fall, 0.35, 0.05 * Math.sin(clock * 2.3) * fall);
      const thrust = fall > 0 ? 1 : 0;
      flame.visible = !!thrust;
      flame.material.uniforms.time.value = clock;
      flame.scale.set(1, 0.7 + 0.25 * Math.sin(clock * 61) + 0.2 * Math.sin(clock * 37), 1);
      shade.material.uniforms.power.value = 0.62 * (1 - fall) ** 3;
      // Dust races outwards below the engine, then settles.
      const blow = smooth(p, LANDED * 0.62, LANDED) * (1 - smooth(p, LANDED + 0.02, LANDED + 0.16));
      dust.visible = blow > 0.01;
      dust.material.opacity = blow * 0.5;
      if (dust.visible) {
        const spread = 0.6 + smooth(p, LANDED * 0.6, LANDED + 0.16) * 5;
        for (let i = 0; i < grains.count; i++) {
          const k = 0.35 + seeds[i * 3 + 1];
          grains.setXYZ(i, seeds[i * 3] * spread * k, 0.05 + seeds[i * 3 + 1] * 0.5 * spread * 0.35 * (i % 3) / 2, seeds[i * 3 + 2] * spread * k);
        }
        grains.needsUpdate = true;
      }
      const open = smooth(p, LANDED + 0.02, LANDED + 0.12);
      for (const { hinge, side } of probe.wings) hinge.rotation.z = side * (1 - open) * -1.5 + (failed ? side * -0.5 * smooth(since, 0, 1.5) : 0);
      probe.head.rotation.y = open * Math.sin(clock * 0.6) * 0.9 * (failed ? 0 : 1);
      probe.quilt.visible = thermal && !reinforced;
      probe.vessel.visible = reinforced;
      probe.vessel.children[0].material.color.set(thermal ? 0xf0f2f5 : 0x9fa9b8);
      const crush = failed && end.crush ? smooth(since, 0, 0.5) : 0;
      probe.hull.scale.set(1 - 0.2 * crush, 1 - 0.42 * crush, 1 - 0.14 * crush);
      probe.hull.position.y = crush * 0.22;
      probe.hull.rotation.z = crush * 0.2;
      const stress = clamp((hot ? inside - 40 : -inside - 5) / 40);
      probe.foil.emissive.setRGB(0.85, 0.16, 0.02).multiplyScalar(hot ? stress * (failed ? 0.9 : 0.5) : 0);
      probe.foil.color.copy(gold).lerp(cold, hot ? 0 : stress * 0.75);
      const blink = failed ? 0 : 0.35 + 0.65 * (Math.sin(clock * 5) > 0.2);
      probe.lamp.material.color.setRGB(...(stress > 0.45 ? [1, 0.3, 0.12] : [0.4, 1, 0.68])).multiplyScalar(blink);
      sparks.visible = !!failed && since < 3.2 && (hot || end.crush);
      if (sparks.visible) {
        for (let i = 0; i < cinders.count; i++) {
          const s = Math.max(0, since - (i % 9) * 0.09);
          cinders.setXYZ(i, aims[i * 3] * 3.4 * s, Math.max(0.02, 0.9 + aims[i * 3 + 1] * 2.6 * s - 1.7 * s * s), aims[i * 3 + 2] * 3.4 * s);
        }
        cinders.needsUpdate = true;
        sparks.material.opacity = 1 - since / 3.2;
      }

      const narrow = Math.max(1, 0.95 / camera.aspect),
        turn = state.yaw * -1 + 0.35 + p * 0.55,
        up = clamp(0.17 + state.pitch, 0.02, 1.35),
        far = 4.7 * narrow;
      const shake = failed && since < 0.7 ? (0.7 - since) * 0.05 : blow * 0.012;
      camera.position.set(
        Math.sin(turn) * Math.cos(up) * far + Math.sin(clock * 53) * shake,
        0.55 + Math.sin(up) * far + Math.sin(clock * 47) * shake,
        Math.cos(turn) * Math.cos(up) * far,
      );
      camera.lookAt(0, 0.92 + probe.craft.position.y * 0.8, 0);
      info(
        '가상 장비 · 게임용 수치',
        p < LANDED ? '착륙 중' : failed ? (end.crush ? '외피 파손' : hot ? '과열로 멈췄습니다' : '얼어붙었습니다') : p === 1 ? '신호 수신 성공' : '버티는 중',
        failed
          ? (end.crush ? '기압을 견디지 못했습니다. ' : '내부 온도가 한계를 벗어났습니다. ') + '장비를 바꿔 다시 시도해 보세요.'
          : p === 1 ? '이 장비 조합으로 끝까지 버텼습니다.'
            : site + ' · ' + temp + ' °C · 약 ' + pressure + '기압. 아래에서 장비를 골라 끝까지 버텨 보세요.',
        failed ? '신호 손실' : '내부 ' + Math.round(inside) + ' °C',
      );
    },
  };
}
