// Looks out from inside a cylindrical panorama, with true perspective. Plain
// WebGL on purpose: the archive has to work when the 3D library cannot load.
const TILES = 3; // the strip is wider than one texture may be
const PAD = 8; // shared pixels, so filtering never shows a tile's edge
const RAD = Math.PI / 180;
const WIDEST = 78, START = 62; // vertical field of view, degrees
const TILT = [-58, 20];
const DRIFT = 1.1; // degrees per second until someone takes hold
const CHASE = 13; // how eagerly the lens follows the wheel

const vertex = `#version 300 es
in vec2 p; out vec2 at; void main(){ at=p; gl_Position=vec4(p,0.,1.); }`;
const fragment = `#version 300 es
precision highp float;
in vec2 at; out vec4 colour;
uniform sampler2D tiles[${TILES}], sky;
uniform vec2 lens, look, inset, size;
uniform float horizon, scale;
uniform vec4 fade;
vec3 photo(vec2 uv, vec2 dx, vec2 dy) {
  float n=min(floor(uv.x*${TILES}.),${TILES - 1}.);
  vec2 q=vec2(inset.x+(uv.x*${TILES}.-n)*inset.y,uv.y);
  vec2 k=vec2(${TILES}.*inset.y,1.);
  dx*=k; dy*=k;
  if(n<.5) return textureGrad(tiles[0],q,dx,dy).rgb;
  if(n<1.5) return textureGrad(tiles[1],q,dx,dy).rgb;
  return textureGrad(tiles[2],q,dx,dy).rgb;
}
void main(){
  vec3 ray=normalize(vec3(at*lens,-1.));
  float c=cos(look.y), s=sin(look.y);
  ray=vec3(ray.x,ray.y*c-ray.z*s,ray.y*s+ray.z*c);
  float up=asin(clamp(ray.y,-1.,1.));
  float turn=(atan(ray.x,-ray.z)+look.x)/6.2831853;
  vec2 uv=vec2(fract(turn),(horizon-up*scale)/size.y);
  // The seam behind the viewer jumps by a whole turn; the slope must not.
  vec2 dx=vec2(dFdx(turn),dFdx(uv.y)), dy=vec2(dFdy(turn),dFdy(uv.y));
  dx.x-=round(dx.x); dy.x-=round(dy.x);
  vec3 seen=photo(clamp(uv,0.,1.),dx,dy);
  // Nothing was photographed past these edges: let the sky's own colour carry
  // on upwards, and let the ground sink into shadow.
  vec3 near=textureLod(sky,vec2(uv.x,.5),mix(1.5,4.6,smoothstep(.06,.7,up))).rgb, all=textureLod(sky,vec2(.5),6.).rgb;
  vec3 above=mix(near,all*.62,smoothstep(.1,1.15,up));
  seen=mix(seen,above,smoothstep(fade.x,fade.y,up));
  seen=mix(seen,vec3(.035,.022,.014),smoothstep(fade.z,fade.w,-up));
  colour=vec4(seen,1.);
}`;

function program(gl) {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error('panorama shader: ' + gl.getProgramInfoLog(made));
  return made;
}

function upload(gl, unit, source, wrap) {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/** Cuts the strip into overlapping tiles and returns the picture's drawn size. */
function uploadTiles(gl, img) {
  // Phones get a smaller copy: the full strip would take over 100 MB.
  const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), matchMedia('(pointer: coarse)').matches ? 2048 : 4096);
  const ratio = Math.min(1, ((limit - 2 * PAD) * TILES) / img.naturalWidth);
  const body = Math.round((img.naturalWidth * ratio) / TILES), height = Math.round(img.naturalHeight * ratio);
  const canvas = document.createElement('canvas');
  canvas.width = body + 2 * PAD;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  const width = body * TILES;
  for (let n = 0; n < TILES; n++) {
    // Drawing the neighbouring turns too fills the padding across the seam.
    for (const turn of [-1, 0, 1]) pen.drawImage(img, turn * width - n * body + PAD, 0, width, height);
    upload(gl, n, canvas, gl.CLAMP_TO_EDGE);
  }
  canvas.width = canvas.height = 0;
  return { inset: [PAD / (body + 2 * PAD), body / (body + 2 * PAD)] };
}

