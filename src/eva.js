import * as T from 'three';
import { globe, stars } from './voyage.js';
import { TEX } from './config.js';
import { spacecraft } from './spacecraft.js';
import { crew } from './explore.js';

function station() {
  const iss = new T.Group();
  const panel = document.createElement('canvas');
  panel.width = 192;
  panel.height = 768;
  const ctx = panel.getContext('2d');
  ctx.fillStyle = '#cc9655';
  ctx.fillRect(0, 0, 192, 768);
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 48; j++) {
      ctx.fillStyle = (i + j) % 3 === 0 ? '#233865' : '#19254a';
      ctx.fillRect(12 * i + 1, 16 * j + 1, 11, 15);
    }
  const texture = new T.CanvasTexture(panel);
  texture.colorSpace = T.SRGBColorSpace;
  const solar = new T.MeshStandardMaterial({ map: texture, roughness: 0.38, metalness: 0.18 });
  const metal = new T.MeshStandardMaterial({ color: 0xdad7d0, metalness: 0.2, roughness: 0.46 });
  const trim = new T.MeshStandardMaterial({ color: 0x51637c });
  function part(shape, mat, x, y, z) {
    const obj = new T.Mesh(shape, mat);
    obj.position.set(x, y, z);
    iss.add(obj);
    return obj;
  }
  const box = (w, h, d, mat, ...pos) => part(new T.BoxGeometry(w, h, d), mat, ...pos);
  for (const y of [-0.3, 0.3]) box(28, 0.09, 0.1, metal, 0, y, 0);
  for (let i = -14; i < 14; i++)
    box(0.06, 1.2, 0.06, metal, i + 0.5, 0, 0).rotation.z = (i % 2 ? 1 : -1) * 1.03;
  for (const x of [-12, -8, 8, 12]) {
    box(0.09, 14, 0.1, metal, x, 0, 0);
    for (const side of [-1, 1]) {
      for (const d of [-1, 1]) box(1.42, 6, 0.08, solar, x + d * 0.81, side * 3.7, 0).rotation.y = -0.23;
      box(3.28, 0.1, 0.12, metal, x, side * 6.72, 0);
    }
  }
  for (const x of [-4.6, -2.4, 0, 2.4, 4.6]) {
    part(new T.CylinderGeometry(0.88, 0.88, 2.12, 32), metal, x, 0, 0).rotation.z = Math.PI / 2;
    for (const side of [-1, 1])
      part(new T.CylinderGeometry(0.91, 0.91, 0.12, 32), trim, x + side * 0.92, 0, 0).rotation.z = Math.PI / 2;
    box(1.6, 0.038, 0.04, metal, x, 0.44, 0.85);
  }
  for (const y of [-1.65, 1.65]) {
    part(new T.CylinderGeometry(0.69, 0.69, 2.1, 32), metal, 0, y, 0);
    part(new T.CylinderGeometry(0.74, 0.74, 0.24, 32), trim, 0, y * 1.61, 0);
  }
  part(new T.CylinderGeometry(0.58, 0.82, 1.2, 12), trim, 0, 0, 1.1).rotation.x = Math.PI / 2;
  return iss;
}

