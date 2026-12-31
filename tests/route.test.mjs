import assert from 'node:assert/strict';
import test from 'node:test';
import { parse, layers, move, createRoute } from '../src/route.js';
import { tripStart, activitiesFor, createExplorer } from '../src/explore.js';
import { BODIES } from '../src/bodies.js';

test('shared links, old names and plain planet addresses are understood', () => {
  assert.deepEqual(parse(''), { station: 'home' });
  assert.deepEqual(parse('#mars'), { station: 'mars' });
  assert.deepEqual(parse('#trip/earth'), { station: 'earth' });
  assert.deepEqual(parse('#trip/MOON/land/0'), { station: 'moon', trip: 'land/0' });
  assert.deepEqual(parse('#trip/mars/probe/0'), { station: 'mars', trip: 'land/0' });
  assert.deepEqual(parse('#trip/moon/surface/250'), { station: 'moon', trip: 'land/250' });
  assert.deepEqual(parse('#trip/system/time/20350902'), { station: 'system', trip: 'time/20350902' });
  assert.deepEqual(parse('#photo/mars/PIA24264'), { station: 'mars', photo: 'PIA24264' });
  for (const bad of ['#nonsense', '#trip/mars/eva/0', '#trip/pluton/flyby/0', '#trip/earth/scale/5000', '#photo/mars/nope', '#mars/x'])
    assert.equal(parse(bad), null, bad);
  assert.deepEqual(tripStart('weather/300'), { type: 'weather', start: 0.3 });
  assert.deepEqual(tripStart('time/20350902'), { type: 'time', start: '20350902' });
  assert.equal(tripStart('weather').start, undefined);
});

test('every activity and photo has an address that leads back to it', () => {
  for (const id of ['system', ...BODIES.map((b) => b.id)])
    for (const item of activitiesFor(id === 'system' ? undefined : id)) {
      if (item.type) assert.equal(parse(`#trip/${id}/${item.type}`)?.trip, item.type);
      for (const r of item.records || []) assert.equal(parse(`#photo/${id}/${r.id}`)?.photo, r.id);
    }
});

test('each layer is one entry and planets replace each other', () => {
  const home = layers('', { station: 'home' }), mars = layers('', { station: 'mars' });
  assert.deepEqual(home, ['']);
  assert.deepEqual(mars, ['', 'mars']);
  assert.equal(move(home, home), null);
  assert.deepEqual(move(home, mars), { push: true, pile: mars });
  assert.deepEqual(move(mars, layers('', { station: 'jupiter' })), { push: false, pile: ['', 'jupiter'] });
  assert.deepEqual(move(mars, home), { back: 1 });
  assert.deepEqual(move(layers('', { station: 'mars', trip: 'land', photo: 'x' }), home), { back: 3 });
});

/** Enough of a browser to follow entries; traversals land later, as real ones do. */
function browser(hash = '') {
  const entries = [{ hash: 'outside' }, { hash, state: null }], listeners = [];
  let at = 1;
  globalThis.window = { addEventListener: (_, f) => listeners.push(f) };
  globalThis.location = { pathname: '/', search: '', get hash() { return entries[at].hash; } };
  const enter = (push, state, url) => {
    if (push) entries.splice(++at, Infinity);
    entries[at] = { hash: url.includes('#') ? url.slice(url.indexOf('#')) : '', state };
  };
  const go = (n) => new Promise((done) => setTimeout(() => {
    at += n;
    if (at > 0) listeners.forEach((f) => f());
    done();
  }));
  globalThis.history = {
    get state() { return entries[at].state; },
    pushState: (state, _, url) => enter(true, state, url),
    replaceState: (state, _, url) => enter(false, state, url),
    go,
  };
  return {
    back: () => go(-1),
    type: (next) => { enter(true, null, next); listeners.forEach((f) => f()); },
    settle: () => new Promise((done) => setTimeout(done, 20)),
    get at() { return at; },
    get length() { return entries.length; },
  };
}

test('back lifts one layer at a time and then leaves the site', async () => {
  const b = browser(), shown = [];
  const route = createRoute((view) => { shown.push(view); });
  route.set({ station: 'mars' });
  route.set({ station: 'jupiter' });
  route.set({ trip: 'weather' });
  route.set({ photo: 'PIA00022' });
  assert.equal(b.at, 4);
  assert.equal(location.hash, '#photo/jupiter/PIA00022');
  await b.back();
  assert.deepEqual([shown.at(-1).trip, shown.at(-1).photo], ['weather', undefined]);
  await b.back();
  assert.deepEqual([shown.at(-1).station, shown.at(-1).trip], ['jupiter', undefined]);
  await b.back();
  assert.equal(shown.at(-1).station, 'home');
  await b.back();
  assert.equal(b.at, 0);
});