/** The colour along the top of the photograph, smoothed around the horizon. */
function uploadSky(gl, img, top) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 1;
  const pen = canvas.getContext('2d');
  pen.filter = 'blur(2px)';
  for (const turn of [-64, 0, 64]) pen.drawImage(img, 0, top, img.naturalWidth, 24, turn, 0, 64, 1);
  upload(gl, TILES, canvas, gl.REPEAT);
}

export function canLookAround() {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

/** Degrees from the middle of the view to a point `at` (-1 to 1 across it). */
export const angleOff = (at, fov, aspect = 1) => Math.atan(at * aspect * Math.tan((fov * RAD) / 2)) / RAD;

export function mountPanorama(stage, record, { ready, fail, onTap }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'image-view draggable';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', record.title + ' · 방향키로 둘러보기');
  const zoom = document.createElement('button');
  zoom.className = 'zoom';
  stage.append(canvas, zoom);

  const { horizon, covers, facing } = record.sphere;
  const img = new Image();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fingers = new Map(), taps = tapCounter();
  let gl, at, frame = 0, last = 0, ended = false;
  let yaw = facing * 360, pitch = -7, fov = START;
  let speed = still ? [0, 0] : [DRIFT, 0], held = false, idle = !still;
  let goal = START, aim = [0, 0];
  const scale = () => img.naturalWidth / 360; // photograph pixels per degree
  // Past one photograph pixel per screen pixel there is nothing more to see.
  const closest = () => Math.min(START / 1.4, Math.max(14, canvas.clientHeight / scale()));

  function draw(now) {
    frame = 0;
    if (ended) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (!held) {
      yaw += speed[0] * dt;
      pitch += speed[1] * dt;
      if (!idle) speed = speed.map((v) => v * Math.exp(-3.2 * dt));
    }
    if (goal !== fov) {
      const left = Math.log(goal / fov);
      zoomTo(still || Math.abs(left) < 0.002 ? goal : fov * Math.exp(left * (1 - Math.exp(-CHASE * dt))));
    }
    pitch = Math.max(TILT[0], Math.min(TILT[1], pitch));
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    const tan = Math.tan((fov * RAD) / 2);
    gl.uniform2f(at('lens'), (tan * w) / Math.max(1, h), tan);
    gl.uniform2f(at('look'), yaw * RAD, pitch * RAD);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const label = goal < START - 1 ? '− 원래 크기' : '＋ 확대';
    if (zoom.textContent !== label) zoom.textContent = label;
    if (idle || held || goal !== fov || Math.hypot(...speed) > 0.05) wake();
    else last = 0;
  }
  function wake() {
    if (gl && !frame && !ended) frame = requestAnimationFrame(draw);
  }
  function take() {
    if (idle) speed = [0, 0];
    idle = false;
  }
  /** Changes the lens while the detail under `aim` stays where it is. */
  function zoomTo(next) {
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    yaw += angleOff(aim[0], fov, aspect) - angleOff(aim[0], next, aspect);
    pitch += angleOff(aim[1], fov) - angleOff(aim[1], next);
    fov = next;
  }
  const within = (next) => Math.max(closest(), Math.min(WIDEST, next));
  function point(x, y) {
    const r = canvas.getBoundingClientRect();
    aim = [((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2];
  }
  function widen(ratio) {
    take();
    goal = within(goal * ratio);
    wake();
  }
  function toggle() {
    take();
    goal = goal < START - 1 ? START : within(START / 2);
    wake();
  }
  const perPixel = () => fov / Math.max(1, canvas.clientHeight);

  canvas.onwheel = (e) => {
    e.preventDefault();
    point(e.clientX, e.clientY);
    widen(Math.exp(0.0012 * e.deltaY * (e.deltaMode ? 16 : 1)));
  };
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || fingers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e);
    take();
    held = true;
    speed = [0, 0];
    if (fingers.size === 1) taps.down(e);
    else taps.drop();
  };
  canvas.onpointermove = (e) => {
    const before = fingers.get(e.pointerId);
    if (!before) return;
    fingers.set(e.pointerId, e);
    const other = [...fingers.values()].find((f) => f.pointerId !== e.pointerId);
    if (other) {
      const reach = (f) => Math.max(1, Math.hypot(f.clientX - other.clientX, f.clientY - other.clientY));
      point((e.clientX + other.clientX) / 2, (e.clientY + other.clientY) / 2);
      zoomTo(within((fov * reach(before)) / reach(e)));
      goal = fov;
      return wake();
    }
    const turn = [(before.clientX - e.clientX) * perPixel(), (e.clientY - before.clientY) * perPixel()];
    const took = Math.max(8, e.timeStamp - before.timeStamp) / 1000;
    yaw += turn[0];
    pitch += turn[1];
    speed = speed.map((v, i) => v * 0.5 + (turn[i] / took) * 0.5);
    wake();
  };
  canvas.onlostpointercapture = (e) => {
    const before = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    held = fingers.size > 0;
    const count = before ? taps.up({ clientX: before.clientX, clientY: before.clientY, timeStamp: e.timeStamp }) : 0;
    if (count) onTap?.(before);
    if (count === 2) {
      point(before.clientX, before.clientY);
      toggle();
    }
    // Stopping before letting go means "stay here".
    if (still || held || (before && e.timeStamp - before.timeStamp > 80)) speed = [0, 0];
    wake();
  };
  canvas.onpointercancel = () => taps.drop();
  function key(e) {
    const by = { '+': 1 / 1.35, '=': 1 / 1.35, '-': 1.35, _: 1.35 }[e.key];
    if (by) {
      aim = [0, 0];
      return widen(by), true;
    }
    const push = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!push) return false;
    take();
    if (still) {
      yaw += push[0] * 6;
      pitch += push[1] * 6;
    } else speed = push.map((v, i) => (v ? v * fov * 0.75 : speed[i]));
    wake();
    return true;
  }
  zoom.onclick = () => {
    aim = [0, 0];
    toggle();
  };
  const observer = new ResizeObserver(wake);
  observer.observe(canvas);

  function prepare() {
    try {
      const context = canvas.getContext('webgl2', { alpha: false, antialias: false });
      if (!context) throw new Error('WebGL2 context unavailable');
      const shader = program(context);
      context.useProgram(shader);
      const places = {};
      at = (name) => (places[name] ??= context.getUniformLocation(shader, name));
      context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer());
      context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), context.STATIC_DRAW);
      const corner = context.getAttribLocation(shader, 'p');
      context.enableVertexAttribArray(corner);
      context.vertexAttribPointer(corner, 2, context.FLOAT, false, 0, 0);
      const { inset } = uploadTiles(context, img);
      uploadSky(context, img, covers[0] + 6);
      context.uniform1iv(at('tiles'), [...Array(TILES).keys()]);
      context.uniform1i(at('sky'), TILES);
      context.uniform2f(at('inset'), ...inset);
      context.uniform2f(at('size'), img.naturalWidth, img.naturalHeight);
      context.uniform1f(at('horizon'), horizon);
      context.uniform1f(at('scale'), scale() / RAD);
      const high = (horizon - covers[0]) / scale(), low = (covers[1] - horizon) / scale();
      context.uniform4f(at('fade'), (high - 3.6) * RAD, (high - 0.3) * RAD, (low - 9) * RAD, low * RAD);
      gl = context;
    } catch (error) {
      console.error('[exoscape] panorama', error);
      return fail();
    }
    draw(performance.now());
    ready(canvas);
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // asks the browser to give it back
    gl = null;
    cancelAnimationFrame(frame);
    frame = last = 0;
  });
  canvas.addEventListener('webglcontextrestored', () => !ended && prepare());
  img.onload = prepare;
  img.onerror = fail;
  img.src = './media/' + record.file;
  return {
    key,
    unmount() {
      ended = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      img.onload = img.onerror = null;
      img.src = '';
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

const STILL_PX = 10, QUICK_MS = 300, AGAIN_MS = 320, AGAIN_PX = 40;
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const spot = (e) => ({ x: e.clientX, y: e.clientY, at: e.timeStamp });

/** Tells a tap (1) and a second one in the same place (2) from a drag (0). */
export function tapCounter() {
  let began = null, before = null;
  return {
    down: (e) => (began = spot(e)),
    drop: () => (began = null),
    up(e) {
      const now = spot(e), start = began, first = before;
      began = before = null;
      if (!start || apart(start, now) > STILL_PX || now.at - start.at > QUICK_MS) return 0;
      if (first && now.at - first.at < AGAIN_MS && apart(first, now) < AGAIN_PX) return 2;
      before = now;
      return 1;
    },
  };
}
