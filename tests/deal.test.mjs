import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeal, iceSpots, rockSpots, toolSpots, tour } from '../src/deal.js';

for (const [name, spots] of Object.entries({ toolSpots, iceSpots, rockSpots })) {
  test(name + ': rounds change places but not length', () => {
    let seed = 5;
    const deal = createDeal(spots, () => (seed = (seed * 16807) % 2147483647) / 2147483647), seen = new Set();
    let last = [];
    for (let i = 0; i < 200; i++) {
      const set = deal();
      assert.equal(new Set(set).size, spots.count);
      assert.ok(Math.abs(tour(spots.start, set) / spots.length - 1) <= 0.02);
      assert.ok(set.filter((p) => last.includes(p)).length <= spots.count / 2);
      set.forEach((p) => seen.add(p));
      last = set;
    }
    assert.equal(seen.size, spots.pool.length, 'every place gets used');
  });

  test(name + ': any round can be followed by another', () => {
    for (const first of [0, 0.25, 0.5, 0.75, 0.999]) {
      const picks = [first, 0];
      const deal = createDeal(spots, () => picks.shift());
      deal();
      assert.ok(deal());
    }
  });
}

test('a tour always heads for the nearest place left', () => {
  assert.equal(tour([0, 0, 0], [[10, 0, 0], [1, 0, 0], [-2, 0, 0]]), 1 + 3 + 12);
});
