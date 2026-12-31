import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bright } from '../src/data/bright-stars.js';
import { more } from '../src/data/more-stars.js';

const catalogue = JSON.parse(readFileSync(new URL('../src/data/stars.json', import.meta.url)));

test('every name in the live sky sits on a bright star of the catalogue', () => {
  for (const [name, hours, dec] of [...bright, ...more]) {
    const near = catalogue.some(([ra, d, mag]) => mag < 3.5 && Math.hypot((ra - hours) * 15 * Math.cos((dec * Math.PI) / 180), d - dec) < 0.1);
    assert.ok(near, name);
  }
});

test('no star is named twice', () => {
  const names = [...bright, ...more].map(([name]) => name);
  assert.equal(new Set(names).size, names.length);
});
