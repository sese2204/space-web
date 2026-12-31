// A spacewalk around the full-size station with a jet pack.
import * as T from 'three';
import { spacecraft } from './spacecraft.js';
import { createDrift, createHunt, mood } from './drift.js';
import { solidCells, bump, createSlide, inSight } from './solid.js';
import { createOrbit } from './dusk.js';
import { toolSpots } from './deal.js';
import { crew } from './explore.js';

const SPAN = 109; // metres across the truss
const BODY = 0.65; // radius of the walker
const FAR = 160; // metres from the station a walker may drift
const IDLE = 2; // seconds with hands off before the view may follow the Sun down
const TURN = 3.4; // seconds the view takes to turn to the sunset
const PATIENT = 8; // seconds it waits for the last keys to be let go
const LINGER = 150; // seconds after which the hours pass for those who only float

function tools() {
  const steel = new T.MeshStandardMaterial({ color: 0xc9ced6, metalness: 1, roughness: 0.3 }),
    grip = new T.MeshStandardMaterial({ color: 0xd8571c, roughness: 0.55 });
  return () => {
    const group = new T.Group(), add = (shape, mat, x, turn = 0) => {
      const o = new T.Mesh(shape, mat);
      o.position.x = x;
      o.rotation.z = turn;
      group.add(o);
    };
    add(new T.CylinderGeometry(0.035, 0.035, 0.34, 16), grip, -0.12, Math.PI / 2);
    add(new T.CylinderGeometry(0.018, 0.018, 0.3, 12), steel, 0.18, Math.PI / 2);
    add(new T.CylinderGeometry(0.05, 0.05, 0.09, 6), steel, 0.35, Math.PI / 2);
    return group;
  };
}