export function build({ scene, camera, light, info, tool, state, signal, root }) {
  const earth = globe(90, 'earth'),
    iss = station(),
    star = stars();
  const clouds = new T.Mesh(
    new T.SphereGeometry(90.3, 96, 64),
    new T.MeshBasicMaterial({
      map: new T.TextureLoader().load(TEX + 'earth_clouds_1024.png'),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  earth.add(clouds);
  earth.position.set(0, -86, -47);
  iss.rotation.z = 0.19;
  light.position.set(-4, 3, 4);
  scene.add(star, earth, iss);
  const model = new T.Group();
  scene.add(model);
  spacecraft('iss', signal)
    .then((object) => {
      model.add(object);
      model.scale.setScalar(0.24);
      model.rotation.set(0.15, -0.26, 0.18);
      model.position.set(0, 0, -4.8);
      iss.visible = false;
    })
    .catch((error) => {
      if (!signal.aborted) console.warn('ISS', error);
    });
  const anchor = new T.Vector3(-2, -0.4, 0.9),
    position = new T.Vector3(1.5, 0.2, 11);
  const velocity = new T.Vector3(-0.12, 0.025, 0.04),
    keys = new Set();
  const cable = new T.Line(
    new T.BufferGeometry().setFromPoints(Array.from({ length: 27 }, () => new T.Vector3())),
    new T.LineBasicMaterial({ color: 0xffcf75 }),
  );
  cable.frustumCulled = false;
  scene.add(cable);
  root.querySelector('.voyage').classList.add('helmet');
  const deck = root.querySelector('.tools');
  function thrustKey(key) {
    if (!['a', 'w', 's', 'd'].includes(key) || document.querySelector('.viewer[open]')) return;
    keys.add(key);
    if (state.p === 1) state.p = 0;
    state.playing = true;
  }
  for (const [key, arrow, name] of [
    ['a', '←', '왼쪽'],
    ['w', '↑', '전진'],
    ['s', '↓', '후진'],
    ['d', '→', '오른쪽'],
  ]) {
    const btn = tool(arrow, () => {});
    btn.ariaLabel = name;
    btn.onpointerdown = (e) => {
      thrustKey(key);
      btn.setPointerCapture(e.pointerId);
    };
    btn.onlostpointercapture = () => keys.delete(key);
  }
  deck.classList.add('thrusters');
  tool('정지', () => velocity.setScalar(0));
  tool('복귀', () => {
    position.set(1.5, 0.2, 11);
    velocity.setScalar(0);
    state.yaw = state.pitch = 0;
  });
  window.addEventListener('keydown', (e) => thrustKey(e.key.toLowerCase()), { signal });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()), { signal });
  window.addEventListener('blur', () => keys.clear(), { signal });
  return {
    duration: 90,
    record: () => crew[1],
    update(p, t, dt) {
      if (!state.playing) dt = 0;
      if (!iss.visible) anchor.set(-2, -0.4, -2.8);
      earth.rotation.y = p * 1.5;
      clouds.rotation.y = p * 0.04;
      camera.rotation.set(state.pitch, state.yaw, 0.055 * Math.sin(t * 0.26), 'YXZ');
      const thrust = new T.Vector3(
        Number(keys.has('d')) - Number(keys.has('a')),
        0,
        Number(keys.has('s')) - Number(keys.has('w')),
      );
      velocity.addScaledVector(thrust.applyQuaternion(camera.quaternion), dt * 1.65).clampLength(0, 2.6);
      position.addScaledVector(velocity, dt);
      const radial = position.clone().sub(anchor);
      if (radial.length() > 15) {
        position.copy(anchor).addScaledVector(radial.normalize(), 15);
        velocity.addScaledVector(radial, -1.16 * Math.max(0, velocity.dot(radial)));
      }
      if (position.z < 2.35) {
        position.z = 2.35;
        velocity.z = Math.abs(velocity.z) * 0.35;
      }
      camera.position.copy(position);
      const endpoint = new T.Vector3(0.17, -0.18, -0.3).applyQuaternion(camera.quaternion).add(position);
      const points = cable.geometry.attributes.position;
      for (let i = 0; i < points.count; i++) {
        const u = i / (points.count - 1),
          point = anchor.clone().lerp(endpoint, u);
        point.y -= Math.sin(Math.PI * u) * (15 - position.distanceTo(anchor)) * 0.3;
        points.setXYZ(i, ...point.toArray());
      }
      points.needsUpdate = true;
      info(
        iss.visible ? 'ISS 외부 · 모형' : 'ISS · NASA VTAD',
        '우주 유영',
        '드래그로 둘러보고 WASD 또는 화살표를 눌러 추진하세요. 손을 떼면 관성으로 이동합니다.',
        position.distanceTo(anchor).toFixed(1) + ' / 15 m',
      );
    },
  };
}
