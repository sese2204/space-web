import * as T from 'three';
import { stars, globe, smooth, clamp, random } from './voyage.js';
import { mainland } from './data/korea.js';
import { caption, createSun, world } from './lightride.js';

function outline() {
  const pts = mainland.map(([lon, lat]) => {
    const x = ((lon - 127.8) * 89) / 3389.5,
      y = ((lat - 36.3) * 111) / 3389.5;
    return new T.Vector3(x, y, Math.sqrt(1 - x * x - y * y) + 0.0015);
  });
  return new T.LineLoop(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0x91edff }));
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
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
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

// Everything stands in one line at one scale; only the camera moves away.
const line = [
  ['moon', '달', 3474, '지구에서 가장 먼저 만나는 천체입니다. 서울에서 부산까지의 약 열 배입니다.'],
  ['earth', '지구', 12742, '우리가 아는 모든 사람이 여기에 삽니다.'],
  ['neptune', '해왕성', 49244, '지구 네 개를 나란히 놓은 것과 비슷합니다.'],
  ['jupiter', '목성', 139820, '지구 열한 개를 나란히 놓은 너비입니다.'],
  ['sun', '태양', 1392700, '이제 지구는 점 하나입니다. 지름은 지구의 109배입니다.'],
  ['hole', '궁수자리 A*', 25400000, '우리은하 중심의 블랙홀입니다. 비회전 모형의 지평선이며 테두리의 빛은 연출입니다.'],
  ['rigel', '리겔', 110000000, '오리온자리의 푸른 초거성입니다. 지름은 추정치입니다.'],
  ['betelgeuse', '베텔게우스', 1064000000, '태양 자리에 놓으면 화성 궤도를 넘어섭니다. 지름은 추정치입니다.'],
];
const last = line.length - 1;
/** Kilometres the view should span vertically while item i is the subject. */
const frame = (i) => line[i][2] * 1.75;

// Two relief models with one height scale. Widths are narrowed for display.
function relief(kind) {
  const n = 220,
    geo = new T.PlaneGeometry(2, 2, n, n),
    rng = random(kind === 'olympus' ? 71 : 23),
    grid = Float32Array.from({ length: 65 * 65 }, rng);
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, w = y - j;
    const at = (a, b) => grid[(((b % 64) + 64) % 64) * 65 + (((a % 64) + 64) % 64)];
    const s = u * u * (3 - 2 * u), t = w * w * (3 - 2 * w);
    return T.MathUtils.lerp(T.MathUtils.lerp(at(i, j), at(i + 1, j), s), T.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), s), t);
  };
  const ridged = (x, y) => {
    let sum = 0, a = 0.5;
    for (let o = 0; o < 6; o++, x = x * 2.03 + 7, y = y * 2.03 + 3, a *= 0.5) sum += a * (1 - Math.abs(noise(x, y) * 2 - 1)) ** 2;
    return sum;
  };
  const pos = geo.attributes.position,
    tint = [],
    color = new T.Color(),
    heights = [];
  for (let i = 0; i < pos.count; i++) {
    // Fold the square sheet's corners onto a round foot.
    const wide = Math.max(1, Math.hypot(pos.getX(i), pos.getY(i)) / 0.95);
    pos.setXY(i, pos.getX(i) / wide, pos.getY(i) / wide);
    const x = pos.getX(i), y = pos.getY(i), r = Math.hypot(x, y), a = Math.atan2(y, x);
    const rough = ridged(x * 3.1 + 9, y * 3.1 + 5);
    let h;
    if (kind === 'olympus') {
      // A shield volcano: gentle flanks, a cliff at the foot, nested craters on top.
      const edge = 0.86 + 0.05 * noise(a * 2 + 9, 3);
      h = 0.97 * (1 - (r / 1.02) ** 0.98) + 0.03 * rough;
      h *= 1 - smooth(r, edge - 0.03, edge + 0.03);
      const pit = (cx, cy, size, deep) => { h -= deep * (1 - smooth(Math.hypot(x - cx, y - cy), size * 0.8, size)); };
      h = Math.min(h, 0.82 + 0.015 * rough);
      pit(0, 0, 0.14, 0.07);
      pit(0.06, 0.04, 0.06, 0.05);
      pit(-0.05, -0.05, 0.05, 0.035);
      h += 0.012 * noise(a * 34, r * 5) * smooth(r, 0.2, 0.5);
      color.setRGB(0.55 + 0.16 * rough, 0.27 + 0.11 * rough, 0.15 + 0.07 * rough).multiplyScalar(0.75 + 0.5 * noise(x * 14, y * 14));
    } else {
      // Three ridges and three faces meeting at one summit.
      const face = Math.abs(Math.cos(1.5 * a + 0.5)) ** 1.6;
      h = Math.max(0, 1 - r * (1.12 + 0.75 * (1 - face))) ** 1.12;
      h += (rough - 0.42) * 0.42 * smooth(r, 0, 0.35) * (1 - smooth(r, 0.72, 1));
      h = Math.max(0, h) * (1 - smooth(r, 0.86, 1));
      const snow = smooth(h + (rough - 0.4) * 0.5, 0.2, 0.42);
      color.setRGB(0.17, 0.17, 0.2).lerp(new T.Color(0.93, 0.96, 1), snow);
    }
    heights.push(h);
    tint.push(...color.toArray());
  }
  const top = Math.max(...heights);
  heights.forEach((h, i) => pos.setXYZ(i, pos.getX(i), Math.max(0, h) / top, -pos.getY(i)));
  geo.setAttribute('color', new T.Float32BufferAttribute(tint, 3));
  geo.computeVertexNormals();
  return new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: T.DoubleSide }));
}

