// Free flight through Saturn's rings.
import * as T from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { globe, particles, stars, smooth, random } from './voyage.js';
import { createDrift, createHunt, mood } from './drift.js';
import { iceSpots } from './deal.js';
import { hash } from './ground-shape.js';
import { NOISE_GLSL } from './shaders.js';
import { fieldNotes } from './field-notes.js';

const WIDE = 150, THICK = 11, COUNT = 2300; // each of three shapes
const THIN = 55, VIEW = 92; // where the ring starts to draw back, and where all of it is in view
const wrap = (n) => ((((n + WIDE / 2) % WIDE) + WIDE) % WIDE) - WIDE / 2;

function chunk(seed, detail) {
  const ball = new T.IcosahedronGeometry(1, detail), v = new T.Vector3(), n = new T.Vector3();
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  const geo = mergeVertices(ball, 1e-4), at = geo.attributes.position;
  ball.dispose();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i).normalize();
    let r = 1;
    for (let k = 0; k < 13; k++) {
      const y = hash(seed, k, 1) * 2 - 1, a = hash(seed, k, 2) * 6.283, s = Math.sqrt(1 - y * y), c = v.dot(n.set(Math.cos(a) * s, y, Math.sin(a) * s));
      if (c > 0.05) r = Math.min(r, (0.6 + 0.36 * hash(seed, k, 3)) / c);
    }
    r *= 1 + 0.07 * Math.sin(v.x * 5 + seed) * Math.sin(v.y * 6 + seed * 2) + 0.04 * Math.sin(v.z * 13 + v.x * 9);
    at.setXYZ(i, v.x * r, v.y * r * 0.8, v.z * r * 0.9);
  }
  geo.computeVertexNormals();
  return geo;
}

function icy() {
  const mat = new T.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIce; varying mat3 vTurn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vIce=position*(1.+length(instanceMatrix[0].xyz))+instanceColor*31.; vTurn=mat3(modelViewMatrix)*mat3(normalize(instanceMatrix[0].xyz),normalize(instanceMatrix[1].xyz),normalize(instanceMatrix[2].xyz));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vIce; varying mat3 vTurn; ${NOISE_GLSL}
        float relief(vec3 p){ return fbm(p*2.2)+.5*abs(vnoise(p*6.)-.5); }`)
      .replace('#include <map_fragment>', `float grime=fbm(vIce*1.4+5.);
        diffuseColor.rgb*=mix(vec3(.92,.97,1.),vec3(.62,.52,.42),smoothstep(.5,.7,grime)*.5)*(.78+.5*fbm(vIce*4.));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.28,.92,smoothstep(.35,.6,grime));')
      .replace('#include <normal_fragment_maps>', `float f=relief(vIce); vec3 g=vec3(relief(vIce+vec3(.03,0.,0.))-f,relief(vIce+vec3(0.,.03,0.))-f,relief(vIce+vec3(0.,0.,.03))-f)/.03;
        normal=normalize(normal-vTurn*g*.13*(1.-smoothstep(25.,60.,length(vViewPosition))));`)
      // Thin edges let the Sun through.
      .replace('#include <emissivemap_fragment>', `float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        totalEmissiveRadiance+=vec3(.3,.5,.72)*edge*.3;`);
  };
  return mat;
}

