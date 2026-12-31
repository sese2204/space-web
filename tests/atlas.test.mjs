import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bright, figures } from '../src/data/bright-stars.js';
import { dwarfs, majors } from '../src/data/local-group.js';

const file = (path) => readFileSync(new URL('../' + path, import.meta.url));
const heights = (name) => {
  const data = file('media/maps/' + name + '.bin');
  return new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
};

test('every named star and constellation corner is a real catalogue star', () => {
  const catalogue = JSON.parse(file('src/data/stars.json'));
  const listed = [...bright, ...figures.flatMap(([name, ...lines]) => lines.flat().map((at) => [name, ...at]))];
  for (const [name, ra, dec] of listed) {
    const near = catalogue.some(([a, d, mag]) => {
      const east = (((a - ra + 36) % 24) - 12) * 15 * Math.cos((dec * Math.PI) / 180);
      return mag < 3.7 && Math.hypot(east, d - dec) < 0.1;
    });
    assert.ok(near, name + ' ' + ra + ' ' + dec);
  }
});

test('the mountain grids are square and hold the measured summits', () => {
  for (const [name, side, low, high] of [['olympus', 513, 21000, 21300], ['everest', 385, 8600, 8850]]) {
    const grid = heights(name), top = grid.reduce((a, b) => Math.max(a, b));
    assert.equal(grid.length, side * side, name);
    assert.ok(top > low && top < high, name + ' ' + top);
  }
});

test('Local Group members have valid galactic coordinates and lie within it', () => {
  for (const [l, b, d] of [...Object.values(majors), ...dwarfs.map((row) => row.slice(1, 4))]) {
    assert.ok(l >= 0 && l < 360 && Math.abs(b) <= 90 && d > 0 && d < 1200, [l, b, d].join());
  }
});
