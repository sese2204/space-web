import * as T from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { globe, particles, stars, smooth, random } from './voyage.js';
import { fieldNotes } from './field-notes.js';

export function build({ scene, camera, info, state, tool, light }) {
  const rng = random(345),
    saturn = globe(52, 'saturn');
  saturn.scale.y = 0.91;
  saturn.position.set(0, 0, -104);
  light.position.set(-5, 2, 1);
  scene.add(stars(), saturn);
  const data = new Uint8Array(2048 * 4);
  for (let i = 0; i < 2048; i++) {
    const x = i / 2048,
      v = 0.72 + 0.12 * Math.sin(x * 190) + 0.13 * rng() + 0.06 * Math.sin(x * 62);
    const a = x < 0.22 ? 0.22 : x > 0.69 && x < 0.755 ? 0.05 : x > 0.75 ? 0.69 : 0.96;
    data.set([240 * v, 217 * v, 191 * v, 255 * a * rng() ** 0.22], i * 4);
  }
  const tex = new T.DataTexture(data, 2048, 1);
  tex.needsUpdate = true;
  const geo = new T.RingGeometry(63, 124, 256);
  const pt = new T.Vector3();
  for (let i = 0; i < geo.attributes.position.count; i++) {
    pt.fromBufferAttribute(geo.attributes.position, i);
    geo.attributes.uv.setXY(i, (pt.length() - 63) / 61, 0.5);
  }
  const disk = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({ map: tex, transparent: true, side: T.DoubleSide, depthWrite: false }),
  );
  disk.position.copy(saturn.position);
  disk.rotation.x = -Math.PI / 2;
  scene.add(disk);
  const facets = new T.IcosahedronGeometry(1, 2);
  facets.deleteAttribute('normal');
  facets.deleteAttribute('uv');
  const ice = mergeVertices(facets); // shared vertices give a soft, snowy surface
  facets.dispose();
  const v = ice.attributes.position;
  for (let i = 0; i < v.count; i++) {
    pt.fromBufferAttribute(v, i);
    pt.multiplyScalar(
      1 + 0.15 * Math.sin(pt.x * 5 + pt.y * 3 + pt.z * 4) + 0.09 * Math.sin(pt.x * 11 - pt.y * 13 + pt.z * 9),
    );
    v.setXYZ(i, pt.x, pt.y, pt.z);
  }
  ice.computeVertexNormals();
  ice.scale(1, 0.68, 0.83);
  const debris = new T.InstancedMesh(
    ice,
    new T.MeshStandardMaterial({ roughness: 0.46, emissive: 0x5d7fa8, emissiveIntensity: 0.2 }),
    4200,
  );
  debris.frustumCulled = false;
  scene.add(debris);
  // Fine grains fill the space between the boulders.
  const dust = particles(
    16000,
    (r) => [(r() - 0.5) * 66, (r() - 0.5) * 2.6 * r(), (r() - 0.5) * 26, r() > 0.5 ? 0xcfe4ff : 0xffe9cd],
    0.026,
    0.7,
  );
  dust.frustumCulled = false;
  const follow = new T.Points(dust.geometry, dust.material);
  follow.frustumCulled = false;
  dust.add(follow);
  scene.add(dust);
  const rock = new T.Object3D();
  const field = Array.from({ length: debris.count }, (_, i) => {
    debris.setColorAt(i, new T.Color(0xe2f1ff).multiplyScalar(0.8 + rng() * 0.5));
    return [(rng() - 0.5) * 66, (rng() - 0.5) * 2.8, (rng() - 0.5) * 23, 0.036 + rng() ** 7 * 0.38, rng() * 6];
  });
  let facing = true;
  const reverse = tool('뒤돌아보기', (btn) => {
    facing = !facing;
    state.yaw = state.pitch = 0;
    btn.textContent = facing ? '뒤돌아보기' : '토성 보기';
  });
  let turn = 0;
  return {
    duration: 34,
    reset() {
      facing = true;
      reverse.textContent = '뒤돌아보기';
    },
    get animating() {
      return Math.abs((facing ? 0 : Math.PI) - turn) > 0.001;
    },
    record: () => fieldNotes.rings,
    update(p, t, dt) {
      const close = smooth(p, 0.05, 0.58);
      camera.position.set(0, 62 * (1 - close) + 0.43, 75 * (1 - close) + 5 - p * 10);
      turn += ((facing ? 0 : Math.PI) - turn) * (1 - Math.exp(-5 * dt));
      camera.rotation.set(
        -0.34 * (1 - close) + state.pitch,
        state.yaw + turn + 0.52 * close,
        -0.16 + 0.14 * close,
        'YXZ',
      );
      disk.material.opacity = 1 - smooth(p, 0.46, 0.58);
      debris.visible = p > 0.24;
      dust.visible = debris.visible;
      dust.material.opacity = 0.7 * smooth(p, 0.4, 0.58);
      dust.position.x = (t * 1.7) % 66;
      follow.position.x = -66;
      if (debris.visible) {
        field.forEach(([x, y, z, s, a], i) => {
          const dx = ((x + 99 + t * (1.7 + z * 0.013)) % 66) - 33;
          rock.position.set(dx, y, z);
          rock.rotation.set(a + t * 0.21, a * 4 + t * 0.17, a + t * 0.13);
          rock.scale
            .set(0.7 + 0.4 * Math.sin(a), 0.82 + 0.33 * Math.cos(a), 1.15)
            .multiplyScalar(
              s * smooth(p, 0.24, 0.53) * smooth(rock.position.distanceTo(camera.position), 0.26, 0.96),
            );
          rock.updateMatrix();
          debris.setMatrixAt(i, rock.matrix);
        });
        debris.instanceMatrix.needsUpdate = true;
      }
      info(
        '카시니 관측 기반 · 축척 조정',
        close < 0.94 ? '고리 안으로' : '얼음 조각 사이',
        close < 0.94
          ? '멀리서 한 줄로 보이는 고리에 접근합니다.'
          : '드래그해서 얼음 조각 너머로 펼쳐진 토성을 찾아보세요.',
        close < 0.94 ? '접근 중' : '고리 평면',
      );
    },
  };
}
