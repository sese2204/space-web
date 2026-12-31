import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crafts, collide, heading, place, step } from '../src/physics.js';
import { BOULDER_CELL, createShape } from '../src/ground-shape.js';
import { unpackHeights } from '../src/elevation.js';
import { cells, span } from '../src/terrain.js';
import { createDeal, hillSpots, rockSpots } from '../src/deal.js';
import { createBook, near2 } from '../src/errands.js';
import { createChain, createFeats, GATE, inOrder, layGates, through } from '../src/course.js';

const mars = { gravity: 3.71, drag: 0.4 }, craft = crafts.rover;
const shape = createShape('mars', await unpackHeights(readFileSync(new URL('../media/maps/mars.dem', import.meta.url)), cells + 1), span.mars);
const hills = hillSpots.map(([x, z, yaw]) => ({ x, z, yaw })), rockAt = ([x, , z]) => shape.rock(Math.floor(x / BOULDER_CELL), Math.floor(z / BOULDER_CELL));

/** Drives at full speed over a hill from `back` metres behind it. Returns the longest time off the ground near it. */
function leap({ x, z, yaw }, back, side) {
  const s = Math.sin(yaw), c = Math.cos(yaw), body = place(craft, shape.track, x - s * back + c * side, z - c * back - s * side, yaw);
  let air = 0, best = 0, near = false;
  for (let i = 0; i < 16 * 60; i++) {
    const to = Math.atan2(x + s * 70 - body.at[0], z + c * 70 - body.at[2]) - heading(body.q), off = Math.atan2(Math.sin(to), Math.cos(to));
    step(craft, body, { drive: 1, fast: Math.abs(off) < 0.5, steer: Math.abs(off) > 0.08 ? Math.sign(off) : 0 }, mars, shape.track, 1 / 60);
    if (body.contacts) (air = 0), (near = near2(body.at[0], body.at[2], x, z) < 16);
    else if (near) best = Math.max(best, (air += 1 / 60));
    if (near2(body.at[0], body.at[2], x + s * 70, z + c * 70) < 8) break;
  }
  return best;
}

test('every marked hill throws a rover at full speed off the ground', () => {
  assert.ok(hills.length >= 12);
  for (const hill of hills) {
    const runs = [35, 60].flatMap((back) => [-1.5, 0, 1.5].map((side) => leap(hill, back, side))).sort((a, b) => a - b);
    assert.ok(runs[2] > 1.2, hill.x + ' ' + hill.z + ' ' + runs.map((n) => n.toFixed(1)).join(' '));
  }
});

test('every dealt rock is a large boulder, and gates lead past all four without standing in stones', () => {
  for (const spot of rockSpots.pool) assert.ok(rockAt(spot)?.r > 1, spot.join());
  let seed = 3;
  const deal = createDeal(rockSpots, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 12; k++) {
    const rocks = deal().map(rockAt), gates = layGates(shape, { x: 0, z: 0 }, rocks, hills);
    assert.equal(new Set(rocks).size, 4);
    assert.ok(gates.length >= 9 && gates.length <= 50, String(gates.length));
    for (const g of gates) for (const side of [-GATE, 0, GATE]) {
      const x = g.x + Math.cos(g.yaw) * side, z = g.z - Math.sin(g.yaw) * side, rock = shape.rock(Math.floor(x / BOULDER_CELL), Math.floor(z / BOULDER_CELL));
      assert.ok(!rock || rock.r < 0.36 || near2(rock.x, rock.z, x, z) > rock.r);
    }
    // Something to steer for is never far on the way from one rock to the next.
    let from = { x: 0, z: 0 };
    for (const rock of inOrder(rocks)) {
      const far = near2(from.x, from.z, rock.x, rock.z);
      if (far > 90) assert.ok([...gates, ...hills].some((g) => near2(g.x, g.z, (from.x + rock.x) / 2, (from.z + rock.z) / 2) < Math.max(70, far / 2)));
      from = rock;
    }
  }
});

test('a gate counts from either side, between its poles only', () => {
  const gate = { x: 10, z: 10, yaw: Math.PI / 2 };
  assert.ok(through(gate, [9, 11], [11, 11]) && through(gate, [11, 9], [9, 8]));
  assert.ok(!through(gate, [9, 15], [11, 15]) && !through(gate, [7, 10], [9, 10]) && !through(gate, [9, 10], [9, 10]));
  const row = createChain();
  assert.deepEqual([0, 5, 11, 30].map(row), [1, 2, 3, 1]);
});

test('bests are kept, and told once', () => {
  const kept = new Map(), book = createBook({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }), feats = createFeats(book, 'mars');
  assert.ok(!feats.leap(0.5) && feats.leap(1.4) && !feats.leap(1.42) && !feats.leap(1.1) && feats.leap(1.6));
  assert.equal(feats.now.last, 1.6);
  const told = [20, 50, 60, 55, 40, 20, 61, 30].map((v) => feats.drive(v, 40));
  assert.deepEqual(told, [0, 0, 0, 0, 60, 0, 0, 61]);
  const next = createFeats(createBook({ getItem: (k) => kept.get(k) ?? null, setItem() {} }), 'mars');
  assert.deepEqual([next.best.air, next.best.pace], [1.6, 61]);
  assert.ok(next.best.range >= 200 && next.best.range <= 320);
});

test('craft that meet do not share a place: the light one flies, the firm one stays', () => {
  const at = (x, v = 0) => ({ at: [x, 1, 0], v: [v, 0, 0], asleep: true, landed: true, still: 1 });
  const rover = at(0, 12), heli = at(1.5);
  assert.ok(collide(rover, heli, 2.2, [1025, 1.8]) === 12);
  assert.ok(heli.v[0] > 12 && rover.v[0] > 11.5 && !heli.asleep);
  assert.ok(Math.abs(heli.at[0] - rover.at[0]) >= 2.2 - 1e-9);
  const fast = at(0, 12), lander = at(2);
  collide(fast, lander, 3.1, [1025, Infinity]);
  assert.ok(fast.v[0] < 0 && lander.v[0] === 0 && lander.at[0] === 2 && lander.asleep && fast.at[0] < -1);
  assert.equal(collide(at(0), at(9), 3, [1, 1]), 0);
  assert.equal(collide(at(0), { ...at(1), at: [1, 9, 0] }, 3, [1, 1]), 0);
  // Side by side without moving they only make room.
  const still = at(0);
  assert.equal(collide(still, at(1), 2, [1, 1]), 0);
  assert.ok(still.asleep);
});
