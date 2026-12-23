import * as T from 'three';
import { stars, globe, smooth } from './voyage.js';

import { mainland } from './data/korea.js';

function outline() {
  const pts = mainland.map(([lon, lat]) => {
    const x = ((lon - 127.8) * 89) / 3389.5,
      y = ((lat - 36.3) * 111) / 3389.5;
    return new T.Vector3(x, y, Math.sqrt(1 - x * x - y * y) + 0.0015);
  });
  return new T.LineLoop(
    new T.BufferGeometry().setFromPoints(pts),
    new T.LineBasicMaterial({ color: 0x91edff }),
  );
}

// A black disk alone is invisible against space. The rim marks the horizon.
function horizonGlow() {
  const glow = new T.Mesh(
    new T.PlaneGeometry(5, 5),
    new T.ShaderMaterial({
      uniforms: { strength: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader:
        'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; uniform float strength;
        void main(){ float d=length(p)-1.; if(d<-.06) discard;
          float v=exp(-abs(d)*26.)+.34*exp(-max(0.,d)*4.5)*(1.-smoothstep(1.,1.45,d));
          gl_FragColor=vec4(mix(vec3(1.,.5,.18),vec3(1.,.9,.68),exp(-abs(d)*12.)),v*strength); }`,
    }),
  );
  glow.renderOrder = 2;
  return glow;
}
function blackHole() {
  const hole = new T.Mesh(new T.CircleGeometry(1, 96), new T.MeshBasicMaterial({ color: 0 }));
  hole.add(horizonGlow());
  return hole;
}

const bodies = [
  ['지구', 12742, 'earth'],
  ['목성', 139820, 'jupiter'],
  ['태양', 1392700, 'sun'],
  ['블랙홀', 24000000, null],
  ['베텔게우스', 1392700 * 700, 'sun'],
];

export function build({ state, info, scene, camera, tool, seek }) {
  const backdrop = stars();
  scene.add(backdrop);
  camera.position.z = 5;
  const spheres = bodies.map(([, diameter, name], i) => {
    const sphere = name ? globe(1, name) : blackHole();
    if (i === 4) sphere.material.color.set(0xff7744);
    scene.add(sphere);
    return sphere;
  });
  // Beside Betelgeuse the horizon is a few pixels wide, so show it enlarged.
  const lens = new T.Group(),
    zoomed = blackHole(),
    leader = new T.Line(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.55 }),
    );
  lens.add(zoomed, leader);
  scene.add(lens);
  const mountains = new T.Group(),
    mars = globe(1, 'mars'),
    line = outline();
  const high = new T.Mesh(
    new T.CylinderGeometry(0.13, 1.04, 2.19, 32),
    new T.MeshStandardMaterial({ color: 0xd47447 }),
  );
  const low = new T.Mesh(new T.ConeGeometry(0.58, 0.8849, 9), new T.MeshStandardMaterial({ color: 0xb9e4ff }));
  high.position.set(0.77, 0.095, 0);
  low.position.set(-1.19, -0.55755, 0);
  mountains.add(high, low);
  scene.add(mountains, mars, line);
  tool('지름 비교', () => seek(0));
  tool('산 높이', () => seek(0.8));
  tool('화성 위 한국', () => seek(1));
  return {
    duration: 42,
    update(p) {
      const x = p * 5,
        k = Math.round(x),
        fit = Math.min(1, camera.aspect);
      mountains.visible = k === 4;
      mars.visible = line.visible = k === 5;
      backdrop.rotation.y = state.yaw;
      for (const obj of spheres) obj.visible = false;
      lens.visible = k === 3;
      if (k === 4) {
        mountains.scale.setScalar(fit);
        mountains.rotation.y = state.yaw;
        info(
          '높이만 같은 축척 · 폭은 연출',
          '에베레스트와 올림푸스산',
          '지구 해수면 위 8.85 km와 화성 기준면 위 약 21.9 km를 비교합니다.',
          '약 2.5배',
        );
        return;
      }
      if (k === 5) {
        const radius = 5 / (1 + 0.24 / fit);
        mars.scale.setScalar(radius);
        mars.rotation.set(-0.15, -0.34 + state.yaw, 0);
        line.scale.setScalar(radius);
        info(
          '대한민국 본토 · 근사 윤곽',
          '화성 위의 한국',
          '드래그해 화성 지표를 움직이고 푸른 윤곽과 지형을 비교하세요.',
          '화성 반지름 3,390 km',
        );
        return;
      }
      const [left, d1] = bodies[k],
        [right, d2] = bodies[k + 1];
      const big = spheres[k + 1],
        small = spheres[k];
      const size = fit * (1.28 + 0.17 * smooth(x, k - 0.5, k + 0.5));
      big.visible = small.visible = true;
      big.scale.setScalar(size);
      small.scale.setScalar((size * d1) / d2);
      if (k === 3) {
        const r = (size * d1) / d2;
        zoomed.scale.setScalar(0.24 * fit);
        zoomed.position.set(-1.54 * fit, 0.82 * fit, 0);
        leader.geometry.setFromPoints([
          new T.Vector3(-1.54 * fit, r * 2.4, 0),
          new T.Vector3(-1.54 * fit, 0.5 * fit, 0),
        ]);
      }
      big.position.x = 0.4 * fit;
      small.position.x = -1.54 * fit;
      big.rotation.y = big === spheres[3] ? 0 : state.yaw + x * 0.35;
      small.rotation.y = small === spheres[3] ? 0 : state.yaw + x * 0.35;
      const note =
        k === 3
          ? '왼쪽 작은 점이 같은 축척의 블랙홀입니다. 위의 고리는 확대한 모습입니다.'
          : k >= 2
          ? '블랙홀은 태양 질량 400만 배인 비회전 모형의 지평선 기준입니다.'
          : '왼쪽 ' + left + '의 지름은 ' + d1.toLocaleString('ko-KR') + ' km입니다.';
      info('지름 비교 · 동일 축척', left + ' · ' + right, note, '약 ' + (d2 / d1).toFixed(1) + '배');
    },
  };
}
