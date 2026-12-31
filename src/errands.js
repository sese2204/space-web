// What there is to do at each stop of a free exploration, and how well it went.
// No rendering here, so Node can test it.
import { BOULDER_CELL, hash } from './ground-shape.js';

const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export const near2 = (a, b, x, z) => Math.hypot(a - x, b - z);
export function clocked(seconds) {
  const s = Math.round(seconds);
  return s < 60 ? s + '초' : Math.floor(s / 60) + '분 ' + (s % 60) + '초';
}

export const REACH = { lander: 20, rover: 14, heli: 14, walk: 4.5 }; // metres from which a stop can be worked on
export const CEILING = 30; // metres: photographs from higher up show too little

export const help = {
  lander: 'WASD 이동 · Space 상승 · C 하강 · Shift 가속과 급강하 · Q E 회전',
  rover: 'WASD 운전 · Shift 가속 · Space 브레이크 · F 레이저 분석 · R 바로 세우기',
  heli: 'WASD 이동 · Space 상승 · C 하강 · Shift 가속과 급강하 · F 사진',
  walk: 'WASD 이동 · Space 점프 · Shift 달리기 · F 줍기 · 클릭하면 마우스로 시선',
};
export const intro = {
  lander: (n) => '표적 ' + n + '곳에 정확하고 부드럽게 내려 보세요. 다른 곳에 내려도 됩니다.',
  rover: (n) => '암석 ' + n + '개를 레이저로 분석해 보세요.\n불빛 기둥 사이와 파란 점프 언덕은 들러도, 지나쳐도 됩니다.',
  heli: () => '기체와 바위, 구덩이를 바로 위에서 찍어 보세요. 알맞은 높이는 저마다 다릅니다.',
  walk: () => '빛나는 돌을 주워 보세요. 가는 길에도 있습니다.\n돌은 연출',
};
export const jobs = { lander: '착륙', rover: '분석', heli: '사진', walk: '표본' }, deeds = { rover: '암석 분석', heli: '사진 찍기', walk: '표본 줍기' };

/** The gentlest ground within `reach` of a place. */
export function levelSpot(height, x0, z0, { reach = 35, room = 3, avoid } = {}) {
  let best = null;
  for (let i = 0; i < 90; i++) {
    const r = Math.sqrt(i / 90) * reach, a = i * 2.4, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
    let rough = 0;
    for (let k = 0; k < 6; k++) rough += Math.abs(height(x + room * Math.cos(k), z + room * Math.sin(k)) - height(x, z));
    const cost = rough + r * 0.01 + (avoid?.(x, z) ? 50 : 0);
    if (!best || cost < best.cost) best = { x, z, cost };
  }
  return best;
}

/** Places worth a trip, read off the terrain itself: high, low, and far apart. */
export function findGoals(shape, limit) {
  const spots = [], edge = limit * 0.72, n = 34, { height } = shape;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * 2 * edge - edge, z = (j / n) * 2 * edge - edge, y = height(x, z);
      let around = 0;
      for (let k = 0; k < 8; k++) around += height(x + 34 * Math.cos(k * 0.785), z + 34 * Math.sin(k * 0.785)) / 8;
      spots.push({ x, z, y, rise: y - around });
    }
  const start = height(0, 0), round = (n) => Math.abs(n) < 10 ? Math.abs(n).toFixed(1) : Math.round(Math.abs(n));
  const about = (s) => '둘레보다 ' + round(s.rise) + ' m ' + (s.rise < 0 ? '낮습니다' : '높습니다');
  const above = (s) => '탐사 기준점보다 ' + round(s.y - start) + ' m ' + (s.y < start ? '낮습니다' : '높습니다');
  const goals = [], kinds = [
    ['구덩이 바닥', (a, b) => a.rise - b.rise, about], ['전망 좋은 언덕', (a, b) => b.rise - a.rise, about],
    ['낮은 땅', (a, b) => a.y - b.y, above], ['높은 땅', (a, b) => b.y - a.y, above],
  ];
  // Two stops close by, two for a longer drive.
  for (const [i, [name, order, fact]] of kinds.entries()) {
    const far = i < 2 ? 240 : 400;
    const found = [...spots].sort(order).find((s) => near2(s.x, s.z, 0, 0) > 70 && near2(s.x, s.z, 0, 0) < far && goals.every((g) => near2(s.x, s.z, g.x, g.z) > 110));
    if (found) goals.push({ ...found, name: i === 1 && found.rise < 3 ? '작은 둔덕' : name, fact: fact(found) });
  }
  // Nearest first, each from the one before.
  const route = [];
  let at = { x: 0, z: 0 };
  while (goals.length) {
    goals.sort((a, b) => near2(a.x, a.z, at.x, at.z) - near2(b.x, b.z, at.x, at.z));
    route.push((at = goals.shift()));
  }
  return route;
}

