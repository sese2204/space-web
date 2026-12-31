// NASA spacecraft models, rebuilt into a few movable parts at their real size.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { spacecraft } from './spacecraft.js';
import { breathe } from './land.js';
import { NOISE_GLSL } from './shaders.js';

const SLICE = 7; // milliseconds of work between two frames: some craft arrive while another is in use

/** Merges every mesh under `root` by material, in the space of `frame`. */
async function bake(signal, root, frame, pick = () => 'body') {
  const groups = new Map(), into = new T.Matrix4(), v = new T.Vector3(), turn = new T.Matrix3();
  root.updateWorldMatrix(true, true);
  const base = frame.matrixWorld.clone().invert();
  const meshes = [];
  root.traverse((o) => o.isMesh && o.material.opacity !== 0 && meshes.push(o));
  let since = performance.now();
  const rest = async () => {
    if (performance.now() - since < SLICE) return;
    await breathe(signal);
    since = performance.now();
  };
  for (const mesh of meshes) {
    await rest();
    into.multiplyMatrices(base, mesh.matrixWorld);
    turn.getNormalMatrix(into);
    const { position, normal, uv } = mesh.geometry.attributes, index = mesh.geometry.index;
    const spots = new Float32Array(position.count * 3), ups = new Float32Array(position.count * 3), uvs = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      mesh.isSkinnedMesh ? mesh.applyBoneTransform(i, v) : 0;
      v.applyMatrix4(into).toArray(spots, i * 3);
      if (normal) v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize().toArray(ups, i * 3);
      if (uv) uvs.set([uv.getX(i), uv.getY(i)], i * 2);
    }
    const parts = new Map(), count = index ? index.count : position.count, at = (i) => (index ? index.getX(i) : i);
    for (let i = 0; i < count; i += 3) {
      const tri = [at(i), at(i + 1), at(i + 2)];
      const part = pick(...[0, 1, 2].map((k) => tri.reduce((sum, n) => sum + spots[n * 3 + k], 0) / 3));
      if (!parts.has(part)) parts.set(part, []);
      parts.get(part).push(...tri);
    }
    for (const [part, list] of parts) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(spots, 3));
      geo.setAttribute('normal', new T.BufferAttribute(ups, 3));
      geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
      geo.setIndex(list);
      const key = part + '/' + mesh.material.uuid;
      if (!groups.has(key)) groups.set(key, { part, material: mesh.material, list: [] });
      groups.get(key).list.push(geo.toNonIndexed());
    }
  }
  const out = {};
  for (const { part, material, list } of groups.values()) {
    await rest();
    const mesh = new T.Mesh(mergeGeometries(list), material);
    mesh.castShadow = mesh.receiveShadow = true;
    (out[part] ??= new T.Group()).add(mesh);
  }
  return out;
}

