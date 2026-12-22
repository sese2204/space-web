import * as T from 'three';
import { globe, stars } from './voyage.js';
import { observations } from './observations.js';

const conditions = {
  mercury: [427, 0, '태양에 노출된 낮'],
  venus: [464, 93, '두꺼운 대기 아래'],
  mars: [-63, 0.006, '평균적인 지표 환경'],
};

// Fictional hardware limits, scaled to one short playable trial.
export function build({ item, scene, camera, state, info, tool, seek }) {
  const [temp, pressure, site] = conditions[item.site];
  const planet = globe(7, item.site, false);
  planet.position.set(0, -6.4, -4);
  const lander = new T.Group();
  const metal = new T.MeshStandardMaterial({ color: 0xb2bfd0, metalness: 0.46 });
  const shell = new T.MeshStandardMaterial({ color: 0xe2ad51, metalness: 0.3 });
  const cylinder = (a, b, h, mat, y) => {
    const part = new T.Mesh(new T.CylinderGeometry(a, b, h, 16), mat);
    part.position.y = y;
    lander.add(part);
    return part;
  };
  cylinder(0.47, 0.47, 0.63, shell, 0);
  cylinder(0.52, 0.44, 0.09, metal, 0.35);
  cylinder(0.43, 0.58, 0.17, metal, -0.4);
  cylinder(0.023, 0.03, 0.55, metal, 0.64);
  cylinder(0.4, 0.05, 0.19, metal, 0.95);
  for (let i = 0; i < 4; i++) {
    const r = (i * Math.PI) / 2;
    const leg = cylinder(0.032, 0.041, 0.72, metal, -0.68);
    leg.position.set(0.61 * Math.cos(r), -0.68, 0.61 * Math.sin(r));
    leg.rotation.set(-0.45 * Math.sin(r), 0, 0.45 * Math.cos(r));
  }
  const shield = cylinder(
    0.58,
    0.58,
    0.8,
    new T.MeshStandardMaterial({ color: 0x66d6ff, transparent: true, opacity: 0.35 }),
    0,
  );
  const plate = cylinder(0.65, 0.7, 0.17, metal, -0.51);
  scene.add(stars(), planet, lander);
  camera.position.z = 5;
  let thermal = false,
    reinforced = false;
  function equipment(label, change) {
    const b = tool(label, (btn) => {
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(on));
      change(on);
      seek(0);
      state.playing = true;
    });
    b.setAttribute('aria-pressed', 'false');
  }
  equipment('단열막', (on) => (thermal = on));
  equipment('내압 외피', (on) => (reinforced = on));
  return {
    duration: 16,
    record: () => observations[item.site].find((r) => r.kind === 'photo'),
    update(p) {
      const inside = 20 + (temp - 20) * p * (thermal ? 0.09 : 1);
      const pressureFailure = pressure * p > (reinforced ? 110 : 5);
      const failed = pressureFailure || inside > 80 || inside < -35;
      shield.visible = thermal;
      plate.visible = reinforced;
      shell.emissive.setHex(failed ? 0xce2609 : 0);
      lander.rotation.set(0.18 + state.pitch, p * 3 + state.yaw, failed ? 0.26 : 0);
      lander.position.y = 0.52 - 0.67 * p;
      lander.scale.setScalar(Math.min(1, camera.aspect * 1.18));
      planet.rotation.y = p * 0.19;
      const title = pressureFailure
        ? '외피 파손'
        : failed
          ? '온도 한계 초과'
          : p === 1
            ? '신호 수신 성공'
            : '탐사선 내구 시험';
      info(
        '가상 장비 · 게임용 수치',
        title,
        site + ' · ' + temp + ' °C · 약 ' + pressure + '기압. 장비를 바꾸면 처음부터 시험합니다.',
        failed ? '신호 손실' : '내부 ' + Math.round(inside) + ' °C',
      );
    },
  };
}