export async function build({ scene, camera, light, info, tool, signal, root, canvas, renderer, state }) {
  const model = await spacecraft('iss', signal), station = new T.Group();
  const box = new T.Box3().setFromObject(model), size = box.getSize(new T.Vector3());
  model.position.sub(box.getCenter(new T.Vector3()));
  station.add(model);
  station.scale.setScalar(SPAN / Math.max(size.x, size.y, size.z));
  station.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  station.updateMatrixWorld(true);
  const solid = solidCells(station, 0.7);

  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  camera.near = 0.08;
  camera.far = 9000;
  camera.fov = 62;
  camera.updateProjectionMatrix();
  scene.add(station);
  light.castShadow = true;
  light.shadow.mapSize.set(4096, 4096);
  Object.assign(light.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 220 });
  light.shadow.normalBias = 0.05;
  light.shadow.bias = -0.0004;
  const shine = mood(renderer, 0x02040a, 0x35608f, 0.62), shiny = [];
  scene.environment = shine.texture;
  station.traverse((o) => o.isMesh && shiny.push(...[].concat(o.material)));
  const orbit = createOrbit({ scene, light, renderer, shiny });

  /** Puts the edge of the Earth where neither the captions nor the buttons cover it. */
  const pitch = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, down = h < 520 ? 0.5 : w < 620 ? 0.47 : 0.58;
    return Math.atan((2 * down - 1) * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) - orbit.dip;
  };
  const drift = createDrift({ root, canvas, signal, camera, tool, state, thrust: 4.5, top: 9, ground: { up: orbit.up, pitch } });
  drift.steer = createSlide(solid, BODY);
  let knocked = 0, clock = 0, knocks = 0, ending = 0, edge = 0, aboard = 0, dawns = 0, night = false, idle = 0, followed = false, finale = null;
  const begin = () => {
    finale = null;
    aboard = dawns = idle = 0;
    night = followed = false;
    orbit.reset();
    drift.at.set(...toolSpots.start);
    drift.rest();
    drift.v.set(-0.3, -0.25, -0.6);
    drift.face(-5, -4, 0);
  };
  const hunt = createHunt({
    root, state, scene, camera, signal, tool, name: '공구', make: tools(), reach: 3,
    title: '공구 6개를 모두 되찾았습니다',
    restart: () => {
      knocks = ending = 0;
      begin();
    },
    veiled: (from, to) => !inSight(solid, from, to),
    spots: toolSpots,
  });
  begin();
  tool('처음 위치', () => {
    if (hunt.done) hunt.reset(), (knocks = ending = 0);
    begin();
  });
  const coarse = matchMedia('(pointer:coarse)'), gaze = new T.Vector3();
  /** Whoever watches the Sun with hands off would lose it below the screen as it sets. */
  function follow(dt) {
    idle = drift.hands || drift.looking ? 0 : idle + dt;
    const { height, sinking, sun } = orbit;
    if (!sinking || height > 0.7) followed = false;
    else if (!followed && height > 0 && idle > IDLE && camera.getWorldDirection(gaze).dot(sun) > 0.8 && Math.abs(orbit.horizon(drift.at).project(camera).y) > 0.5) (followed = true), drift.settle();
  }
  const aim = new T.Matrix4(), west = new T.Quaternion(), ORIGIN = new T.Vector3();
  /** After the last tool the view turns to where the Sun will set. Anything the walker does ends it. */
  function turnWest(dt) {
    const f = finale, { q } = drift;
    f.t += dt;
    if (!drift.hands) f.held = '';
    f.looked += drift.looking;
    // Turning the view under someone still flying would send them elsewhere.
    if ((drift.hands && drift.hands !== f.held) || f.looked > 30 || f.t > PATIENT) return void (finale = null);
    if (f.held) return;
    f.from ??= q.clone();
    f.turned += dt;
    gaze.copy(orbit.horizon(drift.at)).sub(drift.at);
    gaze.addScaledVector(orbit.up, -gaze.dot(orbit.up)).normalize().addScaledVector(orbit.up, Math.tan(pitch()));
    q.slerpQuaternions(f.from, west.setFromRotationMatrix(aim.lookAt(ORIGIN, gaze, orbit.up)), T.MathUtils.smootherstep(f.turned / TURN, 0, 1));
    camera.quaternion.copy(q);
    if (f.turned >= TURN) finale = null;
  }
  /** What the sky is doing, told once the tools are back. */
  function hours() {
    const { height, sinking } = orbit, low = Math.abs(height) < 0.5;
    if (height < -0.1) night = true;
    else if (night && height > 0) (night = false), dawns++;
    const soon = low && (sinking ? height > 0 : height < 0);
    hunt.beacon = soon ? { at: orbit.horizon(drift.at), text: sinking ? '해 지는 쪽' : '해 뜨는 쪽' } : null;
    if (sinking && Math.abs(height) < 0.1) return '해가 집니다.';
    if (!sinking && low) return height < 0 ? '곧 해가 뜹니다.' : '해가 떴습니다. 정거장에서는 하루에 열여섯 번쯤 보는 일출입니다.';
    if (height < 0) return '지구의 밤쪽을 지납니다.';
    return dawns ? '정거장 어디든 자유롭게 둘러보세요.' : '공구를 모두 되찾았습니다. 이제 해가 지는 것을 보세요.';
  }
  root.querySelector('.voyage').classList.add('helmet');
  return {
    duration: 90,
    hideTrack: true,
    animating: true,
    record: () => crew[1],
    back: () => hunt.open && !!(hunt.close() || true),
    dispose: () => (shine.dispose(), light.shadow.dispose(), orbit.dispose()),
    update(p, t, dt) {
      clock += dt;
      aboard += dt;
      drift.update(dt);
      if (finale) turnWest(dt);
      const hit = bump(solid, drift.at, drift.v, BODY);
      if (hit > 0.4) {
        if (knocked < 1.2) knocks++;
        knocked = 2.2;
      }
      knocked -= dt;
      // The station is a small part of the sky: keep the walker within reach.
      if (drift.at.length() > FAR) {
        drift.at.setLength(FAR);
        drift.v.multiplyScalar(-0.3);
        edge = 3;
      }
      camera.position.copy(drift.at);
      camera.updateMatrixWorld();
      edge -= dt;
      const flowing = hunt.done || aboard > LINGER;
      orbit.update(camera, dt, flowing);
      if (flowing) follow(dt);
      if (hunt.update(drift.at, clock, dt, drift.touched) && hunt.done) (ending = 1.3), (finale = { t: 0, turned: 0, looked: 0, held: drift.hands, from: null });
      if (ending > 0 && (ending -= dt) <= 0) hunt.finish(knocks ? ' · 부딪힘 ' + knocks + '번' : ' · 한 번도 부딪히지 않음');
      const told = hunt.done ? hours() : '';
      info(
        'ISS 실물 크기 · NASA 모델' + (flowing ? ' · 시간 약 50배' : ''), '우주 유영',
        knocked > 0 ? (coarse.matches ? '정거장에 부딪혔습니다. 정지를 누르면 멈춥니다.' : '정거장에 부딪혔습니다. X를 누르면 멈춥니다.')
          : edge > 0 ? '정거장에서 더 멀리 갈 수 없습니다. 정거장 쪽으로 돌아오세요.'
          : hunt.done ? told
            : coarse.matches ? '떠내려간 공구 6개를 찾아보세요. 드래그로 방향을 돌립니다.'
              : '떠내려간 공구 6개를 찾아보세요. WASD 이동 · Space 위 · C 아래 · Shift 가속 · X 정지 · Q E 기울이기 · R 수평 · 클릭하면 마우스 시선',
        '공구 ' + hunt.found + '/6 · ' + drift.v.length().toFixed(1) + ' m/s',
      );
    },
  };
}
