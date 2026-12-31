// Fetches what a trip needs before its code gets round to asking. The trip then
// finds everything in the browser's cache, or already on its way.
const code = {
  land: () => import('./expedition.js'),
  eva: () => import('./eva.js'),
  rings: () => import('./rings.js'),
  hole: () => import('./hole.js'),
  birthday: () => import('./birthday.js'),
};
const landers = { mars: 'viking', moon: 'eagle', venus: 'viking', mercury: 'viking' };

/** The large files a trip cannot open without. */
export function needs({ at, type, with: options }) {
  if (type === 'eva') return ['iss.glb'];
  if (type !== 'land') return [];
  const ground = ['mars', 'moon'].includes(at) ? ['maps/' + at + '.dem', 'maps/' + at + '.webp'] : [];
  return [...ground, (options?.unit || landers[at]) + '.glb'];
}

const asked = new Set();
export function ahead(trip) {
  const files = needs(trip).filter((file) => !asked.has(file));
  files.forEach((file) => asked.add(file));
  if (trip.type !== 'land') import('./voyage.js').catch(() => {});
  code[trip.type]?.().catch(() => {});
  // Read to the end, or the browser would not keep it.
  return Promise.all(files.map((file) => fetch('./media/' + file).then((r) => r.arrayBuffer()).catch(() => asked.delete(file))));
}
