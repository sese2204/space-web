import * as T from 'three';
import { clamp, smooth } from './voyage.js';
import { STARS_URL } from './config.js';
import { spacecraft } from './spacecraft.js';
import { paleDot } from './pale-dot.js';
import { caption, createFlow, createHeavens, direction, flare, flyBy, world } from './lightride.js';
import { fieldNotes } from './field-notes.js';
import { observations } from './observations.js';

const events = [
  [
    '1977',
    '지구를 뒤로하고',
    '발사 13일 뒤, 초승달 모양의 지구와 달을 한 장에 담았습니다.',
    fieldNotes.departure,
  ],
  [
    '1979',
    '목성에 접근',
    '소용돌이치는 대적점을 지나 목성의 중력으로 비행 방향을 바꿉니다.',
    observations.jupiter[0],
  ],
  ['1980', '토성 곁을 지나', '고리 옆의 두 위성 테티스와 디오네를 촬영했습니다.', fieldNotes.flyby],
  [
    '1990',
    '창백한 푸른 점',
    '카메라를 끄기 전, 태양계 안쪽으로 돌아본 시야에 지구가 걸렸습니다.',
    fieldNotes.dot,
  ],
  [
    '2012',
    '성간 공간으로',
    '태양풍 거품의 경계를 지났습니다. 눈에 보이지 않는 경계를 빛으로 나타냈습니다.',
    fieldNotes.dot,
  ],
];

// Where each step of the journey starts. The last two only make sense in motion.
const STOPS = [0, 0.25, 0.5, 0.64, 0.9];
// Between the planets there is only distance: [from, to, days since launch at
// each end, where to]. The dates in between are filled in evenly.
const CRUISES = [
  [0.07, 0.18, 13, 480, '목성으로 가는 길입니다. 둘레에는 별뿐입니다.'],
  [0.33, 0.43, 600, 1140, '목성이 휘어 준 길을 따라 토성으로 갑니다.'],
  [0.6, 0.685, 1165, 4545, '더 만날 행성은 없습니다. 바깥으로만 나아갑니다.'],
];
const LAUNCH = Date.UTC(1977, 8, 5), DAY = 864e5;
const DURATION = 66, HURRY = 1.1; // how much faster the empty stretches pass
const cruiseAt = (p) => CRUISES.find(([from, to]) => p >= from && p < to);
const PHOTO_END = 0.9075; // the photograph has faded halfway
const BUBBLE = 100;
// The two moons of the 1980 photograph: orbit and radius in radii of Saturn, and
// where along the orbit (radians) both can be seen beside the ring.
const MOONS = [['테티스', 4.89, 0.0088, 0.79], ['디오네', 6.26, 0.0093, 1.26]];
const MOON_SCALE = 6; // at their true size they would pass for two of the stars
// Towards the sun, seen from the camera: beyond Earth at departure, then behind us.
const SUN_AHEAD = new T.Vector3(0.74, 0.27, -0.56).normalize(),
  SUN_BEHIND = new T.Vector3(-5, 3, 3).normalize();
// Voyager 1 flies towards Ophiuchus, so the sun lies in the opposite direction.
const HEADING = direction(17.2, 12);

