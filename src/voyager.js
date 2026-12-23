import * as T from 'three';
import { stars, globe, smooth } from './voyage.js';
import { spacecraft } from './spacecraft.js';
import { paleDot } from './pale-dot.js';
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
    '태양풍이 만든 거품의 경계를 지났습니다. 마지막 지구 사진을 다시 열어 보세요.',
    fieldNotes.dot,
  ],
];

export async function build({ scene, camera, canvas, state, info, tool, signal, seek }) {
  const probe = await spacecraft('voyager', signal);
  const bounds = new T.Box3().setFromObject(probe);
  const factor = 3.5 / bounds.getSize(new T.Vector3()).length();
  probe.position.sub(bounds.getCenter(new T.Vector3()));
  const craft = new T.Group();
  craft.add(probe);
  craft.scale.setScalar(factor);
  const sky = stars();
  scene.add(craft, sky);
  const planets = ['earth', 'jupiter', 'saturn'].map((name) => globe(3, name));
  scene.add(...planets);
  const ring = new T.Mesh(
    new T.RingGeometry(3.7, 6.6, 128),
    new T.MeshBasicMaterial({
      color: 0xc7ae8a,
      transparent: true,
      opacity: 0.72,
      side: T.DoubleSide,
    }),
  );
  ring.rotation.set(1.35, 0, 0.17);
  planets[2].add(ring);
  camera.position.z = 5;
  const portrait = paleDot();
  scene.add(portrait.quad);
  let stage = 0;
  tool('이전', () => seek((stage - 1) / 4));
  tool('다음', () => seek((stage + 1) / 4));
  return {
    duration: 66,
    record: () => events[stage][3],
    update(p) {
      const x = p * 4;
      stage = Math.round(x);
      const [year, title, desc] = events[stage];
      const fit = Math.min(camera.aspect, 1);
      // The journey pauses around 1990: the probe turns back, everything goes
      // dark and silent, and one point of light becomes the photograph.
      const look = smooth(p, 0.625, 0.69),
        reveal = Math.min(1, Math.max(0, (p - 0.665) / 0.17)),
        leave = 1 - smooth(p, 0.885, 0.93);
      state.hush = look * leave;
      portrait.update(reveal, leave, canvas);
      craft.position.set((0.68 - 0.68 * look * leave) * fit, 0.05, 1 - 7 * look * leave);
      craft.scale.setScalar(factor * fit * 1.3);
      craft.rotation.set(0.43 + state.pitch, 1.2 + p * 3.4 + state.yaw + look * Math.PI, -0.35);
      sky.rotation.y = p * 0.43;
      planets.forEach((planet, i) => {
        const d = x - i;
        planet.visible = Math.abs(d) < 0.66;
        if (!planet.visible) return;
        planet.position.set(-3.2 * fit - d * 6, -0.64, -4);
        planet.scale.setScalar((1 - smooth(Math.abs(d), 0.21, 0.66)) * fit);
        planet.rotation.y = x;
      });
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
      else info('VOYAGER 1 · 경로 재구성', title, desc, year);
    },
  };
}
