import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { crafts, guide, place, step, verdict } from '../src/physics.js';
import { createShape, FINE, finish, groundSteps, inventWorld, reliefTile, TILE } from '../src/ground-shape.js';
import { cells } from '../src/terrain.js';

const width = 1800, m = cells * FINE + 1;
const worlds = { mercury: { gravity: 3.7, drag: 0 }, venus: { gravity: 8.87, drag: 3 } };
const made = Object.fromEntries(Object.keys(worlds).map((site) => {
  const world = inventWorld(site, width, [0.77, 0.42, -0.51]);
  return [site, { world, shape: createShape(site, world.samples, width, world.mid) }];
}));

test('the ground that is lit from above is the ground that is touched', () => {
  for (const [site, { world, shape }] of Object.entries(made)) {
    const plain = createShape(site, new Float32Array((cells + 1) ** 2), width), origin = 1024 * m + 1024;
    const level = world.fine[origin] - world.mid[origin];
    for (let k = 0; k < 4000; k++) {
      const i = 20 + ((k * 7919) % (m - 40)), j = 20 + ((k * 104729) % (m - 40)), x = (i / (m - 1) - 0.5) * width, z = (j / (m - 1) - 0.5) * width;
      // `plain` holds only the repeating relief, which the shader adds in the same way.
      assert.ok(Math.abs(shape.bare(x, z) - plain.bare(x, z) - (world.fine[j * m + i] - level)) < 0.01, site + ' ' + x + ' ' + z);
    }
  }
});

test('shadows on Mercury fall in its craters, not on open plains', () => {
  const { lit } = made.mercury.world, dark = lit.reduce((n, v) => n + (v < 0.5), 0) / lit.length;
  assert.ok(dark > 0.002 && dark < 0.15, String(dark));
  assert.ok(!inventWorld('venus', width).lit);
});

test('a lander can settle all over the invented ground', () => {
  for (const [site, { shape }] of Object.entries(made)) {
    let failed = 0;
    for (let k = 0; k < 30; k++) {
      const r = 60 + k * 17, x = Math.cos(k * 2.4) * r, z = Math.sin(k * 2.4) * r, body = place(crafts.viking, shape.height, x, z, k, 15);
      let hit = 0;
      for (let t = 0; t < 60 && !body.landed; t += 1 / 60) {
        step(crafts.viking, body, guide(crafts.viking, body, { x, z }, worlds[site], shape.height), worlds[site], shape.height, 1 / 60);
        hit = Math.max(hit, body.hit);
      }
      assert.notEqual(verdict(crafts.viking, hit), 'crash', site + ' ' + k);
      failed += !body.landed;
    }
    assert.ok(failed <= 1, site + ' ' + failed);
  }
});

test('the worker sends the same ground that the page would work out itself', async () => {
  let sent;
  globalThis.onmessage = null;
  globalThis.postMessage = (ground, moved) => (sent = { ground, moved });
  await import('../src/ground-worker.js');
  const sun = [0.77, 0.42, -0.51];
  for (const site of Object.keys(worlds)) {
    const { world } = made[site];
    globalThis.onmessage({ data: [site, width, sun] });
    const { ground, moved } = sent, own = finish(groundSteps(site, width, sun));
    assert.deepEqual(Object.keys(ground), ['tile', 'look', 'samples', 'mid', 'survey']);
    assert.equal(moved.length, 5);
    for (const key in own) assert.ok(Buffer.from(ground[key].buffer).equals(Buffer.from(own[key].buffer)), site + ' ' + key);
    assert.ok(Buffer.from(ground.mid.buffer).equals(Buffer.from(world.mid.buffer)));
    assert.ok(Buffer.from(ground.samples.buffer).equals(Buffer.from(world.samples.buffer)));
    assert.equal(ground.survey.length, m * m * 4);
  }
  globalThis.onmessage({ data: ['moon'] });
  assert.deepEqual(Object.keys(sent.ground), ['tile', 'look']);
  assert.ok(Buffer.from(sent.ground.tile.buffer).equals(Buffer.from(reliefTile('moon').buffer)));
  assert.equal(sent.ground.look.length, TILE * TILE * 4);
});

test('slow work pauses often enough to share the page', () => {
  for (const site of Object.keys(worlds)) {
    let pauses = 0;
    for (const _ of groundSteps(site, width, [0.77, 0.42, -0.51])) pauses++;
    assert.ok(pauses > 8000, site + ' ' + pauses);
  }
});

test('nothing the worker loads needs the import map', async () => {
  const seen = new Set(), visit = async (url) => {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    for (const [, name] of (await readFile(url, 'utf8')).matchAll(/^(?:import|export)\b[^'"]*?from\s*['"]([^'"]+)['"]/gm)) {
      assert.match(name, /^\.\.?\//, url.pathname + ' ' + name);
      await visit(new URL(name, url));
    }
  };
  await visit(new URL('../src/ground-worker.js', import.meta.url));
  assert.ok(seen.size >= 3);
});
