import test from 'node:test';
import assert from 'node:assert/strict';
import { warmUp } from '../src/warmup.js';

/** Just enough of three.js to follow what is sent to the card, and when. */
function stage() {
  const log = [], store = new Map();
  const part = (name, maps = []) => {
    const material = { name, ready: false };
    maps.forEach((map, i) => (material['map' + i] = map));
    const object = { name, material, visible: false, frustumCulled: true, traverse: (visit) => visit(object) };
    return object;
  };
  const scene = { children: [] };
  const renderer = {
    properties: { get: (mat) => store.get(mat) || {} },
    compile(object) {
      log.push('compile ' + object.name);
      store.set(object.material, { currentProgram: { isReady: () => object.material.ready }, uniforms: { patched: { value: object.patched } } });
      return new Set([object.material]);
    },
    initTexture: (map) => log.push('upload ' + map.name),
    setScissor() {},
    setScissorTest() {},
    render: () => log.push('draw ' + scene.children.filter((o) => o.visible && !o.isLight).map((o) => o.name)),
  };
  return { log, part, scene, renderer, camera: {} };
}
const map = (name, version = 1) => ({ name, version, isTexture: true });

test('parts are compiled first and drawn alone once their shaders are ready', () => {
  const s = stage(), near = s.part('near'), far = s.part('far'), shown = s.part('shown');
  shown.visible = true;
  s.scene.children.push(shown, near, far, { isLight: true, visible: true });
  const warm = warmUp(s, [near, far], 0);
  for (let i = 0; i < 4; i++) warm.next();
  assert.deepEqual(s.log, ['compile near', 'compile far']);
  near.material.ready = far.material.ready = true;
  for (let i = 0; i < 4; i++) warm.next();
  assert.deepEqual(s.log.slice(2), ['draw near', 'draw far']);
  assert.deepEqual([shown, near, far].map((o) => o.visible), [true, false, false]);
  assert.ok(near.frustumCulled);
});

test('a missing map holds back its own part only', () => {
  const s = stage(), late = map('late', 0), slow = s.part('slow', [late]), quick = s.part('quick', [map('quick')]);
  quick.patched = map('night');
  slow.material.ready = quick.material.ready = true;
  s.scene.children.push(slow, quick);
  const warm = warmUp(s, [slow, quick], 0);
  for (let i = 0; i < 6; i++) warm.next();
  assert.deepEqual(s.log.slice(2), ['upload quick', 'upload night', 'draw quick']);
  late.version = 1;
  for (let i = 0; i < 3; i++) warm.next();
  assert.deepEqual(s.log.slice(5), ['upload late', 'draw slow']);
});

test('the opening frames are left alone', () => {
  const s = stage(), warm = warmUp(s, [s.part('late')], 2);
  warm.next();
  warm.next();
  assert.deepEqual(s.log, []);
  warm.next();
  assert.deepEqual(s.log, ['compile late']);
});

test('a part thrown away while it waits does not stop the rest', () => {
  const s = stage(), gone = s.part('gone');
  s.scene.children.push(gone);
  const warm = warmUp(s, [gone], 0);
  warm.next();
  s.renderer.properties.get = () => ({});
  assert.doesNotThrow(() => warm.next());
});
