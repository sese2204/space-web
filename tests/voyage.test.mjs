import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { horizontal, localTime } from '../src/horizon.js';
import { createJournal } from '../src/journal.js';
import { fieldNotes } from '../src/field-notes.js';
import { activitiesFor } from '../src/explore.js';
import { BODIES } from '../src/bodies.js';

const read = (file) => readFileSync(new URL('../media/' + file, import.meta.url));

test('the new NASA records are in the ordinary archive exactly once', () => {
  const records = BODIES.flatMap((body) => activitiesFor(body.id).flatMap((item) => item.records || []));
  for (const record of Object.values(fieldNotes)) {
    assert.equal(records.filter((entry) => entry.id === record.id).length, 1, record.id);
    for (const path of [record.file, 'thumb/' + record.file])
      assert.equal(read(path).toString('ascii', 8, 12), 'WEBP');
  }
});

test('each trip has a unique destination and activity type for progress links', () => {
  const keys = new Set();
  for (const id of [undefined, ...BODIES.map((b) => b.id)]) {
    for (const item of activitiesFor(id)) {
      if (!item.type) continue;
      const key = (id || 'system') + '/' + item.type;
      assert.ok(!keys.has(key), key);
      keys.add(key);
      if (item.site) assert.equal(item.site, id);
      assert.ok(read('thumb/' + item.cover + '.webp').length > 0);
    }
  }
  for (const route of [
    'earth/scale',
    'earth/eva',
    'saturn/rings',
    'moon/weather',
    'system/hole',
    'system/voyager',
    'system/compare',
    'venus/land',
    'mercury/land',
    'mars/land',
    'moon/land',
  ]) {
    assert.ok(keys.has(route), route);
  }
});

test('the compressed spacecraft are self-contained GLB 2.0 files', () => {
  for (const name of ['iss', 'voyager', 'eagle', 'viking', 'rover', 'heli']) {
    const data = read(name + '.glb');
    assert.equal(data.toString('ascii', 0, 4), 'glTF');
    assert.equal(data.readUInt32LE(4), 2);
    assert.equal(data.readUInt32LE(8), data.length);
    const gltf = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
    assert.ok(gltf.meshes.length);
    assert.ok(gltf.buffers.every((b) => !b.uri));
    assert.ok((gltf.images || []).every((b) => !b.uri));
  }
});

test('local sky uses east-positive longitude, north along -Z, and up along Y', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8);
  const date = new Date('2026-12-21T00:00:00Z');
  near(localTime(date, 15) - localTime(date, 0), 1);
  near(horizontal(3, 37.5, 37.5, 3)[1], 1);
  near(horizontal(0, 90, 0, 0)[2], -1);
  near(horizontal(6, 0, 0, 0)[0], 1);
  near(horizontal(12, 0, 0, 0)[1], -1);
});

test('visit counts survive reloads and work when storage is unavailable', () => {
  let value = 'corrupted';
  const storage = { getItem: () => value, setItem: (_, v) => (value = v) };
  const log = createJournal(storage);
  log.mark('photo/PIA00024');
  log.mark('photo/PIA00024');
  log.mark('body/saturn');
  assert.equal(createJournal(storage).count('photo/'), 1);
  assert.equal(createJournal(storage).has('body/saturn'), true);
  const blocked = createJournal({
    getItem() {
      throw Error();
    },
    setItem() {
      throw Error();
    },
  });
  blocked.mark('body/earth');
  assert.equal(blocked.count('body/'), 1);
});
