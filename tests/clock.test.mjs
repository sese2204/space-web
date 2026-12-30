import test from 'node:test';
import assert from 'node:assert/strict';
import { RANGE, eclipses, hidden, homecoming, localEclipse, lunarView, nextOver, seoul, shadowPoint, solarView } from '../src/clock.js';

const near = (a, b, margin) => assert.ok(Math.abs(a - b) <= margin, a + ' is not within ' + margin + ' of ' + b);

test('the overlap of two discs covers none, part or all of the sun', () => {
  assert.equal(hidden(2.1, 1), 0);
  assert.equal(hidden(0, 1.05), 1);
  near(hidden(0, 0.9), 0.81, 1e-12);
  near(hidden(1, 1), 0.391, 0.001);
});

test('the 2035 eclipse is total at Goseong but not in Seoul', () => {
  const { peak, place } = homecoming;
  assert.equal(localEclipse(peak, place).kind, 'total');
  assert.equal(solarView(peak, place).covered, 1);
  const city = localEclipse(peak, seoul);
  assert.equal(city.kind, 'partial');
  // The drawn sky must agree with the library's own figure.
  near(solarView(city.peak, seoul).covered, city.covered, 0.005);
});

test('the shadow axis lands where the eclipse is greatest', () => {
  const [solar] = eclipses(Date.UTC(2035, 8, 1));
  assert.equal(solar.kind, 'total');
  const at = shadowPoint(solar.peak);
  near(at.lat, solar.lat, 0.5);
  near(at.lon, solar.lon, 0.5);
});

test('the next eclipse over Seoul is above the horizon', () => {
  const next = nextOver(seoul, Date.UTC(2027, 0, 1));
  assert.equal(new Date(next.peak).toISOString().slice(0, 10), '2030-06-01');
  assert.ok(solarView(next.peak, seoul).altitude > 0);
});

test('the moon is wholly inside the umbra during a total lunar eclipse', () => {
  const lunar = eclipses(Date.UTC(2028, 11, 1))[1];
  assert.equal(lunar.kind, 'total');
  const view = lunarView(lunar.peak);
  assert.ok(Math.hypot(view.x, view.y) + 1 < view.umbra);
  assert.ok(view.penumbra > view.umbra);
});

test('eclipses can be found at both ends of the range', () => {
  for (const ms of RANGE) for (const found of eclipses(ms)) assert.ok(found.peak >= ms);
});
