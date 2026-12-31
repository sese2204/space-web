// Craft are fetched in turn: the first one is waited for, the rest join later.
import * as T from 'three';
import { loadCraft } from './craft.js';

const ORDER = ['rover', 'heli', 'lander']; // the most wanted first
const SHY = 4000; // milliseconds a newcomer waits for the visitor to look elsewhere
const ghost = () => ({ root: new T.Group(), show() {}, tumble() {}, wreck() {} }); // until the real one is here

/** `arrived(unit)` is told once a craft can be used, `failed(unit)` when it did not come. */
export function createHangar({ land, camera, signal, units, arrived, failed }) {
  const { scene } = land, coming = new Map(), view = new T.Frustum(), at = new T.Sphere(), through = new T.Matrix4();
  const inView = ({ body }) => {
    view.setFromProjectionMatrix(through.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    at.center.set(...body.at);
    at.radius = 2;
    return view.intersectsSphere(at) && at.center.distanceTo(camera.position) < 90;
  };
  async function fetchCraft(unit) {
    const model = await loadCraft(unit.type, signal);
    await land.welcome(model.root);
    unit.model = model;
    unit.here = true;
    model.show(unit.body, 0);
    // Nothing should pop up in front of someone, unless they are waiting for it.
    const until = performance.now() + SHY;
    while (!unit.wanted && performance.now() < until && inView(unit)) {
      await new Promise(requestAnimationFrame);
      signal.throwIfAborted();
    }
    scene.add(model.root);
    arrived(unit);
  }
  /** Asks for a craft, again if the last attempt failed. */
  function bring(unit) {
    if (unit.here) return;
    if (!coming.has(unit.id)) coming.set(unit.id, fetchCraft(unit).catch((error) => {
      coming.delete(unit.id);
      if (signal.aborted) return;
      console.warn('[exoscape] ' + unit.type + ' did not arrive', error);
      failed(unit);
    }));
    return coming.get(unit.id);
  }
  return {
    ghost, bring,
    async rest() {
      for (const id of ORDER) if (units[id] && !signal.aborted) await bring(units[id]);
    },
  };
}
