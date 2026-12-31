// Where the things to find are hidden. Every round takes a different handful of
// checked places, and every round is about as long, so times can be compared.

/** Around the station: at least 2.5 m clear of the hull, with an open way in. */
export const toolSpots = {
  start: [20, 21, 37], count: 6, length: 280,
  pool: [
    [2, -12, 22], [-20, 7, 18], [34, 14, -9], [-44, -11, -13], [5, 19, -24], [55, -6, 18], [-53, -34, 35], [-59, 35, -11],
    [36, -39, 27], [3, -15, -14], [-24, 35, -15], [60, 36, -10], [-59, -4, 15], [-21, -34, 27], [4, 11, 6], [-20, -6, -27],
  ],
};
/** In the ring: at least 2 m clear of every block of ice that stops a pilot. */
export const iceSpots = {
  start: [0, 24, 30], count: 5, length: 430,
  pool: [
    [85, -0.6, -13], [-65, -0.2, -45], [85, -0.5, -80], [21, 2.3, -32], [-14, 0, -125], [-62, 1.6, 20], [44, -1.7, -121],
    [-68, 0.2, -104], [54, 0.1, 31], [-17, -1.3, -70], [-25, 1.8, -14], [36, -1.4, -75], [-91, 0.6, -12], [60, -2.3, -44],
  ],
};

/** On Mars: boulders over two metres wide on ground level enough to park beside. */
export const rockSpots = {
  start: [0, 0, 0], count: 4, length: 800,
  pool: [
    [-209.7, 0, -43.2], [-61.4, 0, -253.5], [114, 0, 91.6], [202.4, 0, 77.1], [-146.6, 0, -123.6], [-156.5, 0, 226.2], [163.5, 0, -221.8], [84.2, 0, -146.5],
    [-140, 0, 132.7], [-2.9, 0, 292.3], [-30.2, 0, -137.9], [-43.6, 0, 81.9], [227.4, 0, -50.9], [93.5, 0, -51.3], [106.4, 0, 261.9], [-68, 0, 206.4],
  ],
};
/** On Mars: where a rover at full speed leaves the measured ground longest, and
    the heading that does it. Found by driving over all of it, and tested. */
export const hillSpots = [
  [325, -195, -Math.PI / 2], [199.1, -133.9, -Math.PI * 0.75], [228.9, 61.9, Math.PI / 4], [-197, 2, Math.PI],
  [-107, -1, -Math.PI / 2], [-168, -79, Math.PI], [-111, 83, Math.PI / 2], [28, 168, 0],
  [-1, 232, 0], [-196, 79, 0], [-104.9, -259.1, -Math.PI / 4], [75, -277, -Math.PI / 2],
  [116.9, -50.1, Math.PI / 4], [13, 54, -Math.PI / 2], [-53.1, 140.9, Math.PI / 4], [-188, 282, Math.PI / 2],
  [218.1, 229.9, -Math.PI / 4], [195, -253, Math.PI / 2], [269, -110, Math.PI / 2], [56, 321, Math.PI],
];

const SLACK = 0.02; // how far a round may stray from the agreed length
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Metres flown by someone who always heads for the nearest place left. */
export function tour(start, places) {
  const left = [...places];
  let at = start, sum = 0;
  while (left.length) {
    const near = left.reduce((best, p, i) => (apart(at, p) < apart(at, left[best]) ? i : best), 0);
    const [next] = left.splice(near, 1);
    sum += apart(at, next);
    at = next;
  }
  return sum;
}

function* handfuls(pool, count, from = 0, held = []) {
  if (held.length === count) yield held;
  else for (let i = from; i < pool.length; i++) yield* handfuls(pool, count, i + 1, [...held, pool[i]]);
}

/** Returns a function that deals the places of the next round. */
export function createDeal({ pool, count, start, length }, random = Math.random) {
  const fair = [...handfuls(pool, count)].filter((set) => Math.abs(tour(start, set) / length - 1) <= SLACK);
  let last = [];
  return () => {
    // At least half of the places are new each time.
    const fresh = fair.filter((set) => set.filter((p) => last.includes(p)).length <= count / 2);
    return (last = fresh[Math.floor(random() * fresh.length)]);
  };
}
