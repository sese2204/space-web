import { createHud } from './hud.js';
import { navIndexOfBody } from './bodies.js';

const root = document.getElementById('exo-root');
function readTrip() {
  const match = /^#trip\/([a-z]+)\/([a-z]+)\/(\d{1,4}|\d{8})$/.exec(location.hash);
  // Time travel links carry a date; every other trip carries its progress.
  const dated = match?.[2] === 'time' && match[3].length === 8;
  if (!match || (!dated && +match[3] > 1000)) return;
  const station = match[1] === 'system' ? 0 : navIndexOfBody(match[1]);
  if (station >= 0) return { station, type:match[2], progress:dated ? match[3] : +match[3]/1000 };
}
const trip = readTrip();
const start = trip?.station ?? navIndexOfBody('earth');
let scene;
const syncScene = () => scene?.setPaused(!!root.querySelector('dialog[open]'));
const hud = createHud(root, start, {
  onGo: (i) => scene?.flyTo(i),
  onView: syncScene,
});

// The opening shot plays only on a plain visit, never over a shared link.
if (!trip) root.classList.add('arriving');
const reveal = () => root.classList.remove('arriving');
setTimeout(reveal, 9000);
root.addEventListener('pointerdown', reveal, { once:true });
root.addEventListener('keydown', reveal, { once:true });

if (trip) hud.resume(trip.type,trip.progress);
window.addEventListener('hashchange',()=>{
  const next = readTrip();
  if (!next) return;
  root.querySelector('.viewer[open]')?.close();
  root.querySelector('.explore[open]')?.close();
  hud.go(next.station);
  hud.resume(next.type,next.progress);
});
root.querySelector('.explore').addEventListener('close',event=>{
  if (!event.target.open && readTrip()) history.replaceState(null,'',location.pathname+location.search);
});

// The local archive stays usable if the CDN or WebGL is unavailable.
try {
  const { createScene } = await import('./scene.js');
  scene = createScene(root.querySelector('canvas'), root.querySelector('#exo-labels'), {
    frame: root.querySelector('#view-frame'),
    start: hud.station(),
    onSelectPoi: hud.showPoi,
    onZoomOut: hud.zoomOut,
    onSelectBody: hud.go,
    onDate: hud.showDate,
    onArrive: reveal,
    intro: !trip,
  });
  syncScene();
} catch (error) {
  reveal();
  console.error('[exoscape] 3D initialization failed', error);
  root.querySelector('.scene-error').hidden = false;
}
