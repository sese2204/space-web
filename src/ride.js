// What keeps a drive going: rocks that change places every round, gates and
// hills on the way, and the longest jump, highest speed and distance so far.
import { rockSpots, hillSpots, createDeal } from './deal.js';
import { BOULDER_CELL } from './ground-shape.js';
import { book, near2 } from './errands.js';
import { createChain, createFeats, layGates, spoken, through } from './course.js';
import { createStakes } from './stakes.js';

const START = { x: 0, z: 0 };
const NOTES = [587, 659, 784, 880, 1047, 1175]; // a longer row of gates climbs higher
const FRESH = 4; // seconds a new best keeps shining
const COUNTS = 0.3; // seconds off the ground from which it is a jump
const STAYS = 30; // metres past a hill within which the jump still belongs to it

/** `cheer(text, strong)` shows a short word; `map` is where the small marks go, `width` metres across. */
export function createRide({ scene, shape, site, map, width, blips, cheer }) {
  const hills = hillSpots.map(([x, z, yaw]) => ({ x, z, yaw, hill: true })), stakes = createStakes(scene, shape, hills);
  const deal = createDeal(rockSpots), feats = createFeats(book, site), row = createChain();
  let marks = [], passed = 0, was = null, ramp = null, shine = {}, clock = 0;
  const rockAt = ([x, , z]) => shape.rock(Math.floor(x / BOULDER_CELL), Math.floor(z / BOULDER_CELL));
  const chart = document.createElement('div');
  chart.className = 'course';
  map.append(chart);
  /** Lights every gate and hill again. */
  function light() {
    marks = marks.map((m) => ({ ...m, done: false }));
    stakes.lay(marks);
    chart.replaceChildren(...marks.map(({ x, z, hill }) => {
      const dot = document.createElement('i');
      if (hill) dot.className = 'hill';
      dot.style.transform = `translate(${(x / width) * 100}cqw,${(z / width) * 100}cqw)`;
      return dot;
    }));
    passed = 0;
  }
  function pass(i) {
    marks[i].done = true;
    stakes.tint(i, true);
    chart.children[i].hidden = true;
    if (marks[i].hill) return void (ramp = marks[i]);
    passed++;
    const n = row(clock);
    blips.chime([NOTES[Math.min(n, NOTES.length) - 1]], 0.05);
    cheer(n > 1 ? n + '연속 통과' : '통과', false);
  }
  return {
    feats,
    /** A new round: other rocks, and gates that lead past them. Returns the rocks. */
    deal() {
      feats.round();
      const rocks = deal().map(rockAt);
      marks = [...layGates(shape, START, rocks, hills), ...hills];
      light();
      return rocks;
    },
    light,
    show(on, time) {
      stakes.show(on, time);
      chart.hidden = !on;
    },
    /** The nearest hill not jumped from yet. When all are done they light up again. */
    hill(x, z) {
      const left = marks.filter((m) => m.hill && !m.done);
      if (!left.length) return light(), null;
      return left.reduce((a, b) => (near2(a.x, a.z, x, z) <= near2(b.x, b.z, x, z) ? a : b));
    },
    /** One frame at the wheel. `air`: seconds off the ground that have just ended, or 0. */
    update(body, dt, air, on) {
      clock += dt;
      const at = [body.at[0], body.at[2]], metres = was ? Math.hypot(at[0] - was[0], at[1] - was[1]) : 0, kmh = Math.hypot(body.v[0], body.v[2]) * 3.6;
      // Anything further is not driving but being put somewhere.
      if (on && metres > 0 && metres < 5) marks.forEach((m, i) => !m.done && through(m, was, at) && pass(i));
      was = at;
      const top = feats.drive(kmh, metres < 5 ? metres : 0);
      if (air > COUNTS) {
        const hill = ramp, record = feats.leap(air);
        if (record) shine.air = FRESH;
        if (record || air > 0.9 || hill) cheer((record ? '점프 신기록 ' : '점프 ') + spoken.air(air), record);
        if (record) blips.chime([784, 988, 1319]);
        ramp = null;
      }
      if (ramp && near2(ramp.x, ramp.z, ...at) > STAYS) ramp = null;
      if (top) {
        shine.pace = FRESH;
        cheer('최고 속도 ' + spoken.pace(top), true);
        blips.chime([784, 1175]);
      }
      for (const key in shine) shine[key] -= dt;
    },
    /** Rows for the readings: label with the best so far, value, level, alarm, shine. */
    rows(kmh, air) {
      const { best, now } = feats, top = (key) => (best[key] ? `<em>최고 ${spoken[key](best[key])}</em>` : '');
      return [
        ['속도' + top('pace'), spoken.pace(kmh), kmh / 90, false, shine.pace > 0],
        ['점프' + top('air'), air > COUNTS ? spoken.air(air) : now.last ? spoken.air(now.last) : '–', undefined, false, shine.air > 0],
        ['달린 거리' + (best.range > now.range ? `<em>모두 ${spoken.range(best.range)}</em>` : ''), spoken.range(now.range)],
      ];
    },
    summary: () => '통과 ' + passed + '/' + marks.filter((m) => !m.hill).length + ' · 가장 긴 점프 ' + spoken.air(feats.now.air) + ' · 최고 ' + spoken.pace(feats.now.pace),
  };
}
