import { createHud } from './hud.js';
import { navIndexOfBody } from './bodies.js';

const root = document.getElementById('exo-root');
const start = navIndexOfBody('earth');
let scene;
const syncScene = () => scene?.setPaused(!!root.querySelector('dialog[open]'));
const hud = createHud(root, start, {
  onGo: (i) => scene?.flyTo(i),
  onView: syncScene,
});

// The local archive stays usable if the CDN or WebGL is unavailable.
try {
  const { createScene } = await import('./scene.js');
  scene = createScene(root.querySelector('canvas'), root.querySelector('#exo-labels'), {
    frame: root.querySelector('#view-frame'),
    start: hud.station(),
    onSelectPoi: hud.showPoi,
    onSelectBody: hud.go,
  });
  syncScene();
} catch (error) {
  console.error('[exoscape] 3D initialization failed', error);
  root.querySelector('.scene-error').hidden = false;
}