/** Crumpled thermal foil: creases bend the reflections of the sky. */
function crumple(mat, grain, depth) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin=position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSkin; ${NOISE_GLSL}
        float fold(vec3 p){ return abs(vnoise(p)-.5)+.5*abs(vnoise(p*2.3+7.)-.5)+.25*abs(vnoise(p*5.1+3.)-.5); }`)
      .replace('#include <normal_fragment_maps>', `
        { vec3 q=vSkin*${grain.toFixed(1)}; float f=fold(q), e=.07;
          vec3 g=vec3(fold(q+vec3(e,0.,0.))-f,fold(q+vec3(0.,e,0.))-f,fold(q+vec3(0.,0.,e))-f)/e;
          normal=normalize(normal-normalMatrixInv(g)*${depth.toFixed(2)}); }`)
      .replace('void main() {', `uniform mat4 modelMatrix; vec3 normalMatrixInv(vec3 g){ return (viewMatrix*modelMatrix*vec4(g,0.)).xyz; }
        void main() {`);
  };
  mat.customProgramCacheKey = () => 'foil' + grain + depth;
}

const LIMBS = { eagle: [4, 2.35, 2.5], viking: [3, 0.8, 0.8] }; // how many legs, from which radius, below which height
/** Names the leg a triangle belongs to, so that a crash can break it off. */
const legs = (type) => (x, y, z) => {
  const [n, out, top] = LIMBS[type];
  if (y > top || Math.hypot(x, z) < out) return 'body';
  const from = type === 'viking' ? Math.PI / 2 - Math.PI / n : 0;
  return 'leg' + (Math.floor(((Math.atan2(z, x) - from + Math.PI * 4) / (Math.PI * 2)) * n) % n);
};
/** Gives each part its own middle, so it can tumble about it. */
function loosen(parts, lift) {
  return Object.keys(parts).filter((k) => k !== 'body').map((k) => {
    const part = parts[k], middle = new T.Box3().setFromObject(part).getCenter(new T.Vector3()), limb = new T.Group();
    part.position.copy(middle).negate();
    limb.name = k;
    limb.add(part);
    limb.position.copy(middle).y += lift;
    limb.home = limb.position.clone();
    return limb;
  });
}

function plume(width, length, y, colour) {
  const mesh = new T.Mesh(
    new T.CylinderGeometry(width * 0.5, width * 1.5, length, 40, 1, true).translate(0, -length / 2, 0),
    new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      uniforms: { time: { value: 0 }, power: { value: 0 }, colour: { value: new T.Color(colour) } },
      vertexShader: `varying vec3 n, v; varying float down; void main(){ n=normalize(normalMatrix*normal); vec4 at=modelViewMatrix*vec4(position,1.);
        v=normalize(-at.xyz); down=-position.y/${length.toFixed(2)}; gl_Position=projectionMatrix*at; }`,
      fragmentShader: `varying vec3 n, v; varying float down; uniform float time, power; uniform vec3 colour;
        void main(){ float thick=pow(abs(dot(normalize(n),normalize(v))),1.8), fade=pow(1.-down,2.4);
          float shock=.8+.2*sin(down*30.-time*40.);
          gl_FragColor=vec4(mix(colour,vec3(1.),fade*.6)*thick*fade*shock*power*1.3,1.); }`,
    }),
  );
  mesh.position.y = y;
  return mesh;
}

const recipes = {
  async eagle(signal, source) {
    const frame = new T.Group(), root = new T.Group();
    source.scale.setScalar(1.46);
    source.position.y = -0.15;
    frame.add(source);
    frame.updateMatrixWorld(true);
    const parts = await bake(signal, source, frame, legs('eagle')), { body } = parts;
    for (const m of new Set(Object.values(parts).flatMap((p) => p.children.map((o) => o.material)))) {
      const { r, b } = m.color;
      if (!m.map && r > 0.3 && b < r * 0.3) {
        m.color.setRGB(...(r > 0.5 ? [1, 0.62, 0.2] : [0.62, 0.3, 0.09]));
        m.metalness = 1;
        m.roughness = 0.34;
        crumple(m, 5.2, 0.32);
      } else if (!m.map && r > 0.18) {
        m.color.multiplyScalar(0.82);
        m.metalness = 0.45;
        m.roughness = 0.46;
        crumple(m, 3.4, 0.1);
      }
    }
    body.position.y = -2.5;
    const jet = plume(0.8, 7, -1.5, 0xffb27a), limbs = loosen(parts, -2.5);
    root.add(body, jet, ...limbs);
    return { root, jet, limbs };
  },
  async viking(signal, source) {
    const frame = new T.Group(), root = new T.Group();
    source.scale.setScalar(0.234);
    frame.add(source);
    frame.updateMatrixWorld(true);
    const parts = await bake(signal, source, frame, legs('viking')), { body } = parts, box = new T.Box3();
    for (const p of Object.values(parts)) box.expandByObject(p);
    for (const m of new Set(Object.values(parts).flatMap((p) => p.children.map((o) => o.material)))) {
      const { r, g, b } = m.color;
      if (r > 0.9 && b > 0.9) m.color.setRGB(0.6, 0.59, 0.55), (m.roughness = 0.55), (m.metalness = 0.25), crumple(m, 7, 0.07);
      else if (r - b > 0.12) (m.metalness = 0.9), (m.roughness = 0.36), m.color.setRGB(r * 1.5, g * 1.4, b * 1.2), crumple(m, 14, 0.25);
      else (m.metalness = 0.75), (m.roughness = 0.42);
    }
    body.position.y = -0.95 - box.min.y;
    const jets = new T.Group();
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 6 + (i * Math.PI * 2) / 3, jet = plume(0.2, 2.4, -0.3, 0x9fc4ff);
      jet.position.x = Math.cos(a) * 0.72;
      jet.position.z = Math.sin(a) * 0.72;
      jets.add(jet);
    }
    const limbs = loosen(parts, -0.95 - box.min.y);
    root.add(body, jets, ...limbs);
    return { root, jet: jets, limbs };
  },
  async rover(signal, source) {
    const frame = new T.Group(), root = new T.Group();
    // The model carries its deployment; hold the last frame.
    const mixer = new T.AnimationMixer(source);
    for (const clip of source.animations) {
      const act = mixer.clipAction(clip);
      act.play();
      act.time = clip.duration * 0.999;
      act.paused = true;
    }
    mixer.update(0);
    frame.add(source);
    frame.updateMatrixWorld(true);
    const wheels = source.getObjectByName('Wheels_objs');
    const split = await bake(signal, wheels, frame, (x, y, z) => (x < 0 ? 0 : 1) + 2 * (z > 0.5 ? 0 : z > -0.6 ? 1 : 2));
    wheels.removeFromParent();
    const { body } = await bake(signal, source, frame);
    body.position.y = -0.8;
    root.add(body);
    const rims = Array.from({ length: 6 }, (_, i) => {
      const part = split[i], centre = new T.Box3().setFromObject(part).getCenter(new T.Vector3());
      const fork = new T.Group(), axle = new T.Group();
      part.position.copy(centre).negate();
      fork.position.set(centre.x, centre.y - 0.8, centre.z);
      axle.add(part);
      fork.add(axle);
      root.add(fork);
      return { fork, axle, y: centre.y - 0.8 };
    });
    return { root, rims };
  },
  async heli(signal, source) {
    const frame = new T.Group(), root = new T.Group();
    frame.add(source);
    frame.updateMatrixWorld(true);
    const rotors = ['rotors_01', 'rotors_02'].map((name) => source.getObjectByName(name));
    const blades = [];
    for (const obj of rotors) blades.push((await bake(signal, obj, frame)).body);
    rotors.forEach((obj) => obj.removeFromParent());
    const { body } = await bake(signal, source, frame), box = new T.Box3().setFromObject(body);
    for (const part of [body, ...blades]) {
      part.position.y = -0.3 - box.min.y;
      root.add(part);
    }
    const blur = new T.Mesh(new T.RingGeometry(0.08, 0.6, 64), new T.MeshBasicMaterial({ color: 0x9a938a, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false }));
    blur.rotation.x = -Math.PI / 2;
    blur.position.y = 0.4 - 0.3 - box.min.y;
    root.add(blur);
    return { root, blades, blur };
  },
};

/** The lower half of Eagle, which stayed behind, and the flag its launch blew over. */
export async function loadRelics(signal, shared) {
  // Its own copy of the materials: this one has stood in the sun for years.
  const source = (await shared).clone(), skins = new Map(), frame = new T.Group(), root = new T.Group();
  source.traverse((o) => {
    if (!o.isMesh) return;
    if (!skins.has(o.material)) skins.set(o.material, o.material.clone());
    o.material = skins.get(o.material);
  });
  source.scale.setScalar(1.46);
  source.position.y = -0.15;
  frame.add(source);
  frame.updateMatrixWorld(true);
  const { body, rest } = await bake(signal, source, frame, (x, y) => (y < 3.05 ? 'body' : 'rest'));
  rest?.children.forEach((o) => o.geometry.dispose());
  for (const { material: m } of body.children) {
    const { r, b } = m.color;
    if (!m.map && r > 0.3 && b < r * 0.3) m.color.setRGB(0.72, 0.43, 0.15), (m.metalness = 0.9), (m.roughness = 0.45), crumple(m, 5.2, 0.36);
    else if (!m.map) (m.metalness = 0.4), (m.roughness = 0.6), crumple(m, 3.4, 0.1);
  }
  const cloth = new T.PlaneGeometry(1.52, 0.91, 24, 12).rotateX(-Math.PI / 2), at = cloth.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i);
    at.setY(i, 0.05 + 0.035 * Math.sin(x * 9 + z * 4) + 0.02 * Math.sin(z * 15));
  }
  cloth.computeVertexNormals();
  const n = 128, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  canvas.width = n * 2;
  canvas.height = n;
  for (let i = 0; i < 13; i++) (ctx.fillStyle = i % 2 ? '#e9e6e0' : '#a8464a'), ctx.fillRect(0, (i * n) / 13, n * 2, n / 13 + 1);
  ctx.fillStyle = '#454f78';
  ctx.fillRect(0, 0, n * 0.8, (n * 7) / 13);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const flag = new T.Group(), pole = new T.Mesh(new T.CylinderGeometry(0.013, 0.013, 2.3, 8).rotateZ(Math.PI / 2), new T.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 0.9, roughness: 0.4 }));
  const sheet = new T.Mesh(cloth, new T.MeshStandardMaterial({ map, side: T.DoubleSide, roughness: 0.9 }));
  pole.position.set(0.4, 0.05, 0.5);
  flag.add(sheet, pole);
  flag.children.forEach((o) => (o.castShadow = o.receiveShadow = true));
  root.add(body);
  return { root, flag };
}

/** `source`: the model as it was read, if something else needs it too. */
export async function loadCraft(name, signal, source = spacecraft(name, signal)) {
  const made = await recipes[name](signal, await source);
  let clock = 0, wrecked = false, loose = [];
  const skins = new Set();
  made.root.traverse((o) => o.isMesh && o.material.isMeshStandardMaterial && skins.add(o.material));
  for (const m of skins) m.clean = m.color.clone();
  /** Scorches the hull, or makes it new again for the next try. */
  function scorch(on) {
    wrecked = on;
    for (const m of skins) m.color.copy(m.clean).multiplyScalar(on ? 0.13 : 1);
    if (on) return;
    for (const { limb } of loose) {
      made.root.add(limb);
      limb.position.copy(limb.home);
      limb.quaternion.identity();
    }
    loose = [];
  }
  /** Legs torn off in a crash fly, bounce and come to rest. */
  function tumble(dt, { gravity }, height) {
    for (const o of loose) {
      if (o.rest) continue;
      o.v.y -= gravity * dt;
      o.limb.position.addScaledVector(o.v, dt);
      o.limb.rotation.x += o.w.x * dt;
      o.limb.rotation.z += o.w.z * dt;
      const y = height(o.limb.position.x, o.limb.position.z) + 0.16;
      if (o.limb.position.y > y) continue;
      o.limb.position.y = y;
      o.v.multiplyScalar(0.45).setY(Math.abs(o.v.y));
      o.w.multiplyScalar(0.4);
      o.rest = o.v.length() < 0.5;
    }
  }
  return {
    ...made,
    /** Breaks off the legs listed in `body.lost`. */
    wreck(body) {
      scorch(true);
      (made.limbs || []).forEach((limb, i) => {
        if (body.lost?.includes(+limb.name.slice(3)) && made.root.parent) {
          made.root.parent.attach(limb);
          const out = limb.position.clone().sub(made.root.position).setY(0).normalize();
          loose.push({ limb, v: out.multiplyScalar(2.5 + Math.random() * 3).add(new T.Vector3(body.v[0] * 0.5, 2 + Math.random() * 2.5, body.v[2] * 0.5)), w: new T.Vector3(Math.random() * 8 - 4, 0, Math.random() * 8 - 4) });
        }
      });
    },
    tumble,
    /** Shows the pose of a rigid body and the parts that move with it. */
    show(body, dt) {
      clock += dt;
      if (wrecked && !body.broken) scorch(false);
      made.root.position.set(...body.at);
      made.root.quaternion.set(...body.q);
      if (made.jet) {
        const jets = made.jet.isGroup ? made.jet.children : [made.jet];
        for (const j of jets) {
          j.visible = body.thrust > 0.02;
          j.scale.set(1, 0.45 + body.thrust * 0.8, 1);
          j.material.uniforms.time.value = clock;
          j.material.uniforms.power.value = 0.35 + body.thrust;
        }
      }
      made.rims?.forEach(({ fork, axle, y }, i) => {
        fork.position.y = y + Math.min(0.24, body.touch[i]);
        fork.rotation.y = i < 2 ? body.steer : i > 3 ? -body.steer : 0;
        axle.rotation.x = body.rolling / 0.263;
      });
      if (made.blades) {
        const power = body.landed || body.broken || body.tilt > 1 ? 0 : 1;
        body.spin = (body.spin ?? 0) + (power - (body.spin ?? 0)) * Math.min(1, dt * 1.6);
        made.blades.forEach((b, i) => (b.rotation.y += (i ? -1 : 1) * body.spin * 38 * dt));
        made.blur.material.opacity = 0.2 * body.spin;
      }
    },
  };
}