test('a trip opened in the lobby closes back into the lobby, and Earth is its own entry', async () => {
  const b = browser(), shown = [], route = createRoute((view) => { shown.push(view); });
  route.set({ station: 'mars', trip: 'land' });
  assert.equal(location.hash, '#trip/mars/land');
  assert.deepEqual(history.state.layers, ['', 'trip/mars/land']);
  // A reload finds its way back too.
  assert.equal(createRoute(() => {}).view.from, 'home');
  route.set({ photo: 'PIA24264' });
  route.set({ photo: null });
  await b.settle();
  assert.equal(location.hash, '#trip/mars/land');
  await b.back();
  assert.deepEqual([shown.at(-1).station, shown.at(-1).trip], ['home', undefined]);
  route.set({ station: 'mars', trip: 'land' });
  route.set({ trip: null });
  await b.settle();
  assert.deepEqual(route.view.station, 'home');
  assert.equal(location.hash, '');
  route.set({ station: 'earth' });
  assert.equal(location.hash, '#earth');
  route.set({ station: 'home' });
  await b.settle();
  assert.equal(b.at, 1);
});

test('closing by button leaves nothing behind for back to repeat', async () => {
  const b = browser(), route = createRoute(() => {});
  for (let i = 0; i < 5; i++) {
    route.set({ trip: 'eva' });
    route.set({ trip: null });
    // Opening again before the browser has finished going back.
    route.set({ trip: 'scale' });
    await b.settle();
    route.set({ trip: null });
    await b.settle();
  }
  assert.equal(b.at, 1);
  assert.equal(location.hash, '');
});

test('a shared link closes onto its planet, and typed links close what was open', async () => {
  const b = browser('#trip/mars/weather/300'), shown = [];
  const route = createRoute((view, _, lost) => { shown.push({ ...view, lost }); });
  assert.deepEqual(route.view, { station: 'mars', trip: 'weather/300' });
  assert.equal(b.at, 2);
  b.type('#trip/saturn/rings/0');
  await b.settle();
  assert.equal(location.hash, '#trip/saturn/rings/0');
  await b.back();
  assert.deepEqual([shown.at(-1).station, shown.at(-1).trip], ['saturn', undefined]);
  b.type('#nonsense');
  await b.settle();
  assert.deepEqual([shown.at(-1).station, shown.at(-1).trip, shown.at(-1).lost], ['home', undefined, true]);
});

test('an open card can keep the trip when back is pressed', async () => {
  const b = browser('#moon');
  let card = true;
  const route = createRoute((view) => { if (!view.trip && card) return card = false; });
  route.set({ trip: 'land' });
  await b.back();
  assert.equal(location.hash, '#trip/moon/land');
  await b.back();
  assert.equal(location.hash, '#moon');
  assert.equal(route.view.trip, undefined);
});

/** A page element that remembers its children by selector; enough for the explorer. */
function element() {
  const found = {}, noop = () => {};
  return {
    dataset: {}, style: {}, open: false, shown: 0,
    children: [],
    get firstElementChild() { return this.querySelector('first'); },
    get lastElementChild() { return this.querySelector('last'); },
    classList: { toggle: noop, add: noop, remove: noop },
    querySelector: (name) => (name.includes('[open]') ? null : (found[name] ??= element())),
    querySelectorAll: () => [],
    addEventListener: noop, setAttribute: noop, append: noop, focus: noop,
    replaceChildren(...list) { this.children = list; },
    showModal() { this.open = true; this.shown++; },
    close() { this.open = false; queueMicrotask(() => this.onclose?.()); },
  };
}

test('a link to another trip replaces the open one, even of the same kind', async () => {
  globalThis.document = { createElement: element };
  const root = element(), dialog = root.querySelector('.explore'), closed = [];
  const explorer = createExplorer(root, () => {}, (change) => closed.push(change));
  let before = 0;
  const visit = async (view) => {
    explorer.leave(view);
    root.querySelector('.station').dataset.body = view.station;
    explorer.setStation({ id: view.station, label: view.station });
    explorer.enter(view);
    await Promise.resolve();
    const opened = dialog.shown - before;
    before = dialog.shown;
    return opened;
  };
  assert.equal(await visit({ station: 'mars', trip: 'weather' }), 1);
  assert.equal(await visit({ station: 'mars', trip: 'weather' }), 0, 'closing a photo keeps the trip');
  assert.equal(await visit({ station: 'jupiter', trip: 'weather' }), 1, 'another planet');
  assert.equal(await visit({ station: 'jupiter', trip: 'weather/300' }), 1, 'another starting point');
  assert.equal(await visit({ station: 'mars', trip: 'land/0' }), 1, 'another kind');
  assert.deepEqual(closed, [], 'moving between trips never reports a closed trip');
  assert.equal(await visit({ station: 'mars', trip: undefined }), 0);
  assert.equal(dialog.open, false);
  assert.deepEqual(closed, [{ trip: null }]);
});