/** The boulder nearest to a place that is large enough to aim at. */
function rockNear(shape, x, z) {
  const ci = Math.floor(x / BOULDER_CELL), cj = Math.floor(z / BOULDER_CELL);
  let best = null;
  for (let j = -6; j <= 6; j++)
    for (let i = -6; i <= 6; i++) {
      const r = shape.rock(ci + i, cj + j);
      if (!r) continue;
      const cost = near2(r.x, r.z, x, z) + (r.r < 0.45 ? 200 : 0);
      if (!best || cost < best.cost) best = { r, cost };
    }
  return best?.r ?? null;
}

const SPACING = 48, ASIDE = 5; // metres between loose samples, and how far they lie from the straight way
/**
 * Gives every stop its own spot for each craft: a level pad to land on, a rock
 * to analyse, a stone to pick up. `stage`: an old lander stands in the middle.
 */
export function furnish(shape, goals, stage) {
  const avoid = stage ? (x, z) => near2(x, z, 0, 0) < 17 : undefined;
  const stops = goals.map((g) => {
    const relic = stage && !g.x && !g.z, [dx, dz] = relic ? [-17, 14] : [0, 0], [sx, sz] = relic ? [15, -13] : [0, 0];
    return {
      ...g,
      pad: levelSpot(shape.height, g.x + dx, g.z + dz, { reach: 10, room: 3.4, avoid }),
      rock: rockNear(shape, g.x, g.z),
      stone: levelSpot(shape.height, g.x + sx, g.z + sz, { reach: 5, room: 0.4 }),
    };
  });
  const extras = [];
  let from = { x: 0, z: 0 };
  stops.forEach((g, i) => {
    const dx = g.stone.x - from.x, dz = g.stone.z - from.z, far = Math.hypot(dx, dz);
    const count = Math.floor(far / SPACING);
    for (let k = 1; k < count; k++) {
      const part = k / count, side = (hash(i, k, 91) - 0.5) * 2 * ASIDE;
      extras.push(levelSpot(shape.height, from.x + dx * part - (dz / far) * side, from.z + dz * part + (dx / far) * side, { reach: 3, room: 0.4 }));
    }
    from = g.stone;
  });
  return { stops, extras };
}

