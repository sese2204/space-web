import test from 'node:test';
import assert from 'node:assert/strict';
import { YEAR, birthCards, birthMoment, dayFacts, lightReach, shuffle, skyFrame, whereabouts } from '../src/starlight.js';
import { cardFile, shareData } from '../src/birth-card.js';
import { layout } from '../src/birth-deck.js';

const now = Date.UTC(2026, 11, 31, 3); // noon in Korea
const cardsOf = (date) => birthCards(dayFacts(birthMoment(date, now), now));
const card = (date, id) => cardsOf(date).find((c) => c.id === id);

test('every birthday since 1905 fills five different cards', () => {
  for (let ms = Date.UTC(1905, 0, 1, 12); ms < now; ms += 37 * 86400000) {
    const cards = birthCards(dayFacts(ms, now));
    assert.equal(new Set(cards.map((c) => c.id)).size, 5);
    assert.equal(new Set(cards.map((c) => c.name)).size, 5);
    for (const c of cards) {
      assert.ok(c.title && c.line && c.facts.length >= 2 && c.facts.length <= 5, c.id);
      assert.doesNotMatch(JSON.stringify(c), /undefined|NaN|null/, new Date(ms).toISOString() + c.id);
    }
  }
});

test('cards of one birthday do not change, and neighbours a day apart differ', () => {
  assert.deepEqual(cardsOf('1995-03-12'), cardsOf('1995-03-12'));
  assert.notEqual(card('1995-03-12', 'giant').planet, card('1995-03-13', 'giant').planet);
  assert.notDeepEqual(card('1995-03-12', 'moon').facts, card('1995-03-13', 'moon').facts);
});

test('only truly rare days are marked', () => {
  assert.equal(card('2022-05-16', 'moon').rare, '보름에 태어남');
  assert.equal(card('2000-02-29', 'giant').rare, '윤일에 태어남');
  assert.equal(card('1995-03-12', 'moon').rare, undefined);
  assert.equal(card('2004-02-28', 'giant').rare, undefined);
});

test('a night without planets says so, and names the moon when it is up', () => {
  const night = card('2022-05-16', 'sky');
  assert.equal(night.title, '달만 뜬 밤');
  assert.match(night.line, /지평선 아래/);
});

test('a star without a name of its own is shown under its constellation', () => {
  const star = card('2006-08-15', 'star');
  assert.equal(star.title, '에리다누스자리');
  assert.ok(star.quiet);
  assert.ok(!card('1958-10-21', 'star').quiet);
});

test('a newborn and the oldest traveller still get every card', () => {
  assert.deepEqual(card('2026-12-31', 'moon').facts[2], ['태어난 날', '오늘']);
  assert.equal(card('2026-12-31', 'star').name, '가장 가까운 별');
  const day = dayFacts(now - 130 * YEAR, now);
  assert.equal(day.star.next, undefined);
  assert.equal(birthCards(day).length, 5);
});

test('today counts as a birthday from midnight in Korea', () => {
  const midnight = Date.UTC(2026, 11, 31, 15);
  assert.ok(birthMoment('2027-01-01', midnight));
  assert.equal(birthMoment('2027-01-01', midnight - 1), null);
});

test('the readout after looking back is the age of the light, not the star', () => {
  assert.equal(lightReach({ age: 31.8, life: { days: 11617 } }), '약 31.8광년');
  assert.equal(lightReach({ age: 0.01, life: { days: 3 } }), '빛으로 3일 거리');
  assert.match(whereabouts({ ageThen: 0.1 }), /바로 지금/);
  assert.match(whereabouts({ ageThen: 0.4 }), /지났습니다/);
  assert.match(whereabouts({ ageThen: -2.1 }), /2년 뒤/);
});

test('the pole stands over Seoul at its latitude, due north', () => {
  const [origin, pole, side] = skyFrame(Date.UTC(1995, 2, 12, 12));
  assert.ok(Math.abs(Math.asin(pole[1]) * (180 / Math.PI) - 37.57) < 0.1);
  assert.ok(Math.abs(pole[0]) < 1e-3 && pole[2] < 0);
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  for (const [a, b] of [[origin, pole], [pole, side], [side, origin]]) assert.ok(Math.abs(dot(a, b)) < 1e-6);
});

test('shuffling keeps every card and leaves the list alone', () => {
  const list = [1, 2, 3, 4, 5],
    seen = new Set();
  for (let i = 0; i < 300; i++) {
    const mixed = shuffle(list);
    assert.deepEqual([...mixed].sort(), list);
    seen.add(mixed[0]);
  }
  assert.equal(seen.size, 5);
  assert.deepEqual(list, [1, 2, 3, 4, 5]);
});

test('a file names the birthday and card; a share never names the date', () => {
  const ms = birthMoment('1995-03-12', now);
  assert.equal(cardFile(ms, { name: '그날의 달' }), 'Exoscape-1995-03-12-그날의-달.png');
  const url = 'https://example.test/#trip/system/birthday';
  const all = shareData('file', url, () => true);
  assert.equal(all.url, url);
  const noUrl = shareData('file', url, (d) => !d.url);
  assert.ok(noUrl.text.endsWith(url) && !noUrl.url);
  assert.deepEqual(shareData('file', url, (d) => !d.text), { files: ['file'] });
  assert.equal(shareData('file', url, () => false), null);
  assert.doesNotMatch(all.text, /\d/);
});

test('cards stay inside the window on a desk, a phone and a phone on its side', () => {
  for (const [width, height] of [[1440, 830], [390, 780], [844, 320], [320, 500]])
    for (const mode of ['fan', 'all']) {
      const { w, h, hero, spots } = layout(mode, width, height);
      assert.ok(w + Math.abs(hero.x) * 2 <= width && h + Math.abs(hero.y) * 2 <= height, width + ' hero');
      for (const s of spots) {
        const turn = (Math.abs(s.turn) * Math.PI) / 180,
          half = [(w * Math.cos(turn) + h * Math.sin(turn)) / 2, (h * Math.cos(turn) + w * Math.sin(turn)) / 2].map((n) => n * s.scale);
        assert.ok(Math.abs(s.x) + half[0] <= width / 2 + 6 && Math.abs(s.y) + half[1] <= height / 2, [width, height, mode].join());
      }
    }
});
