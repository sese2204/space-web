import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { unfold, unpackHeights } from '../src/elevation.js';
import { cells, span } from '../src/terrain.js';

const side = cells + 1;
// Of the 16-bit grids cut from the HiRISE and LROC models, before packing.
const measured = {
  mars: 'cf69b2da1e97c7adcb2071d8539f27d01646fc663a168f6eaa2461c6c72d3b16',
  moon: 'a2c07acd55a98a8d1804c03d1e36760cefb06dde513fa452666332cf319410f8',
};

/** How the files were made. */
function fold(heights, n) {
  const out = new Uint8Array(n * n * 2);
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = Math.floor(i / n);
    const plane = x && y ? heights[i - 1] + heights[i - n] - heights[i - n - 1] : x ? heights[i - 1] : y ? heights[i - n] : 0;
    const off = ((heights[i] - plane) << 16) >> 16, code = (off << 1) ^ (off >> 31);
    out[i] = code;
    out[n * n + i] = code >> 8;
  }
  return out;
}
export const packHeights = (heights, n) => gzipSync(fold(heights, n), { level: 9 });

test('packed terrain opens to exactly the measured heights', async () => {
  assert.deepEqual(Object.keys(measured).sort(), Object.keys(span).sort());
  for (const [site, hash] of Object.entries(measured)) {
    const grid = await unpackHeights(readFileSync(new URL('../media/maps/' + site + '.dem', import.meta.url)), side);
    assert.equal(grid.length, side ** 2);
    assert.equal(createHash('sha256').update(new Uint8Array(grid.buffer)).digest('hex'), hash, site);
  }
});

test('packing keeps every height, even from one end of the range to the other', async () => {
  const n = 9, wild = Int16Array.from({ length: n * n }, (_, i) => [-32768, 32767, 0, -1, 12345][(i * 7) % 5]);
  assert.deepEqual(unfold(fold(wild, n), n), wild);
  assert.deepEqual(await unpackHeights(packHeights(wild, n), n), wild);
  assert.throws(() => unfold(new Uint8Array(8), 9), /Invalid/);
});
