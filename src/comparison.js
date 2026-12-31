import * as T from 'three';
import { stars, smooth, clamp } from './voyage.js';
import { mainland } from './data/korea.js';
import { caption, createSun, turnTo, world } from './lightride.js';
import { NOISE_GLSL } from './shaders.js';
import { warmUp } from './warmup.js';

const CITIES = [['서울', 126.98, 37.57], ['부산', 129.07, 35.18]];

function outline() {
  const place = ([lon, lat]) => new T.Vector2(((lon - 127.8) * 89) / 3389.5, ((lat - 36.3) * 111) / 3389.5);
  const flat = mainland.map(place);
  const lift = (x, y) => new T.Vector3(x, y, Math.sqrt(1 - x * x - y * y) + 0.0015);
  // The view never turns the outline away, so it can be drawn over the globe.
  const paint = (opacity) => new T.MeshBasicMaterial({ color: 0x91edff, transparent: true, opacity, depthTest: false });
  const face = new T.ShapeGeometry(new T.Shape(flat)),
    at = face.attributes.position;
  for (let i = 0; i < at.count; i++) at.setXYZ(i, ...lift(at.getX(i), at.getY(i)).toArray());
  const path = new T.CatmullRomCurve3(flat.map((p) => lift(p.x, p.y)), true, 'catmullrom', 0);
  const group = new T.Group();
  group.add(new T.Mesh(face, paint(0.13)), new T.Mesh(new T.TubeGeometry(path, 1200, 0.00075, 6, true), paint(1)));
  const ends = CITIES.map(([, ...at]) => place(at)).map((p) => lift(p.x, p.y));
  const road = new T.Mesh(new T.TubeGeometry(new T.LineCurve3(...ends), 1, 0.0004, 6), paint(0.6));
  const names = CITIES.map(([text], i) => {
    const dot = new T.Mesh(new T.CircleGeometry(0.0014, 24), paint(1)), mark = caption(text);
    dot.material.color.set(0xffffff);
    dot.position.copy(ends[i]);
    mark.position.copy(ends[i]);
    mark.center.set(i ? 0.43 : 0.39, i ? 1.3 : 0.3);
    group.add(dot, mark);
    return mark;
  });
  group.add(road);
  return {
    group,
    /** Names keep their size on screen while the outline grows beneath them. */
    fit(radius, near, words) {
      group.scale.setScalar(radius);
      names.forEach((mark) => {
        mark.scale.set((0.3 * words) / radius, (0.0375 * words) / radius, 1);
        mark.material.opacity = near;
      });
    },
  };
}

// A black disk alone is invisible against space. The rim marks the horizon.
function blackHole() {
  const hole = new T.Mesh(new T.CircleGeometry(1, 128), new T.MeshBasicMaterial({ color: 0 }));
  const glow = new T.Mesh(
    new T.PlaneGeometry(5, 5),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      // Pushed to the far plane: its light stays behind the sun standing next to it.
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.99999; }',
      fragmentShader: `varying vec2 p;
        void main(){ float d=length(p)-1.; if(d<-.06) discard;
          float v=exp(-abs(d)*26.)+.34*exp(-max(0.,d)*4.5)*(1.-smoothstep(1.,1.45,d));
          gl_FragColor=vec4(mix(vec3(1.,.5,.18),vec3(1.,.9,.68),exp(-abs(d)*12.)),v); }`,
    }),
  );
  glow.renderOrder = 2;
  hole.add(glow);
  return hole;
}

const DURATION = 74;
const READABLE = 640; // height of a view, in pixels, whose names are 12 px tall
const LOW = 560; // the height below which voyage.css sets the text beside the scene
const ARRIVE = 0.565; // the last star has settled; the rest of its chapter is a rest
const CHAPTERS = [0.635, 0.87]; // where the mountains and then Korea begin

