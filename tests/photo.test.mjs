import test from 'node:test';
import assert from 'node:assert/strict';
import { activitiesFor } from '../src/explore.js';
import { BODIES } from '../src/bodies.js';
import { focuses } from '../src/field-notes.js';
import { angleOff, tapCounter } from '../src/panorama.js';
import { between, focusZoom, openingWidth, zoomAbout } from '../src/archive.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ' + b);

test('every place worth a closer look belongs to a photograph on show', () => {
  const ids = new Set([undefined, ...BODIES.map((b) => b.id)].flatMap((id) => activitiesFor(id)).flatMap((a) => a.records || []).map((r) => r.id));
  for (const [id, { at, span, label }] of Object.entries(focuses)) {
    assert.ok(ids.has(id), id);
    assert.ok(at.every((v) => v > 0 && v < 1) && span > 0 && span < 1 && label, id);
  }
});

test('a photograph opens whole and is never stretched far past its own size', () => {
  assert.equal(openingWidth(1440, 650, 2000, 2000), 650);
  assert.equal(openingWidth(390, 600, 2000, 1000), 390);
  assert.equal(openingWidth(1440, 650, 1000, 250), 1200);
  assert.equal(focusZoom(0.2, 1440, 650, 650), 5);
});

test('zooming keeps the detail under the finger where it is', () => {
  const width = 650, ratio = 1.5, at = [120, -80];
  const under = (v) => [v.x + at[0] / (width * v.zoom), v.y + (at[1] * ratio) / (width * v.zoom)];
  const from = { zoom: 1.4, x: 0.05, y: -0.1 }, to = zoomAbout(from, 3.7, at, width, ratio);
  under(from).forEach((v, i) => close(v, under(to)[i]));
  const half = between(from, to, 0.5);
  under(from).forEach((v, i) => close(v, under(half)[i]));
  assert.deepEqual(between(from, to, 0), from);
  close(between(from, to, 1).x, to.x);
});

test('the edge of a panorama is half its field of view away', () => close(angleOff(1, 62), 31));

test('two quick taps in one place count as two, a drag as none', () => {
  const taps = tapCounter(), e = (clientX, timeStamp) => ({ clientX, clientY: 0, timeStamp });
  const tap = (x, t, end = x) => (taps.down(e(x, t)), taps.up(e(end, t + 60)));
  assert.equal(tap(10, 0), 1);
  assert.equal(tap(14, 200), 2);
  assert.equal(tap(14, 400), 1);
  assert.equal(tap(200, 500), 1);
  assert.equal(tap(200, 2000), 1);
  assert.equal(tap(200, 2100, 260), 0);
});
