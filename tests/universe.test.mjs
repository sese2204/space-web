import test from 'node:test';
import assert from 'node:assert/strict';
import { position } from '../src/clock.js';
import { longitude } from '../src/orbits.js';
import { dateFault, joinDate } from '../src/birth-date.js';
import { neighbors } from '../src/data/neighbors.js';
import { YEAR, birthMoment, birthStar, josa, lifetime, lightMinutes, moonOn, wanderersOver } from '../src/starlight.js';

const planets = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];

test('overview longitudes stay within 1.5 degrees of the full ephemeris', () => {
  for (const name of planets)
    for (const year of [1905, 1950, 1988, 2000, 2026, 2060]) {
      const ms = Date.UTC(year, 4, 17);
      const exact = position(name[0].toUpperCase() + name.slice(1), ms).longitude;
      const gap = Math.abs(Math.atan2(Math.sin(longitude(name, ms) - exact), Math.cos(longitude(name, ms) - exact)));
      assert.ok((gap * 180) / Math.PI < 1.5, name + ' ' + year + ' ' + (gap * 180) / Math.PI);
    }
});

test('birthdays accept real past dates only', () => {
  const now = Date.UTC(2026, 11, 22, 3);
  assert.equal(birthMoment('1998-05-17', now), Date.UTC(1998, 4, 17, 12));
  assert.ok(birthMoment('2026-12-22', now));
  for (const bad of ['', '1998-02-30', '2026-12-23', '1899-01-01', 'x']) assert.equal(birthMoment(bad, now), null, bad);
});

test('the birth star is the closest match to one lifetime of light travel', () => {
  const now = Date.UTC(2026, 11, 22);
  const vega = birthStar(now - 25.04 * YEAR, now);
  assert.match(vega.name, /베가/);
  assert.ok(Math.abs(vega.ageThen) < 0.05);
  assert.ok(vega.next.year >= 2026);
  assert.equal(birthStar(now, now).name, '알파 센타우리');
  for (let i = 1; i < neighbors.length; i++) assert.ok(neighbors[i][0] >= neighbors[i - 1][0]);
  // Every age from 10 to 121 has a star within three years.
  for (let age = 10; age <= 121; age++)
    assert.ok(Math.abs(birthStar(now - age * YEAR, now).ageThen) < 3, String(age));
});

test('moon phases match known new, full and quarter moons', () => {
  assert.equal(moonOn(Date.UTC(2024, 3, 8, 18)).name, '삭'); // total solar eclipse
  assert.equal(moonOn(Date.UTC(2025, 2, 14, 7)).name, '보름달'); // total lunar eclipse
  assert.ok(moonOn(Date.UTC(2025, 2, 14, 7)).lit > 0.99);
  assert.equal(moonOn(Date.UTC(2024, 3, 15, 19)).name, '상현달');
});

test('objects reported in the sky are above the horizon with unit directions', () => {
  const seen = wanderersOver(Date.UTC(2025, 2, 14, 12));
  assert.ok(seen.some((s) => s.id === 'Moon')); // a full moon is up at 9 pm
  for (const s of seen) {
    assert.ok(s.at[1] > 0);
    assert.ok(Math.abs(Math.hypot(...s.at) - 1) < 1e-9);
  }
});

test('particles follow the final consonant and ignore aliases', () => {
  assert.equal(josa('라나', '을', '를'), '라나를');
  assert.equal(josa('직녀성(베가)', '을', '를'), '직녀성(베가)을');
  assert.equal(josa('하말', '이', '가'), '하말이');
});

test('the next star is never the one that has just arrived', () => {
  const now = Date.UTC(2026, 11, 22);
  for (let age = 1; age < 120; age += 0.5) {
    const s = birthStar(now - age * YEAR, now);
    assert.notEqual(s.next?.name, s.name);
  }
});

test('days lived count calendar days in Korea', () => {
  assert.equal(lifetime(Date.UTC(2026, 11, 21, 12), Date.UTC(2026, 11, 22, 3)).days, 1);
  assert.equal(lifetime(Date.UTC(2026, 11, 21, 12), Date.UTC(2026, 11, 21, 13)).days, 0);
});

test('light reaches the giant planets in a plausible time', () => {
  for (let year = 1905; year < 2027; year += 7) {
    const ms = Date.UTC(year, 5, 1);
    const jupiter = lightMinutes('Jupiter', ms),
      saturn = lightMinutes('Saturn', ms);
    assert.ok(jupiter > 32 && jupiter < 54, 'jupiter ' + jupiter);
    assert.ok(saturn > 66 && saturn < 93, 'saturn ' + saturn);
  }
});

test('typed dates are padded before they are checked', () => {
  assert.equal(joinDate('1995', '3', '7'), '1995-03-07');
});

test('a mistyped date names the field that is wrong', () => {
  assert.equal(dateFault('2024', '02', '29'), null);
  assert.deepEqual(dateFault('2023', '2', '29'), { field: 2, text: '2023년 2월에는 29일이 없습니다.' });
  for (const [parts, field] of [
    [['198', '1', '1'], 0], [['1988', '', '1'], 1], [['1988', '13', '1'], 1], [['1988', '4', '31'], 2], [['1988', '4', ''], 2], [['1988', '4', '0'], 2],
  ]) assert.equal(dateFault(...parts).field, field, parts.join('-'));
});