// Everything stands in one line at one scale; only the camera moves away.
const line = [
  ['moon', '달', 3474, '지구에서 가장 먼저 만나는 천체입니다. 서울에서 부산까지의 약 열 배입니다.'],
  ['earth', '지구', 12742, '우리가 아는 모든 사람이 여기에 삽니다.'],
  ['neptune', '해왕성', 49244, '지구 네 개를 나란히 놓은 것과 비슷합니다.'],
  ['jupiter', '목성', 139820, '지구 열한 개를 나란히 놓은 너비입니다.'],
  ['sun', '태양', 1392700, '이제 지구는 점 하나입니다. 지름은 지구의 109배입니다.'],
  ['hole', '궁수자리 A*', 25400000, '우리은하 중심의 블랙홀입니다. 비회전 모형의 지평선이며 테두리의 빛은 연출입니다.'],
  ['rigel', '리겔', 110000000, '오리온자리의 푸른 초거성입니다. 지름은 추정치입니다.'],
  ['betelgeuse', '베텔게우스', 1064000000, '태양 자리에 놓으면 화성 궤도까지 별 안에 들어갑니다. 지름은 추정치입니다.'],
];
const last = line.length - 1;
/** Kilometres the view should span vertically while item i is the subject. */
const frame = (i) => line[i][2] * 1.75;

// Olympus Mons and Everest from measured elevations, both at one scale in all
// three directions. One unit is 100 km; +X east, +Y up, -Z north.
const MARS = 33.895;
const HOME = [18.65, -133.8]; // the middle of the Olympus sheet
const CAMP = [-3.42, 0.95]; // where Everest is set down, east and south of it
const SUN = new T.Vector3(-0.8, 0.42, -0.42).normalize();

/** A point `east`, `south` and `up` of Olympus, following the curve of Mars. */
function onMars(east, south, up) {
  const degree = 0.59158,
    lat = T.MathUtils.degToRad(HOME[0] - south / degree),
    lon = T.MathUtils.degToRad(east / (degree * Math.cos(lat))),
    home = T.MathUtils.degToRad(HOME[0]),
    r = MARS + up;
  return new T.Vector3(
    Math.cos(lat) * Math.sin(lon) * r,
    (Math.sin(lat) * Math.sin(home) + Math.cos(lat) * Math.cos(home) * Math.cos(lon)) * r - MARS,
    -(Math.sin(lat) * Math.cos(home) - Math.cos(lat) * Math.sin(home) * Math.cos(lon)) * r,
  );
}

const groundVertex = `attribute float height, shade, foot; attribute vec2 slope; attribute vec3 out_;
  uniform float raise; varying vec2 at, tilt; varying float up, lit, skirt; varying vec3 where;
  void main(){ at=uv; tilt=slope*raise; up=height; lit=shade; skirt=foot;
    vec4 w=modelMatrix*vec4(position+out_*height*raise,1.); where=w.xyz;
    gl_Position=projectionMatrix*viewMatrix*w; }`;
// `surface` paints the bare colour; light and haze are shared so that the two
// mountains sit in the same air.
const groundFragment = (surface) => `varying vec2 at, tilt; varying float up, lit, skirt; varying vec3 where;
  uniform sampler2D map; uniform vec3 sun; ${NOISE_GLSL}
  void main(){
    float far=distance(where,cameraPosition), near=1.-smoothstep(1.2,5.,far);
    vec2 slope=tilt, spot=at; float alpha=1.; vec3 col;
    ${surface}
    vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
    float sunlit=max(0.,dot(n,sun))*lit;
    col*=vec3(1.,.93,.84)*sunlit*2.5+vec3(.2,.17,.17)*(.6+.4*n.y);
    float high=max(0.,length(cameraPosition+vec3(0.,${MARS},0.))-${MARS});
    float air=1.-exp(-far*.03*(.3/(high+.3)));
    col=mix(col,vec3(.72,.5,.36),air);
    gl_FragColor=vec4(pow(col,vec3(1./2.2)),alpha); }`;
const ground = (surface, uniforms) =>
  new T.ShaderMaterial({
    uniforms: { raise: { value: 1 }, sun: { value: SUN }, map: { value: null }, ...uniforms },
    transparent: true,
    vertexShader: groundVertex,
    fragmentShader: groundFragment(surface),
  });
// The mosaic already holds sunlit cliffs; they are held back so that the light
// added here does not burn them out.
const PLAIN = `col=texture2D(map,vec2(spot.x,1.-spot.y)).rgb*vec3(1.12,.94,.78);
    float bare=dot(col,vec3(.3,.5,.2)); col*=min(1.,(.2+.12*max(0.,bare-.2))/max(bare,.001));
    col*=mix(vec3(1.),vec3(1.24,.87,.62),smoothstep(.16,.45,bare));`;