export function build({ state, info, scene, camera, light, tool, seek }) {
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

  const mountains = new T.Group(),
    olympus = relief('olympus'),
    everest = relief('everest'),
    names = [caption('에베레스트 8.85 km'), caption('올림푸스산 21.9 km')];
  olympus.scale.set(2.35, 2.19, 2.35);
  everest.scale.set(0.8, 0.885, 0.8);
  olympus.position.set(1, 0, -0.7);
  everest.position.set(-1.75, 0, 0.75);
  names[0].position.set(-1.75, 0.98, 0.75);
  names[1].position.set(1, 2.28, -0.7);
  names.forEach((n) => n.center.set(0.5, 0));
  const ground = new T.Mesh(
    new T.CircleGeometry(7, 64),
    new T.ShaderMaterial({
      transparent: true,
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; void main(){ float r=length(p); vec2 g=abs(fract(p*2.)-.5); float l=smoothstep(.485,.5,max(g.x,g.y));
        gl_FragColor=vec4(mix(vec3(.05,.065,.1),vec3(.24,.36,.55),l*.55),1.-smoothstep(1.5,6.,r)); }`,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  mountains.add(olympus, everest, ground, ...names);
  const mars = globe(1, 'mars'),
    korea = outline();
  scene.add(mountains, mars, korea);
  tool('크기 비교', () => {
    seek(0);
    state.playing = true;
  });
  tool('산 높이', () => seek(0.82));
  tool('화성 위 한국', () => seek(1));
  let clock = 0;
  return {
    duration: 56,
    animating: true,
    update(p, time, dt) {
      clock += dt;
      glows.forEach((g) => (g.value = clock));
      const fit = Math.min(1, camera.aspect),
        chapter = p < 0.76 ? 0 : p < 0.91 ? 1 : 2;
      parade.visible = chapter === 0;
      mountains.visible = chapter === 1;
      mars.visible = korea.visible = chapter === 2;
      backdrop.rotation.y = state.yaw * 0.3;
      // A long lens keeps neighbouring globes comparable at a glance.
      const lens = chapter === 0 ? 20 : 52;
      if (camera.fov !== lens) {
        camera.fov = lens;
        camera.updateProjectionMatrix();
      }
      camera.position.set(0, 0, chapter === 0 ? 2.44 / Math.tan((10 * Math.PI) / 180) : 5);
      camera.rotation.set(0, 0, 0);
      if (chapter === 1) {
        const turn = state.yaw + (p - 0.82) * 5,
          up = clamp(0.2 + state.pitch, 0.03, 1.2),
          far = 6.1 / Math.min(1, camera.aspect * 0.86);
        camera.position.set(Math.sin(-turn) * Math.cos(up) * far, 0.75 + Math.sin(up) * far, Math.cos(turn) * Math.cos(up) * far);
        camera.lookAt(0, 0.8, 0);
        info(
          '높이만 같은 축척 · 폭과 지형은 연출',
          '에베레스트와 올림푸스산',
          '화성의 올림푸스산은 기준면에서 약 21.9 km입니다. 해수면에서 잰 에베레스트를 두 개 쌓고도 남습니다.',
          '약 2.5배',
        );
        return;
      }
      if (chapter === 2) {
        const radius = 5 / (1 + 0.24 / fit);
        mars.scale.setScalar(radius);
        mars.rotation.set(-0.15, -0.34 + state.yaw, 0);
        korea.scale.setScalar(radius);
        info('대한민국 본토 · 근사 윤곽', '화성 위의 한국', '드래그해 화성 지표를 움직이고 푸른 윤곽과 지형을 비교하세요.', '화성 반지름 3,390 km');
        return;
      }
      // Dwell on each body, then pull back to the next by a constant factor.
      const x = clamp(p / 0.745) * last,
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
        item.mark.scale.set(0.3 * 0.3615, 0.0375 * 0.3615, 1); // the same size through the longer lens
        item.mark.material.opacity = smooth(size, 0.02, 0.07) * (1 - smooth(size, 1.7, 2.5));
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
