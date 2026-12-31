// One place decides what is open; the address and the browser's history follow
// it. Every history entry stores the whole pile it stands on — home, then a
// planet, then a trip, then a photo — so "back" always lifts exactly one layer
// and moving between planets never adds to the pile.
import { BODIES } from './bodies.js';
import { activitiesFor, findPhoto } from './explore.js';

/** The lobby: Earth behind the trips worth starting with. */
export const HOME = 'home';
const stations = [HOME, 'system', ...BODIES.map((b) => b.id)];
// Links shared before the landing games were rebuilt use the old names.
const renamed = { probe: 'land', surface: 'land' };
// A traversal that never reports back must not freeze navigation.
const TRAVERSAL_LIMIT_MS = 800;

/** What an address asks for, or null when it leads nowhere. */
export function parse(hash) {
  const parts = hash.replace(/^#/, '').split('/').filter(Boolean);
  if (!parts.length) return { station: HOME };
  const kind = /^(trip|photo)$/i.test(parts[0]) ? parts.shift().toLowerCase() : 'body';
  const [name = '', detail, at] = parts, station = name.toLowerCase();
  if (!stations.includes(station)) return null;
  if (!detail) return { station };
  if (station === HOME) return null;
  if (kind === 'photo') {
    const photo = parts.length === 2 && findPhoto(station, detail);
    return photo ? { station, photo: photo.list[photo.index].id } : null;
  }
  if (kind !== 'trip' || parts.length > 3) return null;
  const type = renamed[detail.toLowerCase()] || detail.toLowerCase();
  if (!activitiesFor(station === 'system' ? undefined : station).some((item) => item.type === type)) return null;
  if (at === undefined) return { station, trip: type };
  // Time travel links carry a date; every other trip carries its progress.
  const dated = type === 'time' && /^\d{8}$/.test(at);
  if (!dated && (!/^\d{1,4}$/.test(at) || +at > 1000)) return null;
  return { station, trip: type + '/' + at };
}

/** The pile of addresses a view stands on. `root` is the oldest entry. A trip
 *  opened in the lobby (`from`) stands on the lobby, not on its own planet. */
export function layers(root, view) {
  const pile = [root];
  const base = view.from || view.station;
  if (base !== (root || HOME)) pile.push(base);
  if (view.trip) pile.push('trip/' + view.station + '/' + view.trip);
  if (view.photo) pile.push('photo/' + view.station + '/' + view.photo);
  return pile;
}

function viewOf(pile) {
  const found = (kind) => {
    const entry = pile.find((name) => name.startsWith(kind + '/'));
    return entry && parse(entry)?.[kind];
  };
  const view = { station: parse(pile.at(-1))?.station || HOME, trip: found('trip'), photo: found('photo') };
  const under = pile.findIndex((name) => /^(trip|photo)\//.test(name)) - 1;
  if (under >= 0 && parse(pile[under] ?? '')?.station === HOME) view.from = HOME;
  return view;
}

/** The single history move that brings one pile closer to another. */
export function move(from, to) {
  let same = 0;
  while (same < from.length && same < to.length && from[same] === to[same]) same++;
  const keep = Math.max(1, Math.min(from.length, to.length > same ? same + 1 : same));
  if (from.length > keep) return { back: from.length - keep };
  if (to.length === same) return null;
  return { push: from.length === same, pile: to.slice(0, same + 1) };
}

/** `show(view, before)` draws a view; returning false refuses to leave. */
export function createRoute(show) {
  const saved = history.state?.layers;
  const restored = saved && saved.at(-1) === location.hash.slice(1);
  const asked = restored ? viewOf(saved) : parse(location.hash);
  const lost = !asked;
  let view = asked || { station: HOME };
  let root = restored ? saved[0] : location.hash && asked ? view.station : '';
  let pile = restored ? saved : [null];
  let travelling = 0;

  function settle() {
    if (travelling) return;
    const goal = layers(root, view);
    for (let next = move(pile, goal); next; next = move(pile, goal)) {
      if (next.back) {
        travelling = setTimeout(() => {
          travelling = 0;
          pile = history.state?.layers || pile;
        }, TRAVERSAL_LIMIT_MS);
        history.go(-next.back);
        return;
      }
      pile = next.pile;
      const url = location.pathname + location.search + (pile.at(-1) ? '#' + pile.at(-1) : '');
      history[next.push ? 'pushState' : 'replaceState']({ layers: pile }, '', url);
    }
  }

  function turnTo(next, missing) {
    const before = view;
    view = next;
    if (show(view, before, missing) === false) view = before;
    settle();
  }

  window.addEventListener('popstate', () => {
    const known = history.state?.layers;
    if (!known) {
      // Someone typed an address. The same address again replaces its entry.
      const hash = location.hash.slice(1), found = parse(hash);
      pile = hash === pile.at(-1) ? [...pile.slice(0, -1), null] : [...pile, null];
      return turnTo(found || { station: HOME }, !found);
    }
    pile = known;
    root = known[0];
    if (travelling) {
      clearTimeout(travelling);
      travelling = 0;
      return settle();
    }
    turnTo(viewOf(known));
  });
  settle();

  return {
    lost,
    get view() {
      return view;
    },
    /** Records something the interface has already opened or closed. */
    set(change) {
      const lobby = view.station === HOME || view.from === HOME;
      view = { ...view, ...change };
      if (view.trip || view.photo) {
        // The globe behind the lobby is Earth, and so are its markers.
        if (view.station === HOME) view.station = 'earth';
        if (lobby) view.from = HOME;
      } else {
        if (view.from && !change.station) view.station = HOME;
        delete view.from;
      }
      settle();
    },
  };
}