const SOIL = PLAIN + `
    vec3 q=vec3(where.xz*9.,1.);
    float grain=fbm(q*2.3), fine=fbm(q*11.);
    col*=1.+near*((grain-.47)*.55+(fine-.47)*.6);
    slope+=near*(vec2(fbm(q*5.+3.),fbm(q*5.+17.))-.47)*.5*(.35+2.*min(1.,length(tilt)));`;
const RUST = SOIL + `
    vec2 edge=min(at,1.-at); alpha=smoothstep(0.,.1,min(edge.x,edge.y));`;
const WIDTH = 10, FOOT = 0.6; // of the two sheets
// Everest's foot turns into the very ground it stands on, which then carries
// the mountain's shadow and nothing else.
const SNOW = `
    vec3 q=vec3(where.xz*30.,up*30.);
    float grain=fbm(q*1.4), fine=fbm(q*5.5), steep=length(tilt);
    vec2 rough=tilt+(vec2(fbm(q*2.6+3.),fbm(q*2.6+17.))-.47)*.9;
    float snow=smoothstep(.04,.053,up+(grain-.5)*.02)*(1.-smoothstep(.75,1.35,steep+(fine-.5)*.9));
    vec3 rock=mix(vec3(.075,.068,.066),vec3(.2,.165,.14),grain)*(.7+.6*fine);
    vec3 stone=mix(rock,vec3(.78,.83,.9),snow);
    float dust=smoothstep(.22,.86,skirt+(grain-.5)*.5-.12*min(1.,steep));
    spot=.5+(vec2(${CAMP[0]},${-CAMP[1]})+(at-.5)*${FOOT})/${WIDTH}.;
    {${SOIL}}
    col=mix(stone,col,dust); slope=mix(rough,slope,dust);
    vec2 rim=min(at,1.-at);
    alpha=max(1.-smoothstep(.84,.985,skirt),smoothstep(0.,.15,1.-lit)*smoothstep(0.,.08,min(rim.x,rim.y)));`;

