import test from 'node:test';
import assert from 'node:assert/strict';
import { crafts, flare, guide, place, step, turn, verdict } from '../src/physics.js';
import { boulder, BOULDER_CELL, createShape, inventGround } from '../src/ground-shape.js';
import { bonus, boulderGroup, clocked, createBook, doneCount, findGoals, findShots, furnish, landingScore, lines, mineralOf, minerals, near2, nextStop, photoScore, spotOf, startTour, worded, worth } from '../src/errands.js';

const flat = () => 0;
const worlds = { moon: { gravity: 1.62, drag: 0 }, mars: { gravity: 3.71, drag: 0.4 }, venus: { gravity: 8.87, drag: 3 }, mercury: { gravity: 3.7, drag: 0 } };
const run = (craft, body, input, world, seconds, ground = flat) => {
  let hit = 0;
  for (let i = 0; i < seconds * 60; i++) {
    step(craft, body, input, world, ground, 1 / 60);
    hit = Math.max(hit, body.hit);
  }
  return hit;
};
const idle = { x: 0, z: 0, up: 0 };

test('an assisted flyer hovers when the controls are released', () => {
  for (const [name, world] of [['eagle', 'moon'], ['viking', 'mars'], ['viking', 'venus'], ['viking', 'mercury'], ['heli', 'mars']]) {
    const craft = crafts[name], body = place(craft, flat, 0, 0, 0, 50);
    run(craft, body, idle, worlds[world], 8);
    assert.ok(Math.hypot(...body.v) < 0.2, name + ' ' + world);
    assert.ok(Math.abs(body.at[1] - craft.stand - 50) < 2, name + ' ' + world);
  }
});

test('a slow descent lands upright and a free fall crashes', () => {
  for (const [name, world] of [['eagle', 'moon'], ['viking', 'mars'], ['viking', 'venus'], ['viking', 'mercury']]) {
    const craft = crafts[name];
    const soft = place(craft, flat, 0, 0, 0, 12), speed = run(craft, soft, { ...idle, up: -0.15 }, worlds[world], 14);
    assert.ok(soft.landed && soft.tilt < 0.05, name + ' ' + world);
    assert.ok(['perfect', 'soft'].includes(verdict(craft, speed)), speed);
  }
  const fall = place(crafts.eagle, flat, 0, 0, 0, 60);
  assert.equal(verdict(crafts.eagle, run(crafts.eagle, fall, { ...idle, manual: true }, worlds.moon, 12)), 'crash');
});

test('automatic landing reaches its target on every world', () => {
  for (const [name, world] of [['eagle', 'moon'], ['viking', 'mars'], ['viking', 'venus'], ['viking', 'mercury'], ['heli', 'mars']])
    for (const dt of [1 / 60, 0.1]) {
      const craft = crafts[name], body = place(craft, flat, 0, 0, 2.2, 120), to = { x: 25, z: -20 };
      body.v = [11, -2, -8];
      let hit = 0;
      for (let t = 0; t < 70 && !body.landed; t += dt) {
        step(craft, body, guide(craft, body, to, worlds[world], flat), worlds[world], flat, dt);
        hit = Math.max(hit, body.hit);
      }
      assert.ok(body.landed && body.tilt < 0.05, name + ' ' + world);
      assert.ok(Math.hypot(body.at[0] - to.x, body.at[2] - to.z) < 5, name + ' ' + world);
      assert.notEqual(verdict(craft, hit), 'crash');
    }
});

test('without air a free fall matches the square law', () => {
  const body = place(crafts.eagle, flat, 0, 0, 0, 500);
  body.fuel = 0;
  run(crafts.eagle, body, idle, worlds.moon, 10);
  assert.ok(Math.abs(500 + crafts.eagle.stand - body.at[1] - 0.5 * 1.62 * 100) < 0.5);
});

test('the rover drives forwards, turns towards the stick and brakes', () => {
  const craft = crafts.rover, body = place(craft, flat, 0, 0);
  run(craft, body, { drive: 1 }, worlds.mars, 4);
  assert.ok(body.at[2] > 15 && Math.abs(body.at[0]) < 0.5);
  run(craft, body, { drive: 1, steer: 1 }, worlds.mars, 1);
  assert.ok(turn(body.q, [0, 0, 1])[0] > 0.2);
  run(craft, body, { brake: true }, worlds.mars, 4);
  assert.ok(Math.hypot(...body.v) < 0.05);
});

