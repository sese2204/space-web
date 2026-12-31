// An on-screen marker that leads to a point in the scene, even behind you.
import * as T from 'three';

export function createSeeker(stage, canvas, camera) {
  const mark = document.createElement('div'), here = new T.Vector3(), view = new T.Matrix4();
  mark.className = 'seeker';
  mark.innerHTML = '<i></i><span></span>';
  mark.hidden = true;
  stage.append(mark);
  const [ring, label] = mark.children;
  return {
    hide: () => (mark.hidden = true),
    /** `veiled`: something solid stands in between. Returns whether the target is out of view. */
    point(target, text, veiled = false) {
      mark.hidden = false;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      camera.updateMatrixWorld();
      here.copy(target).applyMatrix4(view.copy(camera.matrixWorld).invert());
      const behind = here.z > 0;
      here.applyMatrix4(camera.projectionMatrix);
      let { x, y } = here;
      if (behind) (x = -x), (y = -y);
      const off = behind || Math.abs(x) > 0.9 || Math.abs(y) > 0.72;
      if (off) {
        // On small screens the buttons reach higher, so the arrow stops above them.
        const low = h < 520 ? 0.3 : w < 620 ? 0.42 : 0.6;
        const k = 1 / Math.max(Math.abs(x) / 0.74, Math.abs(y) / (y < 0 ? low : 0.6), 0.0001);
        x *= k;
        y *= k;
      }
      mark.classList.toggle('off', off);
      mark.classList.toggle('veiled', veiled);
      mark.classList.toggle('flip', x > (w < 620 ? 0.1 : 0.6)); // thumbs own the right edge of a phone
      mark.style.transform = `translate(${((x + 1) / 2) * w}px,${((1 - y) / 2) * h}px)`;
      ring.style.transform = off ? `rotate(${Math.atan2(x * w, y * h)}rad)` : '';
      if (label.textContent !== text) label.textContent = text;
      return off;
    },
  };
}
export const metres = (d) => (d < 10 ? d.toFixed(1) : d < 1000 ? Math.round(d) : (d / 1000).toFixed(1) + ' k') + (d < 1000 ? ' m' : 'm');
