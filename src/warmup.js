// Scenes that come later in a trip are sent to the graphics card while an
// earlier one plays, a piece to a frame. Left to their first appearance they
// would stop the trip.
const REST = 20; // frames left to the opening of the trip
const SLICE = 4; // milliseconds of small uploads that may share one frame

/** Every texture a compiled object draws with, also those patched into its shader. */
function texturesOf(part, properties) {
  const found = new Set();
  part.traverse(({ material }) => {
    for (const mat of [].concat(material || [])) {
      const uniforms = Object.values(properties.get(mat).uniforms || {}).map((u) => u?.value);
      for (const v of [...Object.values(mat), ...uniforms]) if (v?.isTexture && !v.isRenderTargetTexture) found.add(v);
    }
  });
  return [...found];
}

/** Draws only this part of the scene, into one pixel that the real frame covers. */
function drawAlone(part, { renderer, scene, camera }) {
  const kept = [];
  const set = (object, key, value) => {
    kept.push([object, key, object[key]]);
    object[key] = value;
  };
  for (const child of scene.children) if (child !== part && !child.isLight) set(child, 'visible', false);
  part.traverse((object) => {
    set(object, 'visible', true);
    set(object, 'frustumCulled', false);
  });
  renderer.setScissor(0, 0, 1, 1);
  renderer.setScissorTest(true);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
  kept.reverse().forEach(([object, key, value]) => (object[key] = value));
}

/**
 * `parts` are children of the scene, in the order the trip reaches them. Call
 * `next()` once a frame, before the frame sets up its own view.
 */
export function warmUp(stage, parts = [], rest = REST) {
  const { renderer, scene, camera } = stage,
    waiting = [...parts], jobs = [];
  const built = (mat) => renderer.properties.get(mat).currentProgram?.isReady() ?? true;
  return {
    add: (part) => waiting.push(part),
    next() {
      if (rest-- > 0) return;
      if (waiting.length) {
        const part = waiting.shift(), materials = [...renderer.compile(part, camera, scene)];
        jobs.push({ part, materials, textures: texturesOf(part, renderer.properties) });
        return;
      }
      const since = performance.now();
      for (const job of jobs) {
        while (true) {
          const i = job.textures.findIndex((map) => map.version > 0);
          if (i < 0) break;
          renderer.initTexture(job.textures.splice(i, 1)[0]);
          if (performance.now() - since > SLICE) return;
        }
      }
      // A map that has not arrived holds back its own part only.
      const ready = jobs.findIndex((job) => !job.textures.length && job.materials.every(built));
      if (ready >= 0) drawAlone(jobs.splice(ready, 1)[0].part, stage);
    },
  };
}