const FRAME = 5.6; // metres around its middle that a photograph from `GROUP_HIGH` shows
const GROUP_HIGH = 11;
/** The best group of boulders within a short flight: its middle, and how wide the largest is. */
export function boulderGroup(shape, reach, avoid = []) {
  const n = Math.ceil(reach / BOULDER_CELL), large = [];
  for (let j = -n; j <= n; j++)
    for (let i = -n; i <= n; i++) {
      const r = shape.rock(i, j);
      if (r && r.r > 0.4 && near2(r.x, r.z, 0, 0) < reach && avoid.every((s) => near2(r.x, r.z, s.x, s.z) > 90)) large.push(r);
    }
  let best = null;
  for (const a of large) {
    const group = large.filter((b) => near2(a.x, a.z, b.x, b.z) < FRAME * 1.5), mass = group.reduce((s, b) => s + b.r, 0);
    const x = group.reduce((s, b) => s + b.x * b.r, 0) / mass, z = group.reduce((s, b) => s + b.z * b.r, 0) / mass;
    // Only what fits the picture counts. Three stones make a group, and a nearer one saves a flight.
    const seen = group.filter((b) => near2(b.x, b.z, x, z) + b.r < FRAME), score = (seen.reduce((s, b) => s + b.r, 0) * Math.min(3, seen.length)) / 3 - near2(x, z, 0, 0) / 400;
    if (!best || score > best.score) best = { x, z, score, count: seen.length, wide: 2 * Math.max(0, ...seen.map((b) => b.r)) };
  }
  return best;
}
/** A craft as a subject, wherever it was left. */
const parked = (units, unit, name, fact) => ({
  unit, high: 7, fact,
  get x() { return units[unit].body.at[0]; },
  get z() { return units[unit].body.at[2]; },
  get name() { return (units[unit].body.broken ? '추락한 ' : '') + name; },
});
/** What the helicopter photographs: always something that stands or lies there. `high`: metres that suit it. */
export function findShots(shape, sight, units) {
  const rocks = boulderGroup(shape, 260, [sight, { x: 0, z: 0 }]);
  return [
    parked(units, 'rover', '로버', '2021년 인제뉴어티도 하늘에서 퍼서비어런스를 찍었습니다'),
    { x: rocks.x, z: rocks.z, name: '바위 무리', high: GROUP_HIGH, fact: '가장 큰 바위는 너비 약 ' + rocks.wide.toFixed(1) + ' m · 바위 자리는 연출' },
    sight,
    parked(units, 'lander', '착륙선', '2022년 인제뉴어티는 퍼서비어런스가 쓰고 버린 낙하산을 찍었습니다'),
  ];
}

/** Where a craft has to be to work on a stop. */
export const spotOf = (stop, unit) => (unit === 'rover' ? stop.rock : unit === 'walk' ? stop.stone : (unit === 'heli' && stop.shot) || stop.pad);

/** 0 to 100: sixty for the middle of the pad, forty for a gentle touch. */
export function landingScore(off, speed, limit, aided = false) {
  const near = 60 * clamp(1 - Math.max(0, off - 0.5) / (REACH.lander - 0.5)), soft = 40 * clamp(1 - (speed - 0.4) / (limit - 0.4));
  const whole = Math.round(near + soft);
  return { points: Math.round(aided ? (near + soft) / 2 : near + soft), near: Math.round(near), soft: whole - Math.round(near) };
}
const EXTRA = 10;
/** What a place adds for haste or thrift. `spent`: how much of the allowance is gone, from 0 to 1. */
export const bonus = (spent) => Math.round(EXTRA * clamp(1 - spent));
/** 0 to 100: half for the framing, a quarter each for a height near `high` and a steady hand. */
export function photoScore(off, gap, speed, high = 11) {
  const wrong = Math.max(0, Math.abs(gap - high) - high * 0.27);
  const frame = Math.round(50 * clamp(1 - off / (Math.max(5, gap) * 0.8))), level = Math.round(25 * clamp(1 - wrong / 12)), steady = Math.round(25 * clamp(1 - (speed - 0.3) / 7));
  return { points: frame + level + steady, frame, level, steady };
}

