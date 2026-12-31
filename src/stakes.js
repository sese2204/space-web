// Lamps on poles that mark a way across the ground: gates, and hills to jump from.
import * as T from 'three';
import { halo } from './errand-view.js';
import { GATE } from './course.js';

const AMBER = new T.Color(0xffc56a), SKY = new T.Color(0x62beff), SPENT = new T.Color(0x1d1a17);
const LOW = 1.25, HIGH = 2.1; // metres: poles of a gate and of a hill
const MOST = 160; // poles

/** Arrow heads that lie on the ground in front of the hills. */
function arrows(shape, hills, material) {
  const at = [], index = [];
  for (const { x, z, yaw } of hills)
    for (const back of [15, 11, 7]) {
      const s = Math.sin(yaw), c = Math.cos(yaw), n = 6;
      for (const side of [-1, 1])
        for (let i = 0; i <= n; i++)
          for (const thick of [0, 0.5]) {
            const out = (i / n) * 1.7 * side, on = -back - (i / n) * 1.5 - thick, px = x + s * on + c * out, pz = z + c * on - s * out;
            at.push(px, Math.max(shape.bare(px, pz), shape.base(px, pz)) + 0.07, pz);
            const k = at.length / 3 - 4;
            if (i && thick) index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
          }
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  geo.setIndex(index);
  return new T.Mesh(geo, material);
}

export function createStakes(scene, shape, hills) {
  const group = new T.Group(), dummy = new T.Object3D(), glow = halo();
  const rods = new T.InstancedMesh(new T.CylinderGeometry(0.022, 0.03, 1, 10).translate(0, 0.5, 0), new T.MeshStandardMaterial({ color: 0xb9b4aa, metalness: 0.8, roughness: 0.4 }), MOST);
  const lamps = new T.InstancedMesh(new T.SphereGeometry(0.075, 16, 12), new T.MeshBasicMaterial({ toneMapped: false }), MOST);
  const paint = new T.MeshBasicMaterial({ color: SKY, transparent: true, opacity: 0.62, depthWrite: false, side: T.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const spots = new T.BufferGeometry(), place = new Float32Array(MOST * 3), hue = new Float32Array(MOST * 3);
  spots.setAttribute('position', new T.BufferAttribute(place, 3));
  spots.setAttribute('color', new T.BufferAttribute(hue, 3));
  const lights = new T.Points(spots, new T.PointsMaterial({ map: glow, size: 1.5, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
  for (const o of [rods, lamps, lights]) o.frustumCulled = false;
  rods.castShadow = true;
  lamps.setColorAt(0, AMBER);
  const signs = arrows(shape, hills, paint);
  group.add(rods, lamps, lights, signs);
  scene.add(group);
  let marks = [];
  function tint(i, done) {
    const { hill } = marks[i], lit = done ? SPENT : hill ? SKY : AMBER;
    for (const k of [i * 2, i * 2 + 1]) {
      lamps.setColorAt(k, lit);
      (done ? new T.Color(0) : lit).toArray(hue, k * 3);
    }
    lamps.instanceColor.needsUpdate = spots.attributes.color.needsUpdate = true;
  }
  return {
    group,
    /** Sets the poles anew: `{ x, z, yaw, hill }` for each pair. */
    lay(list) {
      marks = list.slice(0, MOST / 2);
      marks.forEach(({ x, z, yaw, hill }, i) => [-1, 1].forEach((side, n) => {
        const px = x + Math.cos(yaw) * GATE * side, pz = z - Math.sin(yaw) * GATE * side, y = shape.bare(px, pz) - 0.05, tall = hill ? HIGH : LOW, k = i * 2 + n;
        dummy.position.set(px, y, pz);
        dummy.scale.set(1, tall, 1);
        dummy.updateMatrix();
        rods.setMatrixAt(k, dummy.matrix);
        dummy.position.y = y + tall + 0.05;
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        lamps.setMatrixAt(k, dummy.matrix);
        dummy.position.toArray(place, k * 3);
      }));
      rods.count = lamps.count = marks.length * 2;
      spots.setDrawRange(0, marks.length * 2);
      rods.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = spots.attributes.position.needsUpdate = true;
      marks.forEach((m, i) => tint(i, false));
    },
    tint,
    show: (on, time) => {
      group.visible = on;
      lights.material.opacity = 0.62 + 0.2 * Math.sin(time * 3.2);
    },
  };
}
