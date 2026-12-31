import test from 'node:test';
import assert from 'node:assert/strict';
import { reachOf, shadowLean } from '../src/gaze.js';
import { RANGE, dateLink, eclipses, hidden, homecoming, localEclipse, lunarView, nextOver, noon, seoul, shadowPoint, sightings, solarPace, solarView } from '../src/clock.js';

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

test('a day keeps the eclipse that happened that morning', () => {
  // The link opens at noon in Korea, two hours after totality at Goseong.
  const [first] = sightings(noon('2035-09-02'));
  assert.equal(first.star, true);
  assert.equal(first.past, false);
  assert.ok(sightings(noon('2035-09-02')).some((e) => !e.lunar && !e.star));
  // Later on it moves to the end of the list, still there to be seen again.
  const later = sightings(noon('2035-09-03'));
  assert.equal(later.at(-1).star, true);
  assert.equal(later.at(-1).past, true);
  assert.equal(later.filter((e) => e.peak === homecoming.peak).length, 1);
});

test('a visible lunar eclipse is listed ahead of a penumbral one', () => {
  const kinds = sightings(noon('2027-02-01')).filter((e) => e.lunar).map((e) => e.kind);
  assert.equal(kinds.length, 2);
  assert.notEqual(kinds[0], 'penumbral');
  assert.equal(kinds[1], 'penumbral');
});

test('date links reach both ends of the range and say when they cannot', () => {
  const now = noon('2026-12-31');
  for (const day of ['19000101', '21001231', '20240229']) {
    const link = dateLink(day, now);
    assert.equal(link.notice, '');
    assert.ok(link.ms >= RANGE[0] && link.ms <= RANGE[1]);
  }
  for (const day of ['20351399', '20270230', '99999999']) {
    const link = dateLink(day, now);
    assert.equal(link.ms, now);
    assert.match(link.notice, /없는 날짜/);
  }
  assert.match(dateLink('18000101', now).notice, /1900년 1월 1일로/);
  assert.match(dateLink('21010101', now).notice, /2100년 12월 31일로/);
  assert.deepEqual(dateLink('0.3', now), { ms: now, notice: '' });
});

test('the eclipse sky never shows more than a strip of land', () => {
  const frame = { lift: 0.09, half: 0.5, moon: false };
  for (const zoom of [1, 2, 3]) {
    // World height at the bottom edge when the view is pushed down all the way.
    const edge = (-frame.half + reachOf(zoom, frame).tilt[0]) / zoom + frame.lift * (1 - 1 / zoom);
    // Hills reach about 0.11 above the resting edge; below them is land.
    near((-frame.half + 0.11 - edge) * zoom, 0.22, 1e-9);
  }
});

test('an eclipse where the sun only grazes the horizon still has a place to see it', () => {
  const [solar] = eclipses(Date.UTC(1974, 11, 10));
  assert.equal(new Date(solar.peak).toISOString().slice(0, 10), '1974-12-13');
  const seen = localEclipse(solar.peak, shadowPoint(solar.peak));
  assert.equal(seen.peak, solar.peak);
  near(seen.covered, 0.76, 0.02);
  // The other side of the world is in the dark.
  assert.equal(localEclipse(solar.peak, { lat: -66.8, lon: 110.6 }), null);
});

test('an eclipse is followed from an untouched sun to an untouched sun', () => {
  const visible = [[homecoming.peak, homecoming.place], [homecoming.peak, seoul], [nextOver(seoul, Date.UTC(2027, 0, 1)).peak, seoul]];
  const [annular] = eclipses(Date.UTC(2027, 0, 1));
  visible.push([annular.peak, { lat: annular.lat, lon: annular.lon }]);
  for (const [peak, place] of visible) {
    const seen = localEclipse(peak, place);
    for (const [u, half] of [[-1, seen.before], [1, seen.after]]) {
      const end = seen.peak + solarPace(u, seen.total, half);
      assert.equal(solarView(end, place).covered, 0);
      // It stops as the moon lets go, not long afterwards.
      assert.ok(solarView(end - u * 60000, place).covered > 0);
    }
  }
  const { before, after } = localEclipse(homecoming.peak, homecoming.place);
  assert.ok(after > before);
});

test('eclipse time only runs forward and slows as totality begins and ends', () => {
  const { total, after } = localEclipse(homecoming.peak, homecoming.place);
  near(total / 1000, 55, 10);
  for (const length of [0, 5000, total, 225000]) {
    near(solarPace(0, length, after), 0, 1e-6);
    near(solarPace(1, length, after), after, 1e-6);
    for (let u = -1; u < 1; u += 0.01) assert.ok(solarPace(u + 0.01, length, after) > solarPace(u, length, after));
  }
  const speed = (u) => solarPace(u + 0.005, total, after) - solarPace(u - 0.005, total, after);
  assert.ok(speed(0.26) < speed(0) && speed(0.26) < speed(0.4));
});

test('a close view leans to the bitten side of the moon, not away from a red one', () => {
  const [x, y] = shadowLean({ x: 0, y: -3.4, umbra: 2.6 }, 0.25, 2.6);
  near(x, 0, 1e-12);
  assert.ok(y > 0.2 && y < 0.4);
  for (const v of shadowLean({ x: 0.5, y: 1, umbra: 2.6 }, 0.25, 2.6)) near(v, 0, 1e-12);
  for (const v of shadowLean({ x: 0, y: -3.4, umbra: 2.6 }, 0.25, 1)) near(v, 0, 1e-12);
});
