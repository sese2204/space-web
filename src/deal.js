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