test('boulders stay inside their square and generated ground starts level', () => {
  for (const site of ['mars', 'moon', 'venus', 'mercury'])
    for (let i = -20; i < 20; i++)
      for (let j = -20; j < 20; j++) {
        const r = boulder(site, i, j);
        if (r) assert.ok(r.x - r.r >= i * BOULDER_CELL && r.x + r.r <= (i + 1) * BOULDER_CELL && r.z - r.r >= j * BOULDER_CELL && r.z + r.r <= (j + 1) * BOULDER_CELL);
      }
  for (const site of ['venus', 'mercury']) {
    const shape = createShape(site, inventGround(site), 1800);
    assert.ok(Math.abs(shape.base(0, 0)) < 0.01);
    assert.ok(Number.isFinite(shape.height(5000, -5000)));
  }
});

test('boost is faster and a released flyer stops within a few seconds', () => {
  for (const [name, world] of [['eagle', 'moon'], ['viking', 'mars'], ['heli', 'mars']]) {
    const craft = crafts[name], reach = (fast) => {
      const body = place(craft, flat, 0, 0, 0, 60);
      run(craft, body, { x: 0, z: 1, up: 0, fast }, worlds[world], 6);
      return body;
    };
    const slow = reach(false), quick = reach(true);
    assert.ok(quick.v[2] > slow.v[2] * 1.3, name);
    run(craft, slow, idle, worlds[world], 5);
    assert.ok(Math.hypot(slow.v[0], slow.v[2]) < 0.6, name);
  }
});

test('the rover turns briskly at speed without tipping', () => {
  const body = place(crafts.rover, flat, 0, 0);
  run(crafts.rover, body, { drive: 1 }, worlds.mars, 4);
  let turned = 0;
  for (let i = 0; i < 60; i++) {
    step(crafts.rover, body, { drive: 1, steer: 1 }, worlds.mars, flat, 1 / 60);
    turned += body.w[1] / 60;
    assert.ok(body.tilt < 0.3);
  }
  assert.ok(turned > 0.5 && turned < 1.6, String(turned));
});

test('a rover runs faster downhill, brakes there, and never past a limit', () => {
  const craft = crafts.rover, slopes = (k) => (x, z) => -z * k, top = (k, input = { drive: 1, fast: true }) => {
    const body = place(craft, slopes(k), 0, 0);
    run(craft, body, input, worlds.mars, 9, slopes(k));
    return [body, Math.hypot(...body.v)];
  };
  const [, level] = top(0), [hill, down] = top(0.2), [, steep] = top(0.6), [, up] = top(-0.2);
  assert.ok(down > level * 1.2 && up < level, [up, level, down].join(' '));
  assert.ok(steep < level * 1.8, String(steep));
  assert.ok(hill.tilt < 0.5);
  run(craft, hill, { drive: 0, brake: true }, worlds.mars, 6, slopes(0.2));
  assert.ok(Math.hypot(...hill.v) < 0.5);
});

const pairs = [['eagle', 'moon'], ['viking', 'mars'], ['viking', 'venus'], ['viking', 'mercury'], ['heli', 'mars']];

test('holding down lands safely; diving with boost, or by hand, crashes', () => {
  for (const [name, world] of pairs) {
    const craft = crafts[name], drop = (input) => {
      const body = place(craft, flat, 0, 0, 0, 60);
      return [body, run(craft, body, input, worlds[world], 30)];
    };
    const [body, speed] = drop({ ...idle, up: -1 });
    assert.ok(body.landed && !body.thrust, name + ' ' + world);
    assert.ok(verdict(craft, speed) !== 'crash' && speed < craft.soft, name + ' ' + world + ' ' + speed);
    assert.equal(verdict(craft, drop({ ...idle, up: -1, fast: true })[1]), 'crash', name + ' ' + world);
    assert.equal(verdict(craft, drop({ ...idle, manual: true })[1]), 'crash', name + ' ' + world);
  }
});

test('the assisted descent slows down towards the ground', () => {
  for (const [name, world] of pairs) {
    const at = [40, 20, 10, 2, 0].map((gap) => flare(crafts[name], worlds[world], gap));
    assert.deepEqual([...at].sort((a, b) => b - a), at);
    assert.ok(at.at(-1) < crafts[name].soft * 0.5);
  }
});

