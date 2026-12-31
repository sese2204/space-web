import { createHud } from './hud.js';
import { BODIES, navIndexOfBody } from './bodies.js';
import { TEX } from './config.js';
import { createRoute, HOME } from './route.js';
import { watchContexts } from './context.js';
import { ahead } from './ahead.js';
import { highlights } from './lobby.js';

const LOST = '링크를 찾을 수 없어 홈으로 왔어요';
const NOTICE_MS = 5000, MENU_MS = 2000;

const root = document.getElementById('exo-root');
const notice = root.querySelector('.notice');
// Browsers without popovers get a plain line above the page.
const floats = 'showPopover' in notice;
notice.hidden = !floats;
let scene, hud, hush;
function notify(text) {
  notice.textContent = text;
  // The top layer keeps the line above any dialog.
  if (!floats) notice.hidden = false;
  else if (!notice.matches(':popover-open')) notice.showPopover();
  clearTimeout(hush);
  hush = setTimeout(() => (floats ? notice.hidePopover() : (notice.hidden = true)), NOTICE_MS);
}

watchContexts(root);

const route = createRoute((view, before, lost) => {
  // Going back puts away what a trip has opened on itself before the trip.
  if (before.trip && !before.photo && !view.trip && hud.back()) return false;
  hud.show(view);
  if (lost) notify(LOST);
});
// A shared trip needs its own files before the globe behind it.
if (route.view.trip) ahead({ at: route.view.station, type: route.view.trip.split('/')[0] });
const plain = route.view.station === HOME;
const syncScene = () => scene?.setPaused(!!root.querySelector('dialog[open]'));
const opening = route.view.from || route.view.station;
hud = createHud(root, Math.max(0, navIndexOfBody(opening === HOME ? 'earth' : opening)), {
  onGo: (i) => scene?.flyTo(i),
  onRecenter: () => scene?.recenter(),
  onRun: (running) => scene?.setRunning(running),
  onToday: () => scene?.today(),
  onView: syncScene,
  onChange: route.set,
});

// The opening shot plays only on a plain visit, never over a shared link. The
// menu does not wait for it: slow networks would hide the way in for too long.
if (plain) {
  root.classList.add('arriving');
  // Ask for the first maps now rather than once the scene has been built.
  for (const file of BODIES[navIndexOfBody('earth') - 1].render.first) {
    const link = document.createElement('link');
    Object.assign(link, { rel: 'preload', as: 'image', crossOrigin: 'anonymous', href: TEX + file });
    document.head.append(link);
  }
}
const reveal = () => root.classList.remove('arriving');
setTimeout(reveal, MENU_MS);
for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, reveal, { once: true, passive: true });

hud.show(route.view);
if (route.lost) notify(LOST);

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
    onArrive() {
      reveal();
      // Earth is in place: the first card is the likeliest next step.
      if (plain && !navigator.connection?.saveData) ahead(highlights[0]);
    },
    intro: plain,
    asleep: !!root.querySelector('dialog[open]'),
  });
  syncScene();
} catch (error) {
  reveal();
  console.error('[exoscape] 3D initialization failed', error);
  root.classList.add('flat');
  root.querySelector('.scene-error').hidden = false;
}
