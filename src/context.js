// A phone may take the graphics memory back while the page is away. Three.js
// draws again by itself once the browser returns it; if the browser never does,
// only a reload helps, and the address brings back the same place.
const PATIENCE_MS = 3000;

export function watchContexts(root) {
  const cards = new WeakMap();
  function forget(canvas) {
    const card = cards.get(canvas);
    clearTimeout(card?.timer);
    card?.element.remove();
    cards.delete(canvas);
  }
  // These events do not bubble, but the way down passes here. A trip that lets
  // go of its context when it closes has already left the page by then.
  root.addEventListener('webglcontextlost', ({ target: canvas }) => {
    forget(canvas);
    const element = document.createElement('div');
    element.className = 'context-lost';
    element.setAttribute('role', 'status');
    element.textContent = '화면을 되살리는 중입니다…';
    canvas.parentNode.append(element);
    const timer = setTimeout(() => {
      element.textContent = '그래픽 연결이 끊겨 화면이 멈췄습니다.';
      const button = document.createElement('button');
      button.textContent = '다시 불러오기';
      button.onclick = () => location.reload();
      element.append(button);
    }, PATIENCE_MS);
    cards.set(canvas, { element, timer });
  }, true);
  root.addEventListener('webglcontextrestored', ({ target }) => forget(target), true);
}