test('a landing on a stone or a slope still ends, and then nothing creeps', () => {
  const grounds = {
    stone: (x, z) => (Math.hypot(x - 1, z - 0.6) < 0.9 ? 0.45 : 0),
    slope: (x, z) => x * 0.22 + z * 0.1,
    ridge: (x) => -Math.abs(x) * 0.18,
  };
  for (const [name, world] of pairs)
    for (const [kind, ground] of Object.entries(grounds)) {
      const craft = crafts[name], body = place(craft, ground, 0, 0, 0.4, 8);
      run(craft, body, { ...idle, up: -1 }, worlds[world], 20, ground);
      assert.ok(body.landed, [name, world, kind, body.tilt].join(' '));
      const was = [...body.at];
      run(craft, body, idle, worlds[world], 10, ground);
      assert.ok(Math.hypot(...body.at.map((n, i) => n - was[i])) < 0.02, [name, world, kind].join(' '));
      // And it can leave again.
      run(craft, body, { ...idle, up: 1 }, worlds[world], 4, ground);
      assert.ok(body.gap > 4, [name, world, kind].join(' '));
    }
});

test('a wreck comes to rest', () => {
  const body = place(crafts.eagle, flat, 0, 0, 0, 0.5);
  Object.assign(body, { broken: true, lost: [2, 3], v: [6, -8, 2], w: [1.5, 1, -2] });
  run(crafts.eagle, body, idle, worlds.moon, 40);
  assert.ok(body.asleep && Math.hypot(...body.v) === 0);
});

test('a boosted dive is quicker than a plain descent, in thick air too', () => {
  for (const [name, world] of pairs) {
    const craft = crafts[name], sink = (fast) => {
      const body = place(craft, flat, 0, 0, 0, 200);
      run(craft, body, { ...idle, up: -1, fast }, worlds[world], 4);
      return -body.v[1];
    };
    assert.ok(sink(true) >= sink(false), name + ' ' + world);
    if (world === 'venus') assert.ok(sink(true) > sink(false) * 1.8, String(sink(true)));
  }
});

const invented = createShape('mercury', inventGround('mercury'), 1800);
test('every stop gets a level pad, a rock to aim at and a stone, clear of the old stage', () => {
  const goals = [{ x: 0, z: 0, name: 'stage' }, ...findGoals(invented, 840)], { stops, extras } = furnish(invented, goals, true);
  assert.equal(stops.length, 5);
  for (const g of stops) {
    assert.ok(g.rock.r > 0.4);
    assert.ok(near2(g.pad.x, g.pad.z, 0, 0) > 17 && near2(g.stone.x, g.stone.z, 0, 0) > 13);
  }
  assert.ok(extras.length >= 6 && goals[0].pad === undefined);
});

test('stops can be done in any order and the nearest open one is next', () => {
  const at = (x) => ({ pad: { x, z: 0 }, stone: { x, z: 0 }, rock: { x, z: 0 } }), stops = [at(0), at(100), at(200)];
  const tour = startTour(stops, 'walk', 190, 0);
  assert.equal(tour.aim, 2);
  // Halfway between two stops the marker does not flicker.
  assert.equal(nextStop(stops, tour, 149, 0), 2);
  assert.equal(nextStop(stops, tour, 110, 0), 1);
  assert.equal(startTour(stops, 'lander', 190, 0, 0).aim, 0);
  tour.done[2] = 1;
  assert.equal(nextStop(stops, tour, 190, 0), 1);
  assert.equal(doneCount(tour), 1);
  assert.equal(nextStop(stops, { ...tour, done: [1, 1, 1] }, 0, 0), -1);
});

test('scores reward a close, gentle landing and a centred, steady photograph', () => {
  const land = (...a) => landingScore(...a).points, photo = (...a) => photoScore(...a).points;
  assert.equal(land(0, 0.3, 6), 100);
  assert.ok(land(2, 1, 6) > land(8, 1, 6) && land(2, 1, 6) > land(2, 3, 6));
  assert.equal(land(0, 0.3, 6, true), 50);
  assert.equal(land(60, 9, 6), 0);
  assert.deepEqual([0, 0.5, 1, 3, -1].map(bonus), [10, 5, 0, 0, 10]);
  assert.equal(photo(0, 10, 0), 100);
  assert.ok(photo(5, 10, 0) < 80 && photo(0, 28, 0) < 100 && photo(0, 10, 5) < 90);
  // Every subject has a height of its own, and the parts add up to the whole.
  assert.ok(photo(0, 26, 0, 26) === 100 && photo(0, 9, 0, 26) < 90);
  for (const [off, speed] of [[1.2, 2.6], [7.3, 1.1], [0.3, 5]]) {
    const { points, near, soft } = landingScore(off, speed, 5.76), { points: all, frame, level, steady } = photoScore(off, 12, speed);
    assert.equal(near + soft, points);
    assert.equal(frame + level + steady, all);
  }
});