// The edge of the solar wind as a thin shell, brightest where it is seen edge-on.
function bubble() {
  const uniforms = { power: { value: 0 } };
  const mesh = new T.Mesh(
    new T.SphereGeometry(BUBBLE, 96, 64),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec3 n, v; varying vec3 at;
        void main(){ at=normalize(position); n=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); v=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 n, v; varying vec3 at; uniform float power;
        void main(){
          float edge=1.-abs(dot(normalize(n),normalize(v)));
          float ripple=.8+.2*sin(at.x*9.+sin(at.y*7.)*2.+at.z*5.);
          float veil=.035+.75*pow(edge,5.);
          gl_FragColor=vec4(mix(vec3(.2,.42,.95),vec3(.62,.86,1.),pow(edge,6.))*veil*ripple*power*smoothstep(0.,14.,length(v)),1.);
        }`,
    }),
  );
  return { mesh, uniforms };
}

export async function build({ scene, camera, canvas, light, state, info, tool, signal, seek, renderer }) {
  const [probe, catalogue] = await Promise.all([
    spacecraft('voyager', signal),
    fetch(STARS_URL, { signal }).then((response) => response.json()),
  ]);
  const bounds = new T.Box3().setFromObject(probe);
  const factor = 3.5 / bounds.getSize(new T.Vector3()).length();
  probe.position.sub(bounds.getCenter(new T.Vector3()));
  const craft = new T.Group();
  craft.add(probe);
  craft.scale.setScalar(factor);
  // Reaches the probe but no planet, so it stays readable against the sun.
  const fill = new T.PointLight(0xdbe8ff, 0, 5.5, 1);
  const unit = { value: 1 },
    sun = SUN_AHEAD.clone();
  const heavens = createHeavens(renderer, catalogue, unit),
    flow = createFlow(unit),
    shell = bubble(),
    home = flare('#ffe2b0', 0.2);
  const [earth, moon, jupiter, saturn] = ['earth', 'moon', 'jupiter', 'saturn'].map((id) => world(id, sun));
  moon.group.rotation.y = -Math.PI / 2;
  moon.mesh.material.color.setScalar(1.6);
  jupiter.group.rotation.set(-0.14, 0, 0.05);
  saturn.group.rotation.set(0.32, 0, -0.1);
  const saturnRadius = saturn.mesh.geometry.parameters.radius;
  const companions = MOONS.map(([label, orbit, size, angle], i) => {
    const ball = new T.Mesh(new T.SphereGeometry(size * MOON_SCALE * saturnRadius, 32, 24), new T.MeshStandardMaterial({ color: 0xfffaf0, roughness: 1 })),
      mark = caption(label);
    mark.center.y = i ? -0.05 : 1.05; // one name above, one below, so they never meet
    ball.position.set(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(orbit * saturnRadius);
    saturn.body.add(ball); // tilted like the ring, whose plane they share
    scene.add(mark);
    return { ball, mark };
  });
  camera.position.z = 5;
  camera.near = 0.1;
  camera.updateProjectionMatrix();
  const portrait = paleDot();
  scene.add(
    craft, fill, heavens.group, flow, shell.mesh, home.mesh,
    earth.group, moon.group, jupiter.group, saturn.group, portrait.quad,
  );
  const ambient = scene.children.find((o) => o.isHemisphereLight);
  let stage = 0,
    clock = 0,
    outward;
  function visit(next) {
    if (next >= STOPS.length) return seek(1);
    seek(STOPS[Math.max(0, next)]);
    state.playing = next > 2;
  }
  tool('이전', () => visit(stage - 1));
  tool('다음', () => visit(stage + 1));

  function planets(x, fit) {
    // Earth and the moon shrink together into one picture, as in the 1977 photograph.
    const gone = x / 0.56,
      away = 0.6 * gone + 640 * gone ** 3.2;
    earth.group.visible = moon.group.visible = gone < 1;
    earth.group.position.set(-3.1 * fit, -0.7, -4.4 - away);
    moon.group.position.set(1.5 * fit, 3, -12 - away);
    earth.group.scale.setScalar(3 * fit);
    moon.group.scale.setScalar(0.82 * fit);
    flyBy(jupiter.group, clamp(x - 0.5), [-3.3 * fit, -0.3, -4.8], [-7 * fit, 0.6, 12], 640);
    flyBy(saturn.group, clamp(x - 1.5), [-3.6 * fit, 0.1, -9.5], [-9 * fit, -4.5, 17], 640);
    jupiter.group.scale.setScalar(3.1 * fit);
    saturn.group.scale.setScalar(2.9 * fit);
    earth.mesh.rotation.y = 1.2 + clock * 0.012;
    earth.clouds.rotation.y = 1.2 + clock * 0.015;
    // The Great Red Spot comes round as the probe passes closest.
    jupiter.mesh.rotation.y = (x - 1) * 1.3 - 0.3 + clock * 0.006;
    saturn.mesh.rotation.y = clock * 0.03;
  }

  function moons(p) {
    const shown = smooth(p, 0.43, 0.45) * (1 - smooth(p, 0.575, 0.595));
    saturn.group.updateMatrixWorld();
    for (const { ball, mark } of companions) {
      ball.getWorldPosition(mark.position);
      mark.material.opacity = shown;
      mark.visible = shown > 0 && mark.position.z < 0;
    }
  }

  // Leaving the bubble: the sun falls away until its whole realm is in view.
  function crossing(p, fit) {
    const k = clamp((p - 0.885) / 0.115),
      shown = smooth(p, 0.89, 0.93),
      distance = 46 + (300 * k ** 1.5) / fit ** 0.75; // a narrow screen steps further back
    shell.mesh.visible = home.mesh.visible = shown > 0;
    shell.mesh.position.set(0, 0, 5 - distance);
    shell.mesh.rotation.y = clock * 0.02;
    shell.uniforms.power.value = shown;
    home.mesh.position.set(0, 0, 5 - distance);
    home.uniforms.size.value = 0.09 + 8 / distance;
    home.uniforms.power.value = shown;
  }

  return {
    get duration() {
      const hurry = CRUISES.reduce((sum, [from, to]) => sum + smooth(state.p, from - 0.02, from + 0.01) * (1 - smooth(state.p, to - 0.01, to + 0.02)), 0);
      return DURATION / (1 + HURRY * hurry);
    },
    living: true,
    dispose: () => heavens.dispose(),
    record: () => events[stage][3],
    update(p, time, dt) {
      const x = p * 4;
      clock += dt;
      stage = p >= PHOTO_END ? 4 : Math.min(3, Math.round(x));
      const [year, title, desc] = events[stage];
      const fit = Math.min(camera.aspect, 1), cruise = cruiseAt(p);
      // The journey pauses around 1990: the probe turns back, everything goes
      // dark and silent, and one point of light becomes the photograph.
      const look = smooth(p, 0.625, 0.69),
        reveal = Math.min(1, Math.max(0, (p - 0.665) / 0.17)),
        leave = 1 - smooth(p, 0.885, 0.93);
      state.hush = look * leave;
      portrait.update(reveal, leave, canvas);
      const past = 1 - leave;
      craft.position.set((0.68 - 0.68 * look * leave + 0.55 * past) * fit, 0.05 - 0.5 * past, 1 - 7 * look * leave);
      craft.scale.setScalar(factor * fit * 1.3);
      craft.rotation.set(0.43 + state.pitch, 1.2 + p * 3.4 + state.yaw + look * Math.PI, -0.35);

      unit.value = canvas.height / 900;
      const back = p > 0.8; // turned round while the photograph hides the sky
      if (outward !== !back) {
        outward = !back;
        heavens.face(back ? HEADING.clone().negate() : HEADING);
      }
      flow.material.uniforms.travel.value = (back ? -1 : 1) * p * 1500;
      flow.material.uniforms.power.value = 0.55 * smooth(p, 0.03, 0.12) * (1 - 0.6 * past);
      sun.copy(SUN_AHEAD).lerp(SUN_BEHIND, smooth(x, 0.4, 0.62));
      if (back) sun.set(0.1, 0.2, -1);
      sun.normalize();
      light.position.copy(sun).multiplyScalar(100);
      const backlit = Math.max(0, -sun.z);
      fill.position.set(1.6 * fit, 1.6, 4.2);
      fill.intensity = 16 * backlit;
      light.intensity = 3 + 4 * backlit; // a crescent shows only grazing light
      ambient.intensity = 0.47 - 0.4 * backlit;
      planets(x, fit);
      moons(p);
      crossing(p, fit);
      if (reveal > 0.12 && leave > 0.5)
        info(
          reveal > 0.55 ? '실제 사진 · NASA/JPL-Caltech' : 'VOYAGER 1 · 1990. 2. 14.',
          reveal > 0.55 ? title : '마지막으로 돌아보다',
          reveal > 0.86
            ? '원 안의 점이 지구입니다. 지금까지 살았던 모든 사람이 저 안에 있었습니다.'
            : reveal > 0.55
              ? '카메라에 스며든 햇빛 줄기 사이로 점 하나가 걸렸습니다.'
              : '약 60억 km 밖에서, 카메라를 끄기 직전이었습니다.',
          year,
        );
      else if (cruise) {
        const [from, to, first, last, text] = cruise,
          days = Math.round(first + ((last - first) * (p - from)) / (to - from)), date = new Date(LAUNCH + days * DAY);
        info('VOYAGER 1 · 경로와 중간 날짜는 재구성', date.getUTCFullYear() + '년 ' + (date.getUTCMonth() + 1) + '월', text, '발사 ' + days.toLocaleString('ko-KR') + '일째');
      } else info('VOYAGER 1 · ' + (stage === 2 ? '경로와 위성의 위치 · 크기는 연출' : '경로 재구성'), title, desc, year);
    },
  };
}