export function build({ scene, camera, info, tool, light, signal, root, canvas, renderer, state }) {
  const rng = random(345), saturn = globe(52, 'saturn'), sky = stars();
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  camera.near = 0.06;
  camera.far = 2000;
  camera.fov = 64;
  camera.updateProjectionMatrix();
  saturn.scale.y = 0.91;
  light.position.set(-5, 2.1, 0.6);
  light.intensity = 4.4;
  const planetshine = new T.DirectionalLight(0xffd9a0, 0.5);
  planetshine.position.set(0, 0.1, -1);
  scene.children.find((o) => o.isHemisphereLight).intensity = 0.12;
  const shine = mood(renderer, 0x222c3c, 0x2c2a27);
  scene.environment = shine.texture;
  const far = new T.Group();
  far.add(sky, saturn);
  saturn.position.set(0, 0, -104);
  scene.add(far, planetshine);

  const data = new Uint8Array(2048 * 4);
  for (let i = 0; i < 2048; i++) {
    const x = i / 2048, v = 0.72 + 0.12 * Math.sin(x * 190) + 0.13 * rng() + 0.06 * Math.sin(x * 62);
    const a = x < 0.22 ? 0.22 : x > 0.69 && x < 0.755 ? 0.05 : x > 0.75 ? 0.69 : 0.96;
    data.set([240 * v, 217 * v, 191 * v, 255 * a * rng() ** 0.22], i * 4);
  }
  const tex = new T.DataTexture(data, 2048, 1);
  tex.colorSpace = T.SRGBColorSpace;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  const geo = new T.RingGeometry(63, 124, 256), pt = new T.Vector3();
  for (let i = 0; i < geo.attributes.position.count; i++) {
    pt.fromBufferAttribute(geo.attributes.position, i);
    geo.attributes.uv.setXY(i, (pt.length() - 63) / 61, 0.5);
  }
  const disk = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex, transparent: true, side: T.DoubleSide, depthWrite: false }));
  // The planet's own shadow falls across the far side of the rings.
  disk.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRing;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing=vec3(position.x,0.,-position.y);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRing;').replace('#include <map_fragment>', `#include <map_fragment>
      float dense=diffuseColor.a; vec3 sun=normalize(vec3(${light.position.toArray().map((n) => n.toFixed(3)).join()})); float along=dot(vRing,sun);
      float miss=length(vRing-sun*along); diffuseColor.rgb*=mix(1.,smoothstep(49.,52.5,miss)*.97+.03,step(along,0.));
      // Seen from the unlit side, only light that seeps through is left: thick
      // parts go dark and thin ones stay bright, as in Cassini's pictures.
      float under=smoothstep(0.,14.,-cameraPosition.y), seep=exp(-4.*dense);
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.,.87,.7)*(.17+3.*seep),under);
      diffuseColor.a*=1.+1.2*under*seep;`);
  };
  disk.rotation.x = -Math.PI / 2;
  scene.add(disk);

  const mat = icy(), tone = new T.Color(), rock = new T.Object3D();
  const swarms = [0, 1, 2].map((k) => {
    const mesh = new T.InstancedMesh(chunk(k + 5, k ? 5 : 8), mat, COUNT);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const field = Array.from({ length: COUNT }, (_, i) => {
      mesh.setColorAt(i, tone.setScalar(0.72 + rng() * 0.36));
      // A few house-sized blocks, many pebbles.
      const s = 0.05 + (k ? rng() ** 6 * 1.1 : rng() ** 9 * 4.4);
      return { x: rng() * WIDE, y: (rng() - 0.5) * THICK * (1 + s * 0.4), z: rng() * WIDE, s, a: rng() * 6.28, b: rng() * 6.28, w: (rng() - 0.5) * 0.3 / (0.4 + s) };
    });
    return { mesh, field };
  });
  const dust = particles(9000, (r) => [(r() - 0.5) * 50, (r() - 0.5) * THICK, (r() - 0.5) * 50, r() > 0.5 ? 0xcfe4ff : 0xffe9cd], 0.022, 0.6);
  dust.frustumCulled = false;
  const dustAt = dust.geometry.attributes.position, dustHome = Float32Array.from(dustAt.array);
  scene.add(dust);

  const drift = createDrift({ root, canvas, signal, camera, tool, state, thrust: 13, top: 18 });
  const begin = () => {
    drift.at.set(...iceSpots.start);
    drift.rest();
    drift.v.set(0, -4.2, -6);
    drift.face(0, 1, -30);
  };
  begin();
  const shard = new T.MeshPhysicalMaterial({ color: 0xffe0a0, emissive: 0xffa630, emissiveIntensity: 0.9, roughness: 0.2, clearcoat: 1 });
  const crystal = chunk(11, 2);
  const hunt = createHunt({
    root, state, scene, camera, signal, tool, name: '표본', reach: 2.6,
    title: '얼음 표본 5개를 모두 모았습니다',
    restart: () => {
      finale = null;
      begin();
    },
    make: () => {
      const o = new T.Mesh(crystal, shard);
      o.scale.setScalar(0.4);
      return o;
    },
    spots: iceSpots,
  });
  let clock = 0, knocked = 0, finale = null, turning = null;
  tool('처음 위치', () => {
    finale = null;
    if (hunt.done) hunt.reset();
    begin();
  });
  const coarse = matchMedia('(pointer:coarse)'), aim = new T.Matrix4(), facing = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), centre = new T.Vector3();
  /** Diving out below leaves everything overhead, so the view turns back to
      Saturn by itself. Moving the view ends it until the next dive. */
  function lookBack(dt) {
    const { at, v, q } = drift;
    // Turning the view under someone who is steering would send them elsewhere.
    const steering = drift.hands.split(',').some((n, i) => i !== 2 && +n);
    if (at.y > 0 || !hunt.done || finale) return void (turning = null);
    if (!turning && !steering && at.y < -THICK && v.y < 0) turning = { t: 0, looked: 0 };
    if (turning && steering) turning.looked = Infinity;
    if (!turning || turning.looked > 30) return;
    turning.t += dt;
    turning.looked += drift.looking;
    aim.lookAt(at, saturn.getWorldPosition(centre), UP);
    q.slerp(facing.setFromRotationMatrix(aim), 1 - Math.exp(-3.5 * smooth(turning.t, 0, 1.5) * dt));
    camera.quaternion.copy(q);
  }
  /** After the last sample the view rises over the rings. Any new input ends it. */
  function rise(dt) {
    const { at, v, q } = drift, f = finale;
    f.t += dt;
    if (!drift.hands) f.held = '';
    if (f.t > 0.6) f.looked += drift.looking;
    if ((drift.hands && drift.hands !== f.held) || f.looked > 30) {
      finale = null;
      if (!f.told) hunt.finish();
      return;
    }
    const k = smooth(f.t, 1, 10.5), y = T.MathUtils.lerp(f.from.y, VIEW, k);
    v.set(0, Math.min(18, (y - at.y) / Math.max(dt, 0.004)), 0);
    at.set(f.from.x, y, f.from.z);
    aim.lookAt(at, pt.set(at.x, far.position.y - saturn.position.z * (camera.aspect < 1 ? 0.05 : 0.11) * k, at.z + saturn.position.z), UP);
    q.slerpQuaternions(f.turn, facing.setFromRotationMatrix(aim), smooth(f.t, 0.8, 5));
    camera.quaternion.copy(q);
    if (f.t > 9.5 && !f.told) (f.told = true), hunt.finish();
  }
  return {
    duration: 34,
    hideTrack: true,
    animating: true,
    record: () => fieldNotes.rings,
    back: () => hunt.open && !!(hunt.close() || true),
    dispose: () => shine.dispose(),
    update(p, t, dt) {
      clock += dt;
      drift.update(dt);
      const { at, v } = drift;
      if (finale) rise(dt);
      lookBack(dt);
      // The opening glide slows down inside the ring by itself.
      if (!drift.touched) {
        if (at.y < 5) v.y *= Math.exp(-1.5 * dt);
        if (at.y < 2) v.multiplyScalar(Math.exp(-0.5 * dt));
      }
      // Skimming the thin sheet is the point, so shallow dives level out.
      else if (drift.assisted && !drift.climbing && Math.abs(at.y) > THICK * 0.4 && Math.abs(v.y) < v.length() * 0.45) {
        v.y -= Math.sign(at.y) * dt * (4 + v.length() * 0.7);
      }
      if (!finale && Math.abs(at.y) > VIEW) v.y -= Math.sign(at.y) * (Math.abs(at.y) - VIEW + 4) * 1.6 * dt;
      const high = Math.abs(at.y), thin = 1 - smooth(high, 26, 50), veil = 1 - smooth(high, 5, 16), pull = smooth(high, THIN, VIEW);
      for (const { mesh, field } of swarms) {
        field.forEach((o, i) => {
          const dx = wrap(o.x - at.x), dz = wrap(o.z - at.z), dy = o.y - at.y, away = Math.hypot(dx, dz);
          // The sheet hides what lies beyond it once it reads as solid.
          const beyond = o.y * at.y < 0 ? veil : 1;
          const s = o.s * thin * beyond * (1 - smooth(away, WIDE * 0.4, WIDE * 0.5));
          if (o.s > 0.3 && !finale) {
            const d = Math.hypot(dx, dy, dz), room = o.s * 0.85 + 0.5;
            if (d < room && d > 0.001) {
              pt.set(-dx / d, -dy / d, -dz / d);
              const into = -v.dot(pt);
              at.addScaledVector(pt, room - d);
              if (into > 0) v.addScaledVector(pt, into * 1.5);
              if (into > 1 && drift.touched) knocked = 1.8;
              // A push for the block as well.
              o.x -= pt.x * 0.02 * into;
              o.w += 0.04 * into;
            }
          }
          rock.position.set(at.x + dx, o.y, at.z + dz);
          rock.rotation.set(o.a + clock * o.w, o.b + clock * o.w * 0.7, o.a * 2);
          rock.scale.setScalar(Math.max(s, 0.0001));
          rock.updateMatrix();
          mesh.setMatrixAt(i, rock.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
      for (let i = 0; i < dustAt.count; i++) {
        const k = i * 3;
        dustAt.array[k] = at.x + ((((dustHome[k] - at.x + 25) % 50) + 50) % 50) - 25;
        dustAt.array[k + 2] = at.z + ((((dustHome[k + 2] - at.z + 25) % 50) + 50) % 50) - 25;
      }
      dustAt.needsUpdate = true;
      dust.material.opacity = 0.6 * thin;
      knocked -= dt;
      camera.position.copy(at);
      camera.updateMatrixWorld();
      // Saturn is far away, so it barely shifts; from high above it draws back
      // until the whole planet fits in view.
      far.position.copy(at).setY(at.y * 0.75 * (1 - pull));
      const whole = 152 / (104 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * Math.min(1.35, camera.aspect));
      saturn.position.z = -104 * (1 + (whole - 1) * pull);
      disk.position.set(at.x, 0, at.z + saturn.position.z);
      disk.material.opacity = 0.05 + 0.95 * smooth(Math.abs(at.y), 3, 26);
      // From outside the sheet the planet is the thing to turn to.
      hunt.beacon = hunt.done && high > 26 ? { at: saturn.getWorldPosition(centre), text: '토성' } : null;
      if (hunt.update(at, clock, dt, drift.touched) && hunt.done) finale = { t: 0, from: at.clone(), turn: drift.q.clone(), held: drift.hands, looked: 0 };
      info(
        '카시니 관측 기반 · 축척 조정', Math.abs(at.y) > THICK ? (at.y > 0 ? '고리 위' : '고리 아래') : '얼음 조각 사이',
        knocked > 0 ? (coarse.matches ? '얼음에 부딪혔습니다. 정지를 누르면 멈춥니다.' : '얼음에 부딪혔습니다. X를 누르면 멈춥니다.')
          : finale ? (finale.told ? (coarse.matches ? '고리 전체가 보입니다. ▼로 고리를 뚫고 내려가면 그늘진 뒷면이 보입니다.' : '고리 전체가 보입니다. C로 고리를 뚫고 내려가면 그늘진 뒷면이 보입니다.') : '고리 위로 떠오릅니다. 조작하면 바로 조종을 넘겨받습니다.')
          : at.y < -40 ? '햇빛 반대쪽 면입니다. 촘촘한 고리는 어둡고, 성긴 고리로는 빛이 새어 나옵니다.'
          : hunt.done ? (at.y > THICK ? '고리를 뚫고 내려가면 그늘진 뒷면이 보입니다.' : '더 위나 아래로 나가면 토성 전체가 보입니다.')
            : coarse.matches ? '빛나는 얼음 표본 5개를 찾아보세요. 드래그로 방향을 돌립니다.'
              : '빛나는 얼음 표본 5개를 찾아보세요. WASD 이동 · Space 위 · C 아래 · Shift 가속 · X 정지 · Q E 기울이기 · R 수평 · 클릭하면 마우스 시선',
        finale ? '표본 5/5' : '표본 ' + hunt.found + '/5 · ' + v.length().toFixed(0) + ' m/s',
      );
    },
  };
}