test('the record book keeps the best result, even without storage', () => {
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, book = createBook(storage);
  assert.ok(book.enter('mars', 'rover', 180) && !book.enter('mars', 'rover', 200) && book.enter('mars', 'rover', 150));
  assert.ok(book.enter('moon', 'lander', 70) && !book.enter('moon', 'lander', 60));
  assert.equal(createBook(storage).best('mars', 'rover'), 150);
  const none = createBook(undefined);
  assert.ok(none.enter('mars', 'heli', 5) && none.best('mars', 'heli') === 5 && none.best('mars', 'walk') === null);
  // One more stone outranks any time saved.
  const walk = (extras, spent) => worth({ unit: 'walk', done: [1, 1], extras: new Set(extras), spent });
  assert.ok(walk([1], 400) > walk([], 60) && walk([1], 300) > walk([1], 400));
  assert.equal(worded('walk', walk([1], 75)), '표본 3개 · 1분 15초');
});

test('touching the ground with hands off ends the hover, but only then', () => {
  for (const [name, world] of pairs) {
    const craft = crafts[name], body = place(craft, flat, 0, 0, 0, 1);
    // Tapped down gently until a foot touches, then let go.
    for (let i = 0; i < 1200 && !body.contacts; i++) step(craft, body, { ...idle, up: i % 20 < 6 ? -0.4 : 0 }, worlds[world], flat, 1 / 60);
    run(craft, body, idle, worlds[world], 4);
    assert.ok(body.landed && !body.thrust, name + ' ' + world);
    const low = place(craft, flat, 0, 0, 0, 0.8);
    run(craft, low, idle, worlds[world], 6);
    assert.ok(!low.landed && low.gap > 0.4, name + ' ' + world);
  }
});

test('two tabs keep each other\u2019s records, and a minute never reads as 60 seconds', () => {
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, one = createBook(storage), two = createBook(storage);
  one.enter('moon', 'lander', 84);
  two.enter('mercury', 'lander', 80);
  assert.ok(!two.enter('moon', 'lander', 70));
  const later = createBook(storage);
  assert.deepEqual([later.best('moon', 'lander'), later.best('mercury', 'lander'), one.best('mercury', 'lander')], [84, 80, 80]);
  assert.deepEqual([59.6, 59.4, 119.7].map(clocked), ['1분 0초', '59초', '2분 0초']);
});

test('the helicopter has something to photograph at every stop', () => {
  const ground = createShape('mars', new Int16Array(513 * 513), 2068), sight = { x: -131, z: 165, name: 'pits' }, group = boulderGroup(ground, 260, [sight]);
  assert.ok(group.count >= 2 && group.wide > 1.6 && near2(group.x, group.z, 0, 0) < 270 && near2(group.x, group.z, sight.x, sight.z) > 80);
  const units = { rover: { body: { at: [0, 1, 0] } }, lander: { body: { at: [9, 1, 9], broken: true } } }, shots = findShots(ground, sight, units);
  assert.equal(shots.length, 4);
  assert.equal(shots[3].name, '추락한 착륙선');
  units.rover.body.at = [50, 1, 0]; // a craft is photographed where it stands now
  assert.equal(spotOf({ shot: shots[0], pad: {} }, 'heli').x, 50);
});

test('every stop holds another kind of rock, told apart by its light', () => {
  const stops = minerals.map((_, i) => ({ rock: { x: i, z: 0, kind: i / 9 } }));
  assert.equal(new Set(stops.map((g) => mineralOf(g.rock, stops))).size, minerals.length);
  // The ground forgets its boulders and makes them again: still the same rock.
  for (const g of stops) assert.equal(mineralOf({ ...g.rock }, stops), mineralOf(g.rock, stops));
  assert.ok(minerals.includes(mineralOf({ kind: 0.77 }, stops)));
  for (const m of minerals) assert.equal(m.glow.length, lines.length);
  assert.equal(new Set(minerals.map((m) => m.glow.map((n) => +(n > 0.5)).join(''))).size, minerals.length);
});
