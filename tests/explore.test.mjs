import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { BODIES } from '../src/bodies.js';
import { observations } from '../src/observations.js';
import { allTrips } from '../src/explore.js';
import { needs } from '../src/ahead.js';
import { highlights, surprise } from '../src/lobby.js';
import { sky, crew, activitiesFor } from '../src/explore.js';
import { ground, span, cells } from '../src/terrain.js';
import { unpackHeights } from '../src/elevation.js';
import { eclipses, position } from '../src/clock.js';
import { turnPerPixel } from '../src/camera.js';
import { createTextureQueue } from '../src/textures.js';

const read = path => readFileSync(new URL('../media/' + path, import.meta.url));

test('the spacecraft and telescope catalogues have full images and thumbnails', () => {
  for (const item of [...sky, ...crew]) {
    assert.match(item.source, /^https:\/\//);
    assert.ok(item.credit);
    assert.ok(read(item.file).length > 0);
    assert.ok(read('thumb/' + item.id + '.webp').length > 0);
  }
});

for (const [id, width] of Object.entries(span)) {
  test(id + ' elevations are relative to the landing point and match both triangle faces', async () => {
    const grid = await unpackHeights(read('maps/' + id + '.dem'), cells + 1);
    assert.equal(grid.length, (cells+1)**2);
    assert.ok(read('maps/' + id + '.webp').length > 0);
    assert.equal(ground(grid,width,0,0), 0);
    const k = (grid.length-1)/2;
    for (const f of [.25,.75]) {
      const step = width*f/cells;
      const diagonal = grid[k+1] + grid[k+cells+1];
      const expected = f < .5 ? grid[k]*.5 + diagonal*.25 : grid[k+cells+2]*.5 + diagonal*.25;
      assert.ok(Math.abs(ground(grid,width,step,step) - expected/100) < 1e-6);
    }
    assert.equal(ground(grid,width,width/2,width/2),grid.at(-1)/100);
  });
}

test('Earth moves half a revolution in six months near one AU', () => {
  const a = position('Earth', Date.UTC(2026,0,1)), b = position('Earth',Date.UTC(2026,6,1));
  assert.ok(a.radius > .98 && a.radius < 1);
  assert.ok(b.radius > 1 && b.radius < 1.02);
  assert.ok(Math.cos(a.longitude-b.longitude) < -.99);
});

test('2026 global eclipse dates and types agree with NASA, including near a peak', () => {
  const jan = eclipses(Date.UTC(2026,0,1));
  const apr = eclipses(Date.UTC(2026,3,1));
  assert.deepEqual([...jan,...apr].map(e => [new Date(e.peak).toISOString().slice(0,10),e.kind]), [
    ['2026-02-17','annular'], ['2026-03-03','total'], ['2026-08-12','total'], ['2026-08-28','partial'],
  ]);
  assert.equal(eclipses(jan[1].peak-60000)[1].kind, 'total');
  assert.equal(eclipses(jan[1].peak+60000)[1].kind, 'partial');
});

test('every body exposes its own records once and keeps its own surface viewpoint', () => {
  const assigned = new Set();
  for (const body of BODIES) {
    const items = activitiesFor(body.id);
    const records = items.flatMap(item => item.records || []);
    assert.ok(body.label);
    assert.equal(new Set(records).size, records.length);
    for (const record of observations[body.id]) assert.ok(records.includes(record), record.id);
    for (const record of records) {
      assert.ok(!assigned.has(record), record.id);
      assigned.add(record);
    }
    for (const item of items) {
      assert.ok(read('thumb/' + (item.cover || item.records[0].id) + '.webp').length);
      if (item.followUp) assert.ok(records.includes(item.followUp));
      if (item.type === 'land' && item.view) {
        assert.equal(item.site, body.id);
        assert.ok(records.includes(item.view));
      }
    }
    assert.equal(items.some(item => item.type === 'land'), ['moon','mars','venus','mercury'].includes(body.id));
  }
  for (const record of crew) assert.ok(assigned.has(record));
  const system = activitiesFor();
  assert.ok(system.some(item => item.type === 'time'));
  assert.deepEqual(system.flatMap(item => item.records || []), sky);
});

test('dragging keeps the ground under the finger, and never outruns the far view', () => {
  const height = 900, fov = 48, focal = height / 2 / Math.tan((fov * Math.PI) / 360);
  for (const { id, render, camera } of BODIES.filter((b) => b.camera.offset)) {
    // Pixels the nearest ground moves for each pixel of the finger.
    const ground = (distance) => (turnPerPixel(distance, render.radius, height, fov) * render.radius * focal) / (distance - render.radius);
    assert.ok(Math.abs(ground(camera.min) - 1) < 1e-9, id);
    for (const distance of [Math.hypot(...camera.offset), camera.max]) assert.ok(ground(distance) <= 1 + 1e-9, id);
  }
  assert.equal(turnPerPixel(9000, 10, height, fov), turnPerPixel(500, undefined, height, fov));
});

test('the page asks at once for every module the first view imports', () => {
  const text = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const found = new Set(), visit = (name) => {
    if (found.has(name)) return;
    found.add(name);
    for (const [, next] of text('src/' + name).matchAll(/^import[^;]*? from '\.\/([^']+)';/gm)) visit(next);
  };
  visit('main.js');
  visit('scene.js');
  const asked = [...text('index.html').matchAll(/modulepreload" href="\.\/src\/([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(asked.sort(), [...found].sort());
});

test('no globe is black before its map lands, and Earth names the maps its opening needs', () => {
  for (const { id, render } of BODIES) if (render.tex) assert.ok(render.tone > 0, id);
  const { first, tex, night } = BODIES.find((b) => b.id === 'earth').render;
  assert.deepEqual([...first].sort(), [night, tex.map].sort());
});

test('every highlight and surprise leads to a trip that exists, and a surprise is new while it can be', () => {
  const trips = allTrips(), id = (t) => t.at + '/' + t.type;
  assert.equal(trips.length, 24);
  for (const h of highlights) {
    assert.ok(trips.some((t) => id(t) === id(h)), h.title);
    for (const file of needs(h)) assert.ok(readFileSync(new URL('../media/' + file, import.meta.url)).length, file);
    assert.ok(readFileSync(new URL('../media/poster/' + h.art + '.webp', import.meta.url)).length < 60000);
  }
  const seen = new Set(trips.slice(1).map(id));
  assert.equal(surprise(trips, (t) => seen.has(id(t)), null), trips[0]);
  for (let i = 0; i < 40; i++) assert.notEqual(surprise(trips, () => true, trips[3]), trips[3]);
});

test('Jupiter greets a visitor with the Great Red Spot on its sunlit side, coming in', () => {
  const { render, camera } = BODIES.find((b) => b.id === 'jupiter');
  const spot = -91.3 + render.longitudeOffset; // measured on jupitermap.jpg
  // scene.js swings the camera half a radian towards the sun, which is at 180°.
  const [x, , z] = camera.offset, viewer = Math.atan2(-z, x) * 180 / Math.PI - 0.5 * 180 / Math.PI;
  const across = spot - viewer;
  assert.ok(render.spin > 0 && across < -30 && across > -65, String(across));
  assert.ok(spot < -90 && spot > -270);
});

test('maps arrive urgent ones first, once each, and the rest wait for a free line', async () => {
  const asked = [];
  class ImageLoader {
    setCrossOrigin() { return this; }
    load(url, done) { asked.push(url); setTimeout(() => done({ url })); }
  }
  class Texture { dispose() { this.freed = true; } }
  const queue = createTextureQueue({ ImageLoader, Texture });
  const earth = queue.group('earth', { first: ['night.png'] });
  const day = earth.load('/day.jpg');
  day.image = 'stand-in';
  earth.load('/night.png');
  queue.group('mars').load('/mars.jpg');
  queue.group('io', { lazy: true }).load('/io.webp');
  await queue.glimpse('earth');
  assert.deepEqual(asked, ['/night.png']);
  await queue.start('earth');
  assert.ok(day.freed && day.image.url === '/day.jpg');
  await queue.trickle(() => false);
  assert.equal(asked.length, 2);
  await queue.trickle(() => true);
  assert.deepEqual(asked, ['/night.png', '/day.jpg', '/mars.jpg']);
});
