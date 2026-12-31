import test from 'node:test';
import assert from 'node:assert/strict';
import { place } from '../src/overlay.js';
import { apart, starName } from '../src/gaze.js';
import { rainfall, seamless } from '../src/instruments.js';

const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const near = (a, b, within = 1e-6) => assert.ok(Math.abs(a - b) < within, `${a} is not ${b}`);

test('a photograph fills the view and keeps its focus as near the middle as it can', () => {
  const wide = place({ size: [1344, 1080], focus: [560, 600] }, 1440, 829);
  near(wide.scale, 1440 / 1344);
  near(wide.x, 0);
  assert.ok(wide.y <= 0 && wide.y + 1080 * wide.scale >= 829);
  near(wide.centre[1], 600);
  // The pixel in the middle and the span describe the same placing.
  near(wide.x + wide.centre[0] * wide.scale, 720);
  near(wide.span * wide.scale, 829);
  const tall = place({ size: [1920, 1920], focus: [1090, 1230] }, 390, 786);
  near(tall.scale, 786 / 1920);
  near(tall.centre[0], 1090);
  near(tall.centre[1], 960);
});

test('a photograph is drawn smaller when filling the view would cut off what matters', () => {
  const photo = { size: [1024, 1024], keep: [92, 92, 932, 932], focus: [512, 512] };
  for (const [w, h] of [[1440, 829], [390, 786], [844, 320]]) {
    const { scale, x, y } = place(photo, w, h);
    assert.ok(x + 92 * scale >= -1e-6 && x + 932 * scale <= w + 1e-6);
    assert.ok(y + 92 * scale >= -1e-6 && y + 932 * scale <= h + 1e-6);
    near(x + 512 * scale, w / 2);
  }
});

test('rain fills its loop without clipping, and a folded loop has no step at its seam', () => {
  const rain = rainfall(8000, 4, seeded(5));
  assert.equal(rain.length, 32000);
  assert.ok(rain.every(Number.isFinite));
  const loud = rain.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  assert.ok(loud > 0.1 && loud < 2, loud);
  const ramp = Float32Array.from({ length: 1000 }, (_, i) => i), loop = seamless(ramp, 100);
  assert.equal(loop.length, 900);
  assert.ok(Math.abs(loop[0] - loop[899]) < 2); // plays on from the last sample
});

test('the brightest star in sight is called by name, by figure, or by brightness', () => {
  assert.equal(starName([5.278, 46, 0.08]), '카펠라');
  assert.equal(starName([1.43, 60.24, 2.7]), '카시오페이아자리의 별');
  assert.equal(starName([0, -80, 3.94]), '3.9등급 별');
  near(apart([0, 0], [6, 0]), 90, 1e-3);
});
