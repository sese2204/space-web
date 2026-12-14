import * as T from 'three';
import { PTEX } from './config.js';
import { cells, span, ground } from './terrain.js';

const clamp = T.MathUtils.clamp;
const radians = T.MathUtils.degToRad;
const lerp = T.MathUtils.lerp;
const smooth = (x, a, b) => T.MathUtils.smoothstep(x, a, b);

export async function mount(host, signal, site, photo) {
  const mars = site === 'mars';
  const size = span[site], limit = size * 0.44;
  const base = './media/maps/';
  const textures = new T.TextureLoader();
  const [samples, map, globe] = await Promise.all([
    fetch(base + site + '.bin', { signal }).then(async r => {
      if (!r.ok) throw Error(r.statusText);
      return new Int16Array(await r.arrayBuffer());
    }),
    textures.loadAsync(base + site + '.webp'),
    textures.loadAsync(mars ? PTEX + 'marsmap1k.jpg' : base + 'lroc_color_2k.jpg').catch(() => null),
  ]);
  if (signal.aborted) return;
  if (samples.length !== (cells+1)**2) throw Error('Invalid elevation grid');
  host.innerHTML = `<section class="surface">
    <canvas tabindex="0" aria-label="3D 지형. 드래그로 시선을 바꾸고 WASD로 이동하세요"></canvas>
    <div class="telemetry"><small>SIMULATION / ${mars ? 'MRO · HiRISE' : 'LRO · LROC'}</small>
      <h2>${mars ? '예제로 · 착륙지 동쪽' : '고요의 바다'}</h2><output></output>
    </div>
    <div class="locator"><img alt="북쪽이 위인 지형 지도"><i></i></div>
    <div class="walk-pad" hidden><button data-key="KeyW" aria-label="전진">↑</button>
      <button data-key="KeyA" aria-label="왼쪽 이동">←</button><button data-key="KeyS" aria-label="후진">↓</button>
      <button data-key="KeyD" aria-label="오른쪽 이동">→</button></div>
    <div class="walk-help">드래그로 둘러보기 · WASD 이동 · Shift 가속</div>
    <div class="flight-actions"><button class="skip">착륙 건너뛰기</button><button class="reset" hidden>시작점</button>
      <button class="real">실제 ${mars ? '로버' : '착륙선'} 시점</button></div>
    <div class="dust"></div>
  </section>`;
  const q = s => host.querySelector(s);
  q('.locator img').src = map.image.src;
  const canvas = q('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(1.65, devicePixelRatio));
  const camera = new T.PerspectiveCamera(66, 1, .08, 8000);
  camera.rotation.order = 'YXZ';
  const world = new T.Scene(), space = new T.Scene();
  let raf, lastWidth, lastHeight;
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(raf);
    for (const scene of [world, space]) scene.traverse(obj => {
      obj.geometry?.dispose();
      obj.material?.dispose();
      if (obj.isInstancedMesh) obj.dispose();
    });
    map.dispose();
    globe?.dispose();
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }, { once: true });

  const grid = new T.PlaneGeometry(size, size, cells, cells);
  grid.rotateX(-Math.PI / 2);
  for (let k = 0; k < samples.length; k++) grid.attributes.position.setY(k, samples[k] / 100);
  grid.computeVertexNormals();
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const material = new T.MeshLambertMaterial({ map, color: mars ? 0xffb082 : 0xe8e6e3 });
  // Fine regolith grain is illustrative. Elevations stay on the measured grid.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 sand = floor(vMapUv * 150000.);
      vec3 p = fract(sand.xyx * .1031);
      p += dot(p, p.yzx + 33.33);
      float grain = fract((p.x+p.y)*p.z) - .5;
      diffuseColor.rgb *= 1. + grain * .46 * (1. - smoothstep(2., 16., length(vViewPosition)));
    `);
  };
  const terrain = new T.Mesh(grid, material);
  terrain.receiveShadow = true;
  world.add(terrain);
  const sun = new T.DirectionalLight(mars ? 0xffe0bc : 0xfff6ee, mars ? 2.7 : 2);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera, { left:-28, right:28, top:28, bottom:-28, near:1, far:180 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .035;
  world.add(sun.target);
  const sunlight = new T.Vector3(-1,.6,-.3).normalize().multiplyScalar(90);
  sun.position.copy(sunlight);
  world.add(sun, new T.HemisphereLight(0xfff5ec, 0x836456, mars ? 1.8 : 1.4));
  const sky = new T.Mesh(new T.SphereGeometry(3950, 48, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 dir; void main(){
      vec3 d=normalize(dir);
      float s=distance(d,normalize(vec3(-1.,.6,-.3)));
      vec3 c=${mars ? 'mix(vec3(.9,.68,.5),vec3(.39,.27,.21),pow(max(d.y,0.),.58)) + vec3(.4,.55,.7)*exp(-6.*s)' : 'vec3(.003,.004,.008)+.15*exp(-28.*s)'};
      gl_FragColor=vec4(c+vec3(1.-smoothstep(.008,.011,s)),1.);
    }`,
  }));
  world.add(sky);
  if (mars) world.fog = new T.FogExp2(0xe3aa7d, .00195);
  else world.fog = new T.Fog(0x16151a, 510, 1280);

  const floor = (x,z) => ground(samples, size, x, z);
  const rock = new T.InstancedMesh(new T.DodecahedronGeometry(1), new T.MeshStandardMaterial({
    color: mars ? 0x7b5341 : 0x666462, flatShading: true,
  }), 9000);
  const dummy = new T.Object3D();
  const random = () => T.MathUtils.seededRandom();
  T.MathUtils.seededRandom(391);
  for (let i = 0; i < rock.count; i++) {
    const range = i < 4000 ? 80 : limit;
    const x = (random()*2-1)*range, z = (random()*2-1)*range;
    const radius = .04 + random()**5 * (i < 4000 ? .45 : 1.25);
    dummy.position.set(x, floor(x,z)-radius*.09, z);
    dummy.rotation.set(.1, random()*6.28, random()*.3);
    dummy.scale.set(radius, radius*(.25+random()*.48), radius*.84);
    dummy.updateMatrix();
    rock.setMatrixAt(i, dummy.matrix);
  }
  rock.castShadow = true;
  world.add(rock);
  if (globe) {
    globe.colorSpace = T.SRGBColorSpace;
    const target = new T.Mesh(new T.SphereGeometry(100, 128, 96), new T.MeshBasicMaterial({map: globe}));
    target.rotation.order = 'YXZ';
    target.rotation.y = radians(-90 - (mars ? 77.49 - 180 : 23.47));
    // Rotate the target latitude to the centre in camera space.
    target.rotateOnWorldAxis(new T.Vector3(1,0,0), radians(mars ? 18.46 : .67));
    space.add(target);
  }
  const keys = new Set();
  const pad = q('.walk-pad'), reset = q('.reset'), skip = q('.skip');
  const marker = q('.locator i'), status = q('output'), fade = q('.dust');
  let x, z, yaw, pitch, drag, elapsed = 0, last = 0, clock = 0;
  const duration = 10;
  function land() {
    elapsed = duration;
    x = z = 0;
    yaw = -.68;
    pitch = -.065;
    pad.hidden = reset.hidden = false;
    skip.hidden = true;
    canvas.focus({ preventScroll: true });
  }
  reset.onclick = skip.onclick = land;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) land();
  q('.real').onclick = () => { keys.clear(); photo(); };
  const active = () => !document.querySelector('.viewer[open]') && !document.hidden;
  window.addEventListener('keydown', e => {
    if (active() && !e.metaKey && !e.ctrlKey) keys.add(e.code);
  }, { signal });
  window.addEventListener('keyup', e => keys.delete(e.code), { signal });
  window.addEventListener('blur', () => keys.clear(), { signal });
  pad.querySelectorAll('button').forEach(btn => {
    btn.onpointerdown = e => { btn.setPointerCapture(e.pointerId); keys.add(btn.dataset.key); };
    btn.onlostpointercapture = () => keys.delete(btn.dataset.key);
  });
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); drag = e; };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onpointermove = e => {
    if (drag?.pointerId !== e.pointerId || elapsed < duration) return;
    yaw -= (e.clientX-drag.clientX)*.004;
    pitch = clamp(pitch-(e.clientY-drag.clientY)*.004, -1.48, 1.45);
    drag = e;
  };
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last)/1000, .065);
    last = now;
    if (!active()) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w !== lastWidth || h !== lastHeight) {
      lastWidth = w; lastHeight = h;
      renderer.setSize(w,h,false);
      camera.aspect = w/h;
      camera.updateProjectionMatrix();
    }
    const before = elapsed;
    elapsed = Math.min(duration, elapsed+dt);
    if (before < duration && elapsed === duration) land();
    const orbit = globe && elapsed < 3.2;
    fade.style.opacity = globe ? 1-smooth(Math.abs(elapsed-3.2), .02, .86) : 0;
    if (orbit) {
      camera.position.set(0,0,lerp(300,104,smooth(elapsed,0,3.3)));
      camera.rotation.set(0,0,0);
      status.textContent = '궤도 접근';
    } else {
      let altitude = 0;
      if (elapsed < duration) {
        const t = 1-smooth(elapsed,globe ? 3.2 : 0,duration);
        x = -t*105; z = t*132;
        altitude = 450*t**1.65;
        yaw = -.68;
        pitch = lerp(-.065,-1.3,t);
        status.textContent = (mars ? '대기권 하강 · ' : '하강 · ') + Math.round(altitude) + ' m';
      } else {
        const forward = +keys.has('KeyW') - keys.has('KeyS');
        const right = +keys.has('KeyD') - keys.has('KeyA');
        yaw += (+keys.has('ArrowLeft') - keys.has('ArrowRight')) * dt * 1.6;
        pitch = clamp(pitch + (+keys.has('ArrowUp') - keys.has('ArrowDown'))*dt, -1.48, 1.45);
        const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 30 : 7) * dt / Math.max(1, Math.hypot(right, forward));
        x = clamp(x+(right*Math.cos(yaw)-forward*Math.sin(yaw))*speed,-limit,limit);
        z = clamp(z-(right*Math.sin(yaw)+forward*Math.cos(yaw))*speed,-limit,limit);
        if (right || forward) clock += dt*10;
        status.textContent = (Math.max(Math.abs(x),Math.abs(z)) >= limit ? '구역 경계 · ' : '') +
          '시작점에서 ' + Math.round(Math.hypot(x,z)) + ' m · 높이차 ' + (Math.round(floor(x,z)*10)/10).toFixed(1) + ' m';
      }
      camera.position.set(x, floor(x,z)+1.75+altitude+.035*Math.sin(clock), z);
      camera.rotation.set(pitch,yaw,0);
      sky.position.copy(camera.position);
      // Sun and rocks are static. Only refresh nearby contact shadows when
      // walking far enough to leave the central part of the shadow map.
      if (!sun.shadow.map || Math.hypot(x-sun.target.position.x,z-sun.target.position.z) > 10) {
        sun.target.position.set(x,floor(x,z),z);
        sun.position.copy(sun.target.position).add(sunlight);
        renderer.shadowMap.needsUpdate = true;
      }
      marker.style.transform = 'translate('+x/size*100+'cqw,'+z/size*100+'cqw) rotate('+(-yaw)+'rad)';
    }
    renderer.render(orbit ? space : world,camera);
  }
  raf = requestAnimationFrame(frame);
}