const PASSING = 45; // metres at which another stop takes over the marker
/** Progress of one craft. Stops can be done in any order; `first` is shown first. */
export function startTour(stops, unit, x, z, first = -1) {
  const tour = { unit, done: stops.map(() => null), met: new Set(), extras: new Set(), kinds: new Set(), notes: [], spent: 0, begun: false, over: false, aim: first };
  if (first < 0) tour.aim = nextStop(stops, tour, x, z);
  return tour;
}
/** The nearest stop still open, or -1. The one aimed at stays until the visitor passes another. */
export function nextStop(stops, tour, x, z) {
  const far = (i) => {
    const at = spotOf(stops[i], tour.unit);
    return near2(at.x, at.z, x, z);
  };
  const open = tour.done.map((n, i) => i).filter((i) => tour.done[i] === null).sort((a, b) => far(a) - far(b));
  if (!open.length) return -1;
  return open.includes(tour.aim) && far(open[0]) > PASSING ? tour.aim : open[0];
}
export const doneCount = (tour) => tour.done.filter((n) => n !== null).length;
export const average = (tour) => tour.done.reduce((sum, n) => sum + (n || 0), 0) / Math.max(1, doneCount(tour));

const STONE = 1e5; // one more stone always beats any time saved
/** One number for the record book. */
export function worth(tour) {
  if (tour.unit === 'rover') return tour.spent;
  if (tour.unit === 'walk') return (doneCount(tour) + tour.extras.size) * STONE - tour.spent;
  return Math.round(average(tour));
}
export function worded(unit, n) {
  if (unit === 'rover') return clocked(n);
  if (unit !== 'walk') return n + '점';
  const stones = Math.ceil(n / STONE);
  return '표본 ' + stones + '개 · ' + clocked(stones * STONE - n);
}

/** What there is to say about the stop right below a flyer, if anything. */
export function advise(unit, stop, done, gap, down) {
  if (unit === 'heli') return (done === null ? stop.shot.name : done + '점') + ' · 높이 ' + stop.shot.high + ' m쯤에서 찍으세요.';
  if (done !== null) return '이 표적 ' + done + '점 · 더 잘 내리면 오릅니다.';
  return gap < 40 ? '표적 위입니다. ' + down + '로 내려앉으세요.' : '';
}
/** Title, result and remarks for the card that closes a tour. `loose`: how many stones lay along the way. */
export function closing(tour, value, before, record, loose) {
  const { unit } = tour, n = tour.done.length, mean = (part) => Math.round(tour.notes.reduce((sum, s) => sum + s[part], 0) / n);
  const time = ' · 걸린 시간 ' + clocked(tour.spent), best = before === null ? '첫 기록입니다' : record ? '새 최고 기록 · 이전 ' + worded(unit, before) : '최고 기록 ' + worded(unit, before);
  const [title, more] = {
    lander: () => ['표적 ' + n + '곳에 모두 내렸습니다', time + '\n평균 정확도 ' + mean('near') + '/60 · 부드러움 ' + mean('soft') + '/40'],
    rover: () => ['암석을 모두 분석했습니다', '\n' + [...tour.kinds].map((k) => k.name.split('이 든')[0]).join(' · ')],
    heli: () => ['사진을 모두 찍었습니다', time],
    walk: () => [tour.extras.size < loose ? '표적의 표본을 모두 모았습니다' : '표본을 모두 모았습니다', ' · 길가의 표본 ' + tour.extras.size + '/' + loose],
  }[unit]();
  return [title, worded(unit, value), best + more];
}
/** The same in a few letters, for the readings. */
export const briefly = (unit, n) => (unit === 'walk' ? Math.ceil(n / STONE) + '개' : worded(unit, n));

const storageKey = 'exoscape.land.v1';
const beats = (key, n, old) => old === undefined || (key.endsWith('/rover') ? n < old : n > old);
/** Best results by place and craft. Private browsing falls back to memory. */
export function createBook(storage) {
  let best = {};
  /** Another tab may have written since, so what is stored is read again each time. */
  function gather() {
    try {
      const data = JSON.parse(storage.getItem(storageKey));
      if (data && typeof data === 'object') best = { ...best, ...Object.fromEntries(Object.entries(data).filter(([key, n]) => Number.isFinite(n) && beats(key, n, best[key]))) };
    } catch {}
    return best;
  }
  return {
    best: (site, unit) => gather()[site + '/' + unit] ?? null,
    /** Returns true when this beats what was there. */
    enter(site, unit, n) {
      const key = site + '/' + unit;
      if (!beats(key, n, gather()[key])) return false;
      best = { ...best, [key]: n };
      try {
        storage.setItem(storageKey, JSON.stringify(best));
      } catch {}
      return true;
    },
  };
}
let storage;
try {
  storage = globalThis.window?.localStorage;
} catch {}
export const book = createBook(storage);