/** Turns a square of samples in metres, north row first, into ground. */
async function sheet(samples, width, shape, material, breathe) {
  const n = Math.sqrt(samples.length),
    step = width / (n - 1),
    h = Float32Array.from(samples, (v, i) => shape(v / 1e5, ((i % n) / (n - 1) - 0.5) * width, (Math.floor(i / n) / (n - 1) - 0.5) * width));
  const position = new Float32Array(n * n * 3), out = new Float32Array(n * n * 3), slope = new Float32Array(n * n * 2),
    uv = new Float32Array(n * n * 2), shade = new Float32Array(n * n), index = new Uint32Array((n - 1) ** 2 * 6);
  // Cast shadows, once: walk from each sample towards the sun.
  const flat = Math.hypot(SUN.x, SUN.z), dx = SUN.x / flat, dz = SUN.z / flat, climb = SUN.y / flat;
  const reach = Math.min(130, Math.ceil(0.25 / climb / step));
  let corner = 0;
  for (let j = 0; j < n; j++) {
    await breathe();
    for (let i = 0; i < n; i++) {
      const k = j * n + i, x = (i / (n - 1) - 0.5) * width, z = (j / (n - 1) - 0.5) * width;
      const foot = onMars(x, z, 0), top = onMars(x, z, 1).sub(foot);
      foot.toArray(position, k * 3);
      top.toArray(out, k * 3);
      const e = Math.min(n - 1, i + 1), w = Math.max(0, i - 1), s = Math.min(n - 1, j + 1), o = Math.max(0, j - 1);
      slope[k * 2] = (h[j * n + e] - h[j * n + w]) / ((e - w) * step);
      slope[k * 2 + 1] = (h[s * n + i] - h[o * n + i]) / ((s - o) * step);
      uv[k * 2] = i / (n - 1);
      uv[k * 2 + 1] = 1 - j / (n - 1);
      let wall = 0;
      for (let m = 2; m < reach; m++) {
        const a = Math.round(i + dx * m), b = Math.round(j + dz * m);
        if (a < 0 || b < 0 || a >= n || b >= n) break;
        wall = Math.max(wall, (h[b * n + a] - h[k]) / (m * step));
      }
      shade[k] = 1 - 0.85 * smooth(wall, climb * 0.82, climb * 1.12);
      if (i < n - 1 && j < n - 1) for (const v of [k, k + n, k + 1, k + 1, k + n, k + n + 1]) index[corner++] = v;
    }
  }
  const geo = new T.BufferGeometry();
  const set = (name, data, size) => geo.setAttribute(name, new T.BufferAttribute(data, size));
  set('position', position, 3);
  set('out_', out, 3);
  set('slope', slope, 2);
  set('uv', uv, 2);
  set('height', h, 1);
  set('shade', shade, 1);
  geo.setIndex(new T.BufferAttribute(index, 1));
  const mesh = new T.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** The rest of Mars around the sheet, and the dusty air along its edge. */
function planet(map) {
  const geo = new T.SphereGeometry(MARS - 0.045, 256, 160),
    count = geo.attributes.position.count;
  for (const [name, size] of [['height', 1], ['slope', 2], ['out_', 3]])
    geo.setAttribute(name, new T.BufferAttribute(new Float32Array(count * size), size));
  geo.setAttribute('shade', new T.BufferAttribute(new Float32Array(count).fill(1), 1));
  const ball = new T.Mesh(geo, ground(PLAIN, { map: { value: map } }));
  ball.renderOrder = -2;
  const air = new T.Mesh(
    new T.SphereGeometry(MARS + 1.5, 128, 96),
    new T.ShaderMaterial({
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec3 w; void main(){ vec4 q=modelMatrix*vec4(position,1.); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }',
      fragmentShader: `varying vec3 w; void main(){
        vec3 c=cameraPosition+vec3(0.,${MARS},0.), d=normalize(w-cameraPosition);
        float h=max(0.,length(c+d*max(0.,-dot(c,d)))-${MARS});
        float dust=exp(-h/.13), veil=exp(-h/.42);
        gl_FragColor=vec4(mix(vec3(.62,.5,.5),vec3(.93,.76,.62),dust),dust*.8+veil*.2); }`,
    }),
  );
  air.renderOrder = -3;
  for (const part of [ball, air]) part.position.y = -MARS;
  turnTo(ball, ...HOME, new T.Vector3(0, 1, 0), new T.Vector3(0, 0, -1));
  return [ball, air];
}

const PEAKS = [['에베레스트 8.85 km', ...CAMP, 0.0885], ['올림푸스산 21.9 km', 0.27, 0.42, 0.212]];

/** A map decoded away from the page's own thread, so its arrival drops no frame. */
async function picture(name, signal) {
  const response = await fetch('./media/maps/' + name + '.webp', { signal });
  if (!response.ok) throw Error(name + ' ' + response.status);
  const map = new T.Texture(await createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  // A bitmap cannot be flipped on upload, and older Safari ignores a flip asked
  // of the decoder. It stays north row first and is read upside down.
  map.flipY = false;
  map.repeat.y = -1;
  map.offset.y = 1;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

/** Hands the page back between slices of long work. `slice` gives the milliseconds of each. */
function breather(slice, signal) {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < slice()) return;
    await new Promise(requestAnimationFrame);
    if (signal.aborted) throw Error('closed');
    since = performance.now();
  };
}

/** Height of the Olympus sheet, in units, `east` and `south` of its middle. */
function groundAt(samples, east, south) {
  const n = Math.sqrt(samples.length), x = (east / WIDTH + 0.5) * (n - 1), y = (south / WIDTH + 0.5) * (n - 1),
    i = Math.floor(x), j = Math.floor(y), at = (a, b) => samples[(j + b) * n + i + a], mix = T.MathUtils.lerp;
  return mix(mix(at(0, 0), at(1, 0), x - i), mix(at(0, 1), at(1, 1), x - i), y - j) / 1e5;
}

async function loadPeaks(signal, viking, slice) {
  const grid = async (name) => {
    const response = await fetch('./media/maps/' + name + '.bin', { signal });
    if (!response.ok) throw Error(name + ' ' + response.status);
    return new Int16Array(await response.arrayBuffer());
  };
  const [olympus, everest, close, wide] = await Promise.all([grid('olympus'), grid('everest'), picture('olympus', signal), viking]);
  const group = new T.Group(), breathe = breather(slice, signal);
  const shield = await sheet(olympus, WIDTH, (h) => h, ground(RUST, { map: { value: close } }), breathe);
  // The real mountain rises from a high plateau. Away from the summit its
  // ground is led down to the plain, in spurs rather than a round edge.
  const spread = (x, z) => {
    const a = Math.atan2(z, x), spur = 0.03 * Math.sin(a * 3 + 1) + 0.02 * Math.sin(a * 7 + 2) + 0.012 * Math.sin(a * 13);
    return smooth(Math.hypot(x, z) * (1 - spur * 4), 0.02, 0.25) ** 0.8;
  };
  const plain = (x, z) => groundAt(olympus, CAMP[0] + x, CAMP[1] + z), base = plain(0, 0);
  const summit = await sheet(everest, FOOT, (h, x, z) => T.MathUtils.lerp(base + h, plain(x, z) + 0.0006, spread(x, z)), ground(SNOW, { map: { value: close } }), breathe);
  const { uv } = summit.geometry.attributes;
  summit.geometry.setAttribute('foot', new T.BufferAttribute(Float32Array.from({ length: uv.count }, (_, i) => spread((uv.getX(i) - 0.5) * FOOT, (0.5 - uv.getY(i)) * FOOT)), 1));
  Object.assign(summit.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  summit.position.copy(onMars(...CAMP, 0));
  summit.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), summit.position.clone().setY(summit.position.y + MARS).normalize());
  shield.renderOrder = -1;
  const labels = PEAKS.map(([text, east, south, top], i) => {
    const high = i ? top : base + top;
    const mark = caption(text), foot = onMars(east, south, 0), up = onMars(east, south, 1).sub(foot);
    mark.center.set(0.5, 0);
    mark.renderOrder = 6;
    const stem = new T.Line(new T.BufferGeometry().setFromPoints([foot, foot]), new T.LineBasicMaterial({ color: 0xe3efff, transparent: true, opacity: 0.8 }));
    stem.frustumCulled = false;
    group.add(mark, stem);
    return { mark, stem, foot, up, high };
  });
  const [ball, air] = planet(wide);
  group.add(ball, air, shield, summit);

  // Camera: beside Everest, then high over the volcano, then low from the side.
  const stops = [
    { at: 0, look: [CAMP[0], CAMP[1], 0.045], far: 0.5, up: 0.13, turn: -0.62 },
    { at: 0.14, look: [CAMP[0], CAMP[1], 0.045], far: 0.56, up: 0.12, turn: -0.56 },
    { at: 0.52, look: [-0.1, 0.2, 0], far: 8.4, up: 0.62, turn: -0.4 },
    { at: 0.62, look: [0, 0.2, 0], far: 8.3, up: 0.6, turn: -0.3 },
    { at: 0.95, look: [-0.2, 0.1, 0.12], far: 6.6, up: 0.075, turn: 0.05 },
    { at: 1.01, look: [-0.2, 0.1, 0.12], far: 6.5, up: 0.075, turn: 0.08 },
  ];
  return {
    group,
    update(camera, q, state, raise, words) {
      const i = Math.max(0, stops.findIndex((s) => s.at > q) - 1), a = stops[i], b = stops[i + 1],
        go = smooth(q, a.at, b.at), mix = (x, y) => T.MathUtils.lerp(x, y, go);
      const far = (a.far * (b.far / a.far) ** go) / Math.min(1, T.MathUtils.lerp(camera.aspect * 0.8, 1, a.far < 1 && go === 0 ? 0.4 : 0)),
        up = clamp(mix(a.up, b.up) + state.pitch, 0.03, 1.4),
        turn = mix(a.turn, b.turn) - state.yaw;
      const shift = a.far === b.far ? go : (a.far * (b.far / a.far) ** go - a.far) / (b.far - a.far); // keeps Everest in view
      const near = smooth(far, 6, 1); // how much the look follows the raised ground
      const look = onMars(...[0, 1].map((k) => a.look[k] + (b.look[k] - a.look[k]) * shift), mix(a.look[2], b.look[2]) * (near + (1 - near) * raise));
      camera.position.set(Math.sin(turn) * Math.cos(up) * far, Math.sin(up) * far, Math.cos(turn) * Math.cos(up) * far).add(look);
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      ball.scale.setScalar(1 - (0.045 * (raise - 1)) / MARS); // stays below the lowest ground
      shield.material.uniforms.raise.value = summit.material.uniforms.raise.value = raise;
      labels.forEach(({ mark, stem, foot, up: rise, high }) => {
        const gap = camera.position.distanceTo(foot) * 0.03, tip = foot.clone().addScaledVector(rise, high * raise),
          end = tip.clone().addScaledVector(rise, gap);
        stem.geometry.setFromPoints([tip, end]);
        mark.position.copy(end);
        mark.scale.set(0.3 * words, 0.0375 * words, 1);
      });
    },
  };
}

