// The things a visitor works on: landing pads, loose stones and the photographs.
import * as T from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash } from './ground-shape.js';
import { NOISE_GLSL } from './shaders.js';

const AMBER = 0xffc56a;

export function halo(n = 64) {
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const r = Math.min(1, Math.hypot((i % n) - n / 2 + 0.5, Math.floor(i / n) - n / 2 + 0.5) / (n / 2));
    data.set([255, 255, 255, 255 * (1 - r) ** 2.2], i * 4);
  }
  const map = new T.DataTexture(data, n, n);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Rings that lie on the ground, however uneven it is. */
function pad(shape, { x, z }, material) {
  const at = [], index = [];
  const band = (r0, r1, from = 0, to = Math.PI * 2, parts = 96) => {
    for (let i = 0; i <= parts; i++) {
      const a = from + ((to - from) * i) / parts;
      for (const r of [r0, r1]) {
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        at.push(px, Math.max(shape.bare(px, pz), shape.base(px, pz)) + 0.07, pz);
      }
      const k = at.length / 3 - 4;
      if (i) index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  };
  band(0.35, 0.6, 0, Math.PI * 2, 24);
  band(4.9, 5.08);
  band(11.9, 12.02);
  for (let k = 0; k < 4; k++) for (let j = 0; j < 8; j++) {
    const a = (k * Math.PI) / 2, r = 5.6 + j * 0.7, w = 0.06 / r;
    band(r, r + 0.7, a - w, a + w, 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  geo.setIndex(index);
  const mesh = new T.Mesh(geo, material);
  mesh.renderOrder = 2;
  return mesh;
}

/** A hand-sized broken stone: flat faces and worn edges. */
function chip(seed) {
  const ball = new T.IcosahedronGeometry(1, 20);
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  const geo = mergeVertices(ball, 1e-4), at = geo.attributes.position, v = new T.Vector3();
  const cuts = Array.from({ length: 15 }, (_, i) => {
    const y = hash(seed, i, 1) * 2 - 1, a = hash(seed, i, 2) * 6.283, s = Math.sqrt(1 - y * y);
    return [new T.Vector3(Math.cos(a) * s, y, Math.sin(a) * s), 0.56 + 0.34 * hash(seed, i, 3)];
  });
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i).normalize();
    let r = 1;
    for (const [n, d] of cuts) {
      const c = v.dot(n);
      if (c > 0.05) r = Math.min(r, d / c);
    }
    r *= 1 + 0.02 * Math.sin(v.x * 11 + v.y * 7 + seed) * Math.sin(v.z * 9 + seed);
    at.setXYZ(i, v.x * r * 1.2, v.y * r * 0.82, v.z * r);
  }
  geo.computeVertexNormals();
  return geo;
}

// Colour and relief of each kind, seen from a hand's length away. `h` is depth.
const GRAIN = {
  basalt: `float pit=smoothstep(.66,.78,vnoise(p*13.)); col=vec3(.105,.1,.096)*(.7+.6*fbm(p*6.)); col*=1.-.65*pit; col+=vec3(.2)*smoothstep(.9,.95,vnoise(p*46.)); h=-pit*.9+.35*vnoise(p*24.);`,
  breccia: `vec4 a=shard(p*3.1), b=shard(p*8.3+4.); float in1=step(.52,a.y), in2=step(.5,b.y);
    col=vec3(.2,.195,.185)*(.75+.5*fbm(p*9.)); col=mix(col,vec3(.12+.5*b.z*b.z)*(.85+.3*vnoise(p*30.)),in2*smoothstep(.02,.07,b.x)); col=mix(col,vec3(.14+.5*a.z*a.z)*(.8+.4*vnoise(p*22.)),in1*smoothstep(.02,.06,a.x));
    h=.5*in1*smoothstep(0.,.1,a.x)+.25*in2*smoothstep(0.,.1,b.x)+.3*vnoise(p*26.);`,
  pale: `vec4 a=shard(p*7.); col=vec3(.56,.545,.51)*(.72+.2*a.z+.3*fbm(p*5.)); col*=1.-.35*smoothstep(.62,.8,vnoise(p*7.+2.)); h=.3*a.z+.25*smoothstep(0.,.12,a.x)+.2*vnoise(p*24.);`,
  olive: `vec4 a=shard(p*17.); float g=step(.62,a.y)*smoothstep(.04,.2,a.x); col=vec3(.15,.138,.12)*(.7+.6*fbm(p*8.)); col=mix(col,vec3(.24,.25,.13)*(.7+.8*a.z),g*.8); h=.3*g+.35*vnoise(p*24.);`,
};
function stoneSkin(look) {
  const mat = new T.MeshStandardMaterial({ roughness: 0.9 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock=position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRock; ${NOISE_GLSL}
        vec3 scramble(vec3 p){ return fract(sin(vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))))*43758.5453); }
        // Broken pieces: distance to the edge, then two numbers for the piece.
        vec4 shard(vec3 p){ vec3 i=floor(p), f=fract(p), id=vec3(0.); float a=9., b=9.;
          for(int x=-1;x<2;x++) for(int y=-1;y<2;y++) for(int z=-1;z<2;z++){ vec3 g=vec3(x,y,z), o=scramble(i+g); float d=length(g+o-f); if(d<a){ b=a; a=d; id=scramble(i+g+9.); } else b=min(b,d); }
          return vec4(b-a,id); }
        float grain(vec3 p, out vec3 col){ float h; ${GRAIN[look]} return h; }`)
      .replace('#include <map_fragment>', 'vec3 rockTone; float rockHigh=grain(vRock,rockTone); diffuseColor.rgb=rockTone;')
      .replace('#include <normal_fragment_maps>', `
        // The slope of the grain across the screen bends the light. From afar it would only flicker.
        vec3 ex=dFdx(-vViewPosition), ey=dFdy(-vViewPosition), r1=cross(ey,normal), r2=cross(normal,ex); float area=dot(ex,r1);
        vec3 lean=sign(area)*(dFdx(rockHigh)*r1+dFdy(rockHigh)*r2);
        normal=normalize(abs(area)*normal-lean*.0007*(1.-smoothstep(1.,4.,length(vViewPosition))));`);
    // Held up in shadow it would be a black shape; the suit throws a little light back.
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=rockTone*.22*(1.-smoothstep(.7,1.5,length(vViewPosition)));');
  };
  mat.customProgramCacheKey = () => 'stone' + look;
  return mat;
}

/** Everything placed in the scene for the errands of one site. */
export function createErrandView(scene, shape, stops, extras, kinds) {
  const map = halo(), paint = new T.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0.7, depthWrite: false, side: T.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const pads = stops.map((g) => pad(shape, g.pad, paint));
  // What stands in the scene needs no rings: it is easy to see, and it may move.
  const frames = stops.map((g) => (g.shot && !g.shot.unit ? pad(shape, g.shot, paint) : null)), pale = paint.clone();
  pale.opacity = 0.24;
  const guides = new T.Group();
  guides.add(...pads, ...frames.filter(Boolean));
  scene.add(guides);
  const glow = new T.SpriteMaterial({ map, color: AMBER, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  const shapes = (kinds || []).map((k, i) => chip(i + 4)), skins = (kinds || []).map((k) => stoneSkin(k.look));
  const stones = !kinds ? [] : [...stops.map((g) => g.stone), ...extras].map((at, i) => {
    const kind = i % kinds.length, mesh = new T.Mesh(shapes[kind], skins[kind]);
    const size = i < stops.length ? 0.17 : 0.12, light = new T.Sprite(glow);
    mesh.scale.setScalar(size);
    mesh.rotation.y = i * 1.7;
    mesh.position.set(at.x, shape.height(at.x, at.z) + size * 0.55, at.z);
    mesh.castShadow = mesh.receiveShadow = true;
    light.position.copy(mesh.position).y += 0.12;
    guides.add(light);
    scene.add(mesh);
    return { index: i, extra: i - stops.length, kind: kinds[kind], mesh, light, x: at.x, z: at.z, home: mesh.position.clone(), taken: false };
  });
  const side = new T.Vector3(), hand = new T.Vector3();
  let held = null, age = 0;
  const drop = () => {
    if (held) held.mesh.visible = false;
    held = null;
  };
  return {
    guides,
    /** Shows only what the craft in use can work on. What is done stays, faintly: it can be done better. */
    show(tour, on, time, x, z) {
      for (const [unit, rings] of [['lander', pads], ['heli', frames]])
        rings.forEach((mesh, i) => {
          if (!mesh) return;
          mesh.visible = on && tour.unit === unit;
          mesh.material = tour.done[i] === null ? paint : pale;
        });
      glow.opacity = 0.54 + 0.19 * Math.sin(time * 3.2);
      for (const s of stones) {
        s.light.visible = on && tour.unit === 'walk' && !s.taken;
        // Further away the light spreads, so that it can still be found.
        s.light.scale.setScalar((s.extra < 0 ? 0.9 : 0.65) * Math.min(3.4, Math.max(1, Math.hypot(s.x - x, s.z - z) / 9)));
      }
    },
    nearest(x, z, reach) {
      let best = null;
      for (const s of stones) {
        const d = Math.hypot(s.x - x, s.z - z);
        if (!s.taken && d < reach && (!best || d < best.d)) best = { s, d };
      }
      return best?.s ?? null;
    },
    /** Lifts a stone up to the visor for a look before it goes into the bag. */
    take(stone) {
      drop();
      held = stone;
      age = 0;
      stone.taken = true;
      stone.mesh.castShadow = stone.mesh.receiveShadow = false;
    },
    drop,
    carry(camera, dt) {
      if (!held) return;
      age += dt;
      const { mesh, home } = held, up = Math.min(1, age / 0.55), away = Math.max(0, (age - 2.6) / 0.4), ease = up * up * (3 - 2 * up);
      camera.getWorldDirection(hand);
      side.set(0, 1, 0).applyQuaternion(camera.quaternion);
      hand.multiplyScalar(0.62).add(camera.position).addScaledVector(side, (camera.aspect < 0.8 ? 0.02 : -0.13) - away * 0.5);
      mesh.position.lerpVectors(home, hand, ease);
      mesh.rotation.y += dt * 1.1;
      mesh.rotation.x += dt * 0.35;
      mesh.scale.setScalar((held.extra < 0 ? 0.17 : 0.12) * (1 - ease) + 0.072 * ease);
      if (away >= 1) drop();
    },
    reset() {
      drop();
      for (const s of stones) {
        s.taken = false;
        s.mesh.visible = s.mesh.castShadow = s.mesh.receiveShadow = true;
        s.mesh.position.copy(s.home);
        s.mesh.scale.setScalar(s.extra < 0 ? 0.17 : 0.12);
        s.mesh.rotation.set(0, s.index * 1.7, 0);
      }
    },
    dispose: () => [map, glow, paint, pale, ...shapes, ...skins].forEach((o) => o.dispose()),
  };
}

const below = new T.PerspectiveCamera(50, 1, 0.05, 14000), FIELD = Math.tan((25 * Math.PI) / 180);
/** Stretches the brightness of part of a picture, as survey photographs usually are. */
function stretch(ctx, x, y, w, h) {
  const image = ctx.getImageData(x, y, w, h), px = image.data, count = new Uint32Array(256);
  const tone = (i) => Math.round(px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11);
  for (let i = 0; i < px.length; i += 4) count[tone(i)]++;
  const at = (part) => {
    let sum = 0, v = 0;
    while (v < 255 && (sum += count[v]) < part * w * h) v++;
    return v;
  };
  const low = at(0.01), high = Math.max(low + 24, at(0.99));
  for (let i = 0; i < px.length; i += 4) {
    const t = tone(i), k = Math.min(1.1, Math.max(0, (t - low) / (high - low))) * 205 + 20;
    for (let c = 0; c < 3; c++) px[i + c] = (px[i + c] / Math.max(1, t)) * k;
  }
  ctx.putImageData(image, x, y);
}
/** Puts the view from orbit beside a photograph of the same place, turned the same way. */
export function besideOrbit(canvas, photo, width, { x, z, across }, yaw) {
  const ctx = canvas.getContext('2d'), { width: w, height: h } = canvas, half = w / 2, k = h / across, unit = photo.naturalWidth / width;
  const [s, c] = [Math.sin(yaw) * k, Math.cos(yaw) * k];
  ctx.drawImage(canvas, half / 2, 0, half, h, 0, 0, half, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(half, 0, half, h);
  ctx.clip();
  ctx.setTransform(-c, -s, s, -c, half * 1.5, h / 2);
  const r = across, from = (n) => (n + width / 2 - r) * unit;
  ctx.drawImage(photo, from(x), from(z), 2 * r * unit, 2 * r * unit, -r, -r, 2 * r, 2 * r);
  ctx.restore();
  stretch(ctx, 0, 0, half, h);
  stretch(ctx, half, 0, half, h);
  ctx.fillStyle = '#070c16';
  ctx.fillRect(half - 1, 0, 3, h);
}

/** A small map for places without a photograph from orbit. */
export function reliefMap(land) {
  const n = 128, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), image = new ImageData(n, n);
  canvas.width = canvas.height = n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const at = (a, b) => land.shape.base(((a + 0.5) / n - 0.5) * land.width, ((b + 0.5) / n - 0.5) * land.width);
      const tone = 115 + 60 * Math.tanh((at(i, j) - at(i - 1, j - 1)) / 9);
      image.data.set([tone, tone, tone, 255], (j * n + i) * 4);
    }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

/** Photographs the ground straight below into a small canvas. */
export function photograph(renderer, scene, hidden, at, yaw, canvas) {
  const from = renderer.domElement, ratio = canvas.width / canvas.height;
  const w = Math.min(from.width, from.height * ratio), h = w / ratio;
  below.aspect = from.width / from.height;
  below.fov = (2 * Math.atan((FIELD * from.height) / h) * 180) / Math.PI;
  below.position.set(at[0], at[1] - 0.36, at[2]);
  below.up.set(Math.sin(yaw), 0, Math.cos(yaw));
  below.lookAt(at[0], at[1] - 10, at[2]);
  below.updateProjectionMatrix();
  hidden.visible = false;
  renderer.render(scene, below);
  hidden.visible = true;
  canvas.getContext('2d').drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
}