// The rocks here are staged. What is said about each kind holds for real ones.
export const samples = {
  moon: [
    { name: '현무암', look: 'basalt', fact: '고요의 바다 현무암에는 티타늄이 많습니다' },
    { name: '각력암', look: 'breccia', fact: '충돌로 부서진 조각이 다시 굳은 돌입니다' },
    { name: '사장암', look: 'pale', fact: '달의 밝은 고지를 이루는 암석입니다. 아폴로 11호가 가져온 흙에도 조각이 있었습니다' },
  ],
  mars: [
    { name: '현무암', look: 'basalt', fact: '화성 표면에 흔한 화산암입니다' },
    { name: '감람석이 든 암석', look: 'olive', fact: '예제로 바닥에서 실제로 확인된 종류입니다' },
    { name: '탄산염이 든 암석', look: 'pale', fact: '물이 있던 곳에서 생기는 광물입니다. 예제로에서도 확인됐습니다' },
  ],
};
export const laserFacts = [
  '달아오른 원자가 내는 빛으로 원소를 가려냅니다',
  '실제 레이저는 적외선이라 눈에 보이지 않습니다',
  '실제 로버는 약 7 m 떨어진 암석까지 분석합니다',
];
// Emission lines in nanometres. The places are real; their strengths are staged.
export const lines = [[393.4, 'Ca'], [438.4, 'Fe'], [518.4, 'Mg'], [589.3, 'Na'], [634.7, 'Si'], [656.3, 'H'], [766.5, 'K']];
// Kinds of rock found in Jezero. `glow` follows `lines`; `fresh` is the colour under the dust.
export const minerals = [
  { name: '현무암', glow: [0.78, 0.48, 0.34, 0.44, 0.88, 0.1, 0.22], fresh: 0x3d3a39, sign: '규소와 칼슘이 강합니다', fact: '용암이 식어 굳은 암석입니다. 예제로 바닥에 넓게 깔려 있습니다' },
  { name: '감람석이 든 암석', glow: [0.16, 0.66, 0.95, 0.1, 0.46, 0.08, 0.05], fresh: 0x7d8148, sign: '마그네슘과 철이 강합니다', fact: '마그마 속에서 일찍 굳는 광물입니다. 지구의 맨틀에도 많습니다' },
  { name: '탄산염이 든 암석', glow: [0.3, 0.44, 0.9, 0.12, 0.12, 0.34, 0.05], fresh: 0xb9a98c, sign: '마그네슘은 강하고 규소는 약합니다', fact: '물과 이산화 탄소가 암석과 만나 생깁니다. 물이 있었다는 단서입니다' },
  { name: '황산염이 든 암석', glow: [0.95, 0.14, 0.16, 0.2, 0.12, 0.42, 0.05], fresh: 0xe2dccf, sign: '칼슘이 홀로 강합니다', fact: '물에 녹아 있던 성분이 굳은 것입니다. 지구의 석고도 황산염입니다' },
];
/** The ground makes its boulders afresh now and then, so they are told apart by place. */
export const sameRock = (a, b) => !!a && !!b && a.x === b.x && a.z === b.z;
/** What a boulder is made of. The stops show every kind once; any other rock has one by chance. */
export function mineralOf(rock, stops) {
  const i = stops.findIndex((g) => sameRock(g.rock, rock));
  return minerals[(i < 0 ? Math.floor(rock.kind * 971) : i) % minerals.length];
}