export function build({ state, info, scene, camera, canvas, light, tool, seek, signal, renderer }) {
  const backdrop = stars(),
    sun = new T.Vector3(-0.55, 0.36, 0.8).normalize();
  light.position.copy(sun).multiplyScalar(100);
  scene.add(backdrop);
  const glows = [];
  const parade = new T.Group();
  const items = line.map(([id, label, km]) => {
    let body, corona;
    if (id === 'hole') body = blackHole();
    else if (['sun', 'rigel', 'betelgeuse'].includes(id)) {
      const star = createSun();
      star.tint.set(...{ sun: [1, 0.74, 0.4], rigel: [0.62, 0.76, 1], betelgeuse: [1, 0.44, 0.2] }[id]);
      glows.push(star.time);
      corona = star.power;
      body = star.group;
    } else body = world(id, sun).group;
    if (id === 'moon') body.rotation.y = -Math.PI / 2;
    const mark = caption(label);
    mark.renderOrder = 5; // clear of the coronas
    parade.add(body, mark);
    return { body, mark, km, corona };
  });
  scene.add(parade);
  // Each neighbour stands just clear of the last.
  let edge = 0;
  for (const item of items) {
    edge += item.km / 2;
    item.x = edge;
    edge += item.km / 2 + item.km * 0.12;
  }

  // Orbits laid over the last star, in the same scale.
  const paths = [['지구 궤도', 299.2e6], ['화성 궤도', 455.9e6], ['목성 궤도', 1556.6e6]].map(([label, km]) => {
    const ring = new T.Mesh(
        new T.TorusGeometry(1, 0.0045 * (456e6 / km) ** 0.6, 6, 220),
        new T.MeshBasicMaterial({ color: 0xdcefff, transparent: true, opacity: 0, depthWrite: false, depthTest: km > line[last][2] }),
      ),
      mark = caption(label);
    ring.rotation.x = -1.2;
    ring.renderOrder = mark.renderOrder = 4;
    parade.add(ring, mark);
    return { ring, mark, km };
  });

  const mountains = new T.Group();
  scene.add(mountains);
  let peaks = null, failed = false, raise = 1, steep = false;
  const mars = new T.Mesh(new T.SphereGeometry(1, 128, 96), new T.MeshStandardMaterial()),
    korea = outline();
  scene.add(mars, korea.group);
  const warm = warmUp({ renderer, scene, camera });
  function showOnly(chapter) {
    parade.visible = chapter === 0;
    mountains.visible = chapter === 1;
    mars.visible = korea.group.visible = chapter === 2;
  }
  function fail(error) {
    if (signal.aborted) return;
    failed = true;
    console.error(error);
  }
  const viking = picture('viking', signal);
  viking.then((map) => {
    if (signal.aborted) return;
    mars.material.map = map;
    mars.material.needsUpdate = true;
    warm.add(mars);
    warm.add(korea.group);
  }).catch(fail);
  loadPeaks(signal, viking, () => (mountains.visible ? 40 : 5)).then((found) => {
    if (signal.aborted) return;
    peaks = found;
    mountains.add(found.group);
    warm.add(mountains);
  }).catch(fail);
  const veil = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: { alpha: { value: 0 } },
      vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: 'uniform float alpha; void main(){ gl_FragColor=vec4(0.,0.,0.,alpha); }',
    }),
  );
  veil.frustumCulled = false;
  veil.renderOrder = 20;
  scene.add(veil);
  function visit(p, play) {
    state.yaw = state.pitch = 0;
    seek(p);
    state.playing = play;
  }
  tool('크기 비교', () => visit(0, true));
  tool('산 높이', () => visit(CHAPTERS[0], true));
  tool('화성 위 한국', () => visit(calm ? 1 : CHAPTERS[1], !calm));
  const stretch = tool('높이 5배로', (button) => {
    steep = !steep;
    button.setAttribute('aria-pressed', steep);
  });
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let clock = 0,
    gap = 0.24, // from the eye to the ground of Mars, in its radii
    shown = -1,
    dark = 0;
  return {
    duration: DURATION,
    get tilt() {
      return state.p < CHAPTERS[1] ? [-0.17, 1] : [-0.9, 0.9];
    },
    // Close above Mars the ground stays under the finger.
    get grip() {
      return state.p < CHAPTERS[1] ? 1 : clamp(gap * 0.2, 0.03, 1);
    },
    // The view backs away until it hangs high over the volcano, then comes down.
    get outward() {
      return state.p < T.MathUtils.lerp(...CHAPTERS, 0.55);
    },
    animating: true,
    update(p, time, dt) {
      clock += dt;
      glows.forEach((g) => (g.value = clock));
      const fit = Math.min(1, camera.aspect),
        chapter = p < CHAPTERS[0] ? 0 : p < CHAPTERS[1] ? 1 : 2;
      // Chapters change behind a short blink; a drag does not carry over.
      if (chapter !== shown) {
        if (shown >= 0) {
          state.yaw = state.pitch = 0;
          dark = 1;
        }
        shown = chapter;
      }
      dark = Math.max(0, dark - dt * 1.6);
      const left = chapter < 2 ? (CHAPTERS[chapter] - p) * DURATION : 9;
      veil.material.uniforms.alpha.value = Math.max(smooth(dark, 0, 1), state.playing ? 1 - smooth(left, 0, 0.6) : 0);
      veil.visible = veil.material.uniforms.alpha.value > 0;
      stretch.hidden = chapter !== 1;
      warm.next();
      showOnly(chapter);
      backdrop.rotation.y = state.yaw * 0.3;
      // A long lens keeps neighbouring globes comparable at a glance.
      const lens = chapter === 0 ? 20 : 52;
      if (camera.fov !== lens) {
        camera.fov = lens;
        camera.updateProjectionMatrix();
      }
      camera.position.set(0, 0, chapter === 0 ? 2.44 / Math.tan((10 * Math.PI) / 180) : 5);
      camera.rotation.set(0, 0, 0);
      // Names are drawn in proportion to the height of the view; a low one would
      // make them too small to read.
      const { clientWidth: w, clientHeight: h } = canvas, words = Math.max(1, READABLE / h);
      // There the text also reaches the middle, so Korea stands to its right.
      if (chapter === 2 && h < LOW && w > h) camera.setViewOffset(w, h, -0.12 * w, 0, w, h);
      else if (camera.view?.enabled) camera.clearViewOffset();
      if (chapter === 1) {
        const q = (p - CHAPTERS[0]) / (CHAPTERS[1] - CHAPTERS[0]);
        raise += ((steep ? 5 : 1) - raise) * (1 - Math.exp(-4 * dt));
        peaks?.update(camera, q, state, raise, words);
        const early = q < 0.3;
        info(
          'NASA 고도 자료 · ' + (raise > 1.05 ? '높이만 5배로 과장' : '높이와 폭은 같은 축척 · 에베레스트 산자락은 연출'),
          early ? '화성에 옮겨 놓은 에베레스트' : '올림푸스산',
          failed
            ? '지형 자료를 받지 못했습니다. 연결을 확인하고 다시 열어 주세요.'
            : early
              ? '해발 8.85 km. 뒤로 보이는 절벽은 올림푸스산의 가장자리일 뿐입니다.'
              : q < 0.78
                ? '주변 평원에서 약 21.9 km 솟아 에베레스트의 약 2.5배입니다. 폭 약 600 km는 서울에서 부산까지의 두 배에 가깝습니다.'
                : '워낙 넓어서 옆에서 보면 방패를 엎어 놓은 듯 완만합니다. 이런 화산을 순상화산이라고 합니다.',
          early ? '8.85 km' : '21.9 km',
        );
        return;
      }
      if (chapter === 2) {
        // From the whole globe down to the outline, which then hangs over the
        // canyon as the ground slides slowly by.
        const q = (p - CHAPTERS[1]) / (1 - CHAPTERS[1]);
        gap = (1.5 * (0.24 / 1.5) ** smooth(q, 0.04, 0.72)) / fit;
        const radius = 5 / (1 + gap);
        mars.scale.setScalar(radius);
        mars.rotation.set(-0.15 + state.pitch, -0.34 - (calm ? 0 : 0.14 * Math.sin(clock * 0.07)) + state.yaw, 0);
        korea.fit(radius, smooth(q, 0.45, 0.72), words);
        info(
          '대한민국 본토 · 근사 윤곽',
          '화성 위의 한국',
          q < 0.5 ? '같은 축척으로 화성에 올려놓았습니다.' : '뒤로 보이는 협곡은 길이가 4,000 km를 넘는 매리너스 계곡입니다. 서울에서 부산까지는 약 325 km입니다. 드래그해 다른 곳과 비교해 보세요.',
          camera.aspect < 1 ? '반지름 3,390 km' : '화성 반지름 3,390 km',
        );
        return;
      }
      // Dwell on each body, then pull back to the next by a constant factor.
      const x = clamp(p / ARRIVE) * last,
        k = Math.min(last - 1, Math.floor(x)),
        go = smooth(x - k, 0.3, 1),
        mix = (a, b) => a * (b / a) ** go;
      const tall = mix(frame(k), frame(k + 1)) / Math.min(1, camera.aspect * 0.95),
        unit = 4.88 / tall, // the view is 4.88 units high at this distance
        // Keep the right-hand limb steady while the scale changes.
        rim = mix(items[k].x + items[k].km / 2, items[k + 1].x + items[k + 1].km / 2),
        focus = rim - mix(items[k].km / 2, items[k + 1].km / 2);
      const now = go > 0.5 ? k + 1 : k;
      items.forEach((item, i) => {
        const size = (item.km / 2) * unit;
        const at = (item.x - focus) * unit;
        item.body.visible = size > 0.0012 && Math.abs(at) - size * 1.6 < 7 && size < 12;
        item.body.position.set(at, 0, line[i][0] === 'hole' ? size * 0.05 : 0);
        if (item.corona) item.corona.value = 1 - smooth(size, 1.6, 3);
        item.body.scale.setScalar(size);
        if (!['hole', 'moon'].includes(line[i][0])) item.body.rotation.y = state.yaw + clock * 0.05;
        // Labels sit under each body and step aside once it is only a speck.
        item.mark.visible = item.body.visible && size > 0.02 && size < 2.6;
        item.mark.position.set(at, -size - 0.03, 0);
        item.mark.center.set(0.5, 1.1);
        item.mark.scale.set(0.3 * 0.3615 * words, 0.0375 * 0.3615 * words, 1); // the same size through the longer lens
        // The smaller of two names that would touch gives way.
        const next = items[i + 1],
          room = next && next.km * unit > 0.04 ? (next.x - item.x) * unit : 1;
        item.mark.material.opacity = smooth(size, 0.02, 0.07) * (1 - smooth(size, 1.7, 2.5)) * smooth(room, 0.2, 0.34);
      });
      const still = smooth(p, ARRIVE - 0.012, ARRIVE + 0.02);
      paths.forEach(({ ring, mark, km }, i) => {
        const size = (km / 2) * unit, at = (items[last].x - focus) * unit;
        ring.visible = mark.visible = still > 0;
        ring.position.set(at, 0, 0);
        ring.scale.setScalar(size);
        ring.material.opacity = still * (i === 2 ? 0.5 : 0.95);
        const side = i ? -1 : 1; // the inner two names would touch on one side
        mark.position.set(at, side * (size * Math.cos(1.2) + 0.02), -side * size * Math.sin(1.2));
        mark.center.set(0.5, i ? 1 : 0);
        mark.scale.set(0.3 * 0.3615 * words, 0.0375 * 0.3615 * words, 1);
        mark.material.opacity = still;
      });
      const [, label, km, note] = line[now];
      const ratio = km / 12742;
      info(
        '지름 비교 · 모두 같은 축척',
        label,
        note,
        now === 1 ? '지름 12,742 km' : '지구의 ' + (ratio < 1 ? ratio.toFixed(2) : ratio < 100 ? ratio.toFixed(1).replace(/\.0$/, '') : Math.round(ratio).toLocaleString('ko-KR')) + '배',
      );
    },
  };
}
