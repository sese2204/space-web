// Scenery beyond the planets for the zoom journey: galaxies, the Local Group,
// Laniakea and the cosmic web. Every builder returns { group, fade, tick? };
// `fade` sets the strength because additive light cannot use opacity alone.
import * as T from 'three';
import { random, smooth } from './voyage.js';
import { caption } from './lightride.js';
import { NOISE_GLSL } from './shaders.js';
import { dwarfs, majors } from './data/local-group.js';

const TAU = Math.PI * 2;
const additive = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };

/** Soft points sized in screen pixels: [position, colour, width]. */
export function dots(list, { near = 1 } = {}) {
  const position = [], color = [], width = [];
  for (const [at, tint, size] of list) {
    position.push(at.x, at.y, at.z);
    color.push(tint.r, tint.g, tint.b);
    width.push(size);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geo.setAttribute('width', new T.Float32BufferAttribute(width, 1));
  const uniforms = { power: { value: 1 }, unit: { value: 1 }, near: { value: near } };
  const mesh = new T.Points(
    geo,
    new T.ShaderMaterial({
      ...additive,
      uniforms,
      vertexShader: `attribute vec3 color; attribute float width; uniform float unit, near; varying vec3 tint;
        void main(){ vec4 q=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*q;
          float grow=mix(1.,clamp(5./max(.01,-q.z),.6,2.4),near);
          gl_PointSize=max(1.5,width*unit*grow); tint=color*min(1.,width*unit*grow/1.5)*smoothstep(.02,.5,-q.z); }`,
      fragmentShader: `uniform float power; varying vec3 tint; void main(){ float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(tint*power*exp(-r*r*4.)*smoothstep(1.,.7,r),1.); }`,
    }),
  );
  mesh.frustumCulled = false;
  let size = 1;
  mesh.onBeforeRender = (renderer) => (uniforms.unit.value = (size * renderer.domElement.height) / 900);
  return { mesh, fade: (v) => (uniforms.power.value = v), swell: (v) => (size = v) };
}

const forms = {
  // arms, winding, bar, how patchy, colour of the disc
  milkyway: { arms: 2, wind: 4.1, bar: 0.24, patch: 0.75, tint: [0.5, 0.66, 1], seed: 3 },
  andromeda: { arms: 2, wind: 7.5, bar: 0, patch: 0.5, tint: [0.66, 0.74, 1], seed: 11 },
  triangulum: { arms: 3, wind: 3, bar: 0, patch: 1, tint: [0.45, 0.7, 1], seed: 23 },
};

/** A spiral galaxy of radius 1 lying in its own XZ plane. */
export function galaxy(kind, count) {
  const form = forms[kind], { arms, wind, bar } = form;
  const group = new T.Group(),
    power = { value: 1 }, close = { value: 0 };
  const disc = new T.Mesh(
    new T.PlaneGeometry(2.6, 2.6),
    new T.ShaderMaterial({
      ...additive,
      side: T.DoubleSide,
      uniforms: { power, close, tint: { value: new T.Vector3(...form.tint) } },
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; uniform float power, close; uniform vec3 tint; ${NOISE_GLSL}
        void main(){ float r=length(p); if(r>1.3) discard;
          float seed=${form.seed.toFixed(1)};
          float broad=fbm(vec3(p*3.2,seed)), cloud=fbm(vec3(p*8.+broad*1.4,seed+4.)), fine=fbm(vec3(p*27.,seed+8.));
          float a=atan(p.y,p.x)-${wind.toFixed(2)}*log(r+.05)+(broad-.47)*1.5;
          float arm=pow(.5+.5*cos(a*${arms}.),1.7), minor=pow(.5+.5*cos(a*${arms * 2}.+1.1),2.)*.5;
          float lane=pow(.5+.5*cos(a*${arms}.-.95),3.)*smoothstep(.36,.62,fbm(vec3(p*12.,seed+2.)));
          float disk=exp(-r*2.7)*smoothstep(1.25,.5,r);
          float knots=mix(1.,smoothstep(.3,.68,cloud)*1.9,${form.patch.toFixed(2)});
          float light=disk*(.2+2.1*max(arm,minor*smoothstep(.25,.6,r))*knots*(.45+1.2*fine));
          light*=1.-.72*lane*smoothstep(.06,.2,r)*smoothstep(1.,.5,r);
          vec2 q=p; ${bar ? `float t=.45; q=mat2(cos(t),-sin(t),sin(t),cos(t))*p; q.y*=2.3; light+=.75*exp(-pow(length(q)/${bar.toFixed(2)},2.4)*1.5);` : ''}
          float core=${kind === 'triangulum' ? '.35' : '1.'}*(exp(-length(q)*17.)*1.5+exp(-r*8.5)*.6);
          float warm=clamp(exp(-r*4.6)*1.5,0.,1.);
          vec3 col=mix(tint,vec3(1.,.8,.55),warm)*light*1.15+vec3(1.,.83,.6)*core;
          col+=vec3(1.,.28,.42)*smoothstep(.66,.8,fbm(vec3(p*24.,seed+15.)))*arm*disk*1.6*smoothstep(.12,.3,r);
          gl_FragColor=vec4((1.-exp(-col*1.25))*power*(1.-close),1.); }`,
    }),
  );
  disc.rotation.x = -Math.PI / 2;
  // Stars give the sheet its thickness and its grain.
  const rng = random(form.seed * 97 + 5), list = [];
  for (let i = 0; i < count; i++) {
    const r = 0.03 + rng() ** 1.25, inArm = rng() < 0.68;
    // atan(p.y,p.x) on the turned plane runs against +Z.
    const a = inArm ? (Math.floor(rng() * arms) * TAU) / arms + wind * Math.log(r + 0.05) + (rng() + rng() - 1) * 0.75 : rng() * TAU;
    const y = (rng() + rng() - 1) * (0.018 + 0.11 * Math.exp(-r * 9)), old = rng() < 0.25 + 0.7 * Math.exp(-r * 5);
    const glow = (0.25 + rng() ** 3) * Math.min(1, 1.5 - r);
    list.push([new T.Vector3(Math.cos(a) * r, y, -Math.sin(a) * r), new T.Color(old ? 0xffd2a0 : 0xa9c6ff).multiplyScalar(glow), 1 + rng() ** 4 * 1.6]);
  }
  const grain = dots(list);
  group.add(disc, grain.mesh);
  return {
    group,
    fade(v, near = 0) {
      power.value = v;
      close.value = near;
      grain.fade(v);
    },
  };
}

/**
 * A round shell of ice around the sun. Each ray adds up the haze between two
 * spheres, so the cloud brightens towards its rim as a hollow ball does.
 */
export function iceShell(radius) {
  const power = { value: 1 };
  const haze = new T.Mesh(
    new T.SphereGeometry(radius * 1.02, 64, 48),
    new T.ShaderMaterial({
      ...additive,
      side: T.BackSide,
      uniforms: { power },
      vertexShader: `varying vec3 at, eye; void main(){ at=position;
        eye=(inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 at, eye; uniform float power; ${NOISE_GLSL}
        const float R=${radius.toFixed(3)};
        void main(){ vec3 d=normalize(at-eye), c=eye-d*dot(eye,d);
          float b=dot(c,c)/(R*R); if(b>=1.) discard;
          float outer=sqrt(1.-b), inner=(sqrt(max(0.,.78-b))+sqrt(max(0.,.64-b))+sqrt(max(0.,.48-b)))/3., mid=.5*(outer+inner)*R;
          vec3 front=(c-d*mid)/R, back=(c+d*mid)/R;
          float lumps=.5*(fbm(front*4.6)+fbm(back*4.6+7.)), grain=.5*(fbm(front*13.)+fbm(back*13.+3.));
          float thick=(outer-inner)*smoothstep(1.,.86,b);
          float light=thick*(.12+1.5*smoothstep(.3,.72,lumps))*(.55+.95*grain);
          gl_FragColor=vec4(mix(vec3(.2,.4,.82),vec3(.68,.88,1.),smoothstep(.1,.7,light))*light*.62*power,1.); }`,
    }),
  );
  const rng = random(2203), ice = new T.Color(0xb4d4ff);
  const grains = dots(
    Array.from({ length: 21000 }, (_, i) => {
      // A flat inner crowd; the rest drifts inside the shell.
      const near = i % 4 === 0, a = rng() * TAU, y = (rng() * 2 - 1) * (near ? 0.2 : 1), s = Math.sqrt(1 - y * y),
        d = radius * (near ? 0.14 + rng() ** 1.5 * 0.42 : 1 - 0.2 * rng() ** 1.3);
      return [new T.Vector3(d * Math.sin(a) * s, d * y, d * Math.cos(a) * s), ice.clone().multiplyScalar(0.5 + rng() ** 3 * 1.2), 1.5 + rng() ** 6 * 2.4];
    }),
  );
  return {
    parts: [haze, grains.mesh],
    fade(v) {
      power.value = v;
      grains.fade(v);
    },
  };
}

/** Galactic longitude and latitude to a direction; +Y is galactic north. */
export function galactic([l, b, d]) {
  const a = T.MathUtils.degToRad(l), t = T.MathUtils.degToRad(b);
  return new T.Vector3(Math.cos(t) * Math.sin(a), Math.sin(t), Math.cos(t) * Math.cos(a)).multiplyScalar(d);
}

const KPC = 1 / 205; // scene units
const ENLARGED = 4; // the galaxies themselves, against the space between them

/** Tilts a disc so that it is seen from the Milky Way at this inclination. */
function seen(object, from, inclination, roll) {
  const sight = from.clone().normalize(),
    side = new T.Vector3().crossVectors(sight, new T.Vector3(0, 1, 0)).normalize().applyAxisAngle(sight, roll);
  const normal = sight.multiplyScalar(Math.cos(inclination)).addScaledVector(side, Math.sin(inclination));
  object.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), normal);
}

export function localGroup() {
  const group = new T.Group(), fades = [], marks = [];
  const name = (text, at, reach) => {
    const mark = caption(text);
    mark.position.copy(at);
    mark.userData.reach = reach; // how far the name must stand clear; negative goes above
    group.add(mark);
    marks.push(mark);
  };
  // [form, place, radius in kpc, inclination, roll, stars, name, side of the name]
  for (const [kind, place, size, tilt, roll, count, text, side] of [
    ['milkyway', [0, 0, 0], 15.5, 0, 0, 2600, '우리은하', 1],
    ['andromeda', majors.andromeda, 23, 1.34, 0.9, 3200, '안드로메다은하', -1],
    ['triangulum', majors.triangulum, 9, 0.94, 0.4, 900, '삼각형자리은하', 1],
  ]) {
    const { group: disc, fade } = galaxy(kind, count), at = galactic(place).multiplyScalar(KPC);
    disc.scale.setScalar(size * KPC * ENLARGED);
    disc.position.copy(at);
    if (tilt) seen(disc, at, tilt, roll);
    group.add(disc);
    fades.push(fade);
    name(text, at, side * size * KPC * ENLARGED);
  }
  const smudges = dots(
    dwarfs.map(([, l, b, d, size, young]) => [
      galactic([l, b, d]).multiplyScalar(KPC),
      new T.Color(young ? 0x9dbcff : 0xffdcb4).multiplyScalar(size > 8 ? 0.95 : 0.75),
      size * 1.7,
    ]),
  );
  // Far smaller galaxies beyond the group keep the space from looking empty.
  const rng = random(311), far = [];
  for (let i = 0; i < 900; i++) {
    const at = new T.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize().multiplyScalar(9 + rng() * 14);
    far.push([at, new T.Color(rng() < 0.4 ? 0xffd9b0 : 0x9fb6e8).multiplyScalar(0.12 + rng() ** 4 * 0.4), 1.3 + rng() ** 5 * 3]);
  }
  const beyond = dots(far, { near: 0 });
  group.add(smudges.mesh, beyond.mesh);
  return {
    group,
    marks,
    centre: galactic(majors.andromeda).add(galactic(majors.triangulum)).multiplyScalar(KPC * 0.28),
    fade(v) {
      fades.forEach((fade) => fade(v));
      smudges.fade(v);
      beyond.fade(v * 2.4);
      marks.forEach((mark) => (mark.material.opacity = smooth(v, 0.55, 0.95)));
    },
  };
}

/** Streams of galaxies that join like tributaries and end at one place. */
export function laniakea() {
  const rng = random(5077), group = new T.Group(), sink = new T.Vector3(0.45, 0.12, 0);
  const shell = () => {
    const a = rng() * TAU, y = rng() * 2 - 1, s = Math.sqrt(1 - y * y), r = 0.72 + rng() * 0.28;
    return new T.Vector3(Math.cos(a) * s * 2.35 * r, y * 1.35 * r, Math.sin(a) * s * 1.5 * r);
  };
  const jitter = (v, n) => v.add(new T.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(n));
  const home = new T.Vector3(-1.62, -0.42, 0.35);
  const curve = (from, bend) => {
    const middle = (k) => jitter(from.clone().lerp(sink, k), bend * (1 - k));
    return new T.CatmullRomCurve3([from, middle(0.25), middle(0.5), middle(0.76), sink]);
  };
  const trunks = [curve(home, 0.7), ...Array.from({ length: 12 }, () => curve(shell(), 1.1))];
  const position = [], along = [], phase = [], galaxies = [];
  const blue = new T.Color(0x6f94ff), gold = new T.Color(0xffc889), at = new T.Vector3(), v = new T.Vector3();
  const steps = 46, start = new T.Vector3();
  for (let i = 0; i < 620; i++) {
    const trunk = trunks[i % trunks.length], join = 0.1 + rng() * 0.55, enter = trunk.getPoint(join);
    const seed = i < trunks.length ? trunk.getPoint(0) : jitter(trunk.getPoint(Math.max(0, join - 0.25 - rng() * 0.3)), 1.15);
    const swing = jitter(new T.Vector3(), 0.5), beside = jitter(new T.Vector3(), 0.16), offset = rng();
    // Slide from the seed onto the trunk, then along it, drawing closer.
    const place = (s, out) => {
      const k = smooth(s, 0, 0.62), t = Math.min(1, join + (1 - join) * Math.max(0, (s - 0.12) / 0.88));
      trunk.getPoint(t, out);
      v.copy(seed).lerp(enter, s * 0.6).addScaledVector(swing, Math.sin(s * 3.1) * 0.5);
      return out.multiplyScalar(k).addScaledVector(v, 1 - k).addScaledVector(beside, k * (1 - t));
    };
    const first = place(0, start.clone()).distanceTo(sink) / 2.6;
    place(0, start);
    for (let n = 1; n <= steps; n++) {
      place(n / steps, at);
      position.push(...start.toArray(), ...at.toArray());
      along.push(1 - start.distanceTo(sink) / 2.6, 1 - at.distanceTo(sink) / 2.6);
      phase.push(offset, offset);
      start.copy(at);
    }
    for (let n = 0; n < 26; n++) {
      place(rng() ** 0.8, at);
      const near = 1 - at.distanceTo(sink) / 2.6;
      jitter(at, 0.05 + 0.05 * first);
      galaxies.push([at.clone(), blue.clone().lerp(gold, smooth(near, 0.45, 0.95)).multiplyScalar((0.5 + rng() ** 2) * (1 - 0.5 * smooth(near, 0.7, 1))), 1.6 + rng() ** 5 * 3]);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geo.setAttribute('along', new T.Float32BufferAttribute(along, 1));
  geo.setAttribute('phase', new T.Float32BufferAttribute(phase, 1));
  const power = { value: 1 }, time = { value: 0 };
  const streams = new T.LineSegments(
    geo,
    new T.ShaderMaterial({
      ...additive,
      uniforms: { power, time },
      vertexShader: `attribute float along, phase; varying float s, f;
        void main(){ s=along; f=phase; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying float s, f; uniform float power, time;
        void main(){ float beat=fract(s*1.3-time*.11+f), pulse=exp(-(1.-beat)*9.);
          vec3 col=mix(vec3(.16,.27,.8),vec3(1.,.66,.34),smoothstep(.4,.97,s));
          gl_FragColor=vec4(col*(.19+.6*pulse)*(1.-.62*smoothstep(.72,1.,s))*power,1.); }`,
    }),
  );
  const field = dots(galaxies);
  const marks = [['우리은하', home], ['거대 인력체', sink]].map(([text, place]) => {
    const mark = caption(text);
    mark.position.copy(place);
    mark.renderOrder = 4;
    if (place === sink) mark.center.y = 4.4; // below the brightest knot
    group.add(mark);
    return mark;
  });
  const here = dots([[home, new T.Color(0xbfeaff), 9]]);
  group.add(streams, field.mesh, here.mesh, ...marks);
  return {
    group,
    home,
    marks,
    fade(v) {
      power.value = v;
      field.fade(v * 1.5);
      here.fade(v);
      marks.forEach((mark) => (mark.material.opacity = smooth(v, 0.55, 0.95)));
    },
    tick: (t) => (time.value = t),
  };
}

/** Galaxies strung along bent threads between crowded knots. */
export function webPoints(count = 46000, size = 1) {
  const rng = random(763), list = [];
  // A ball rather than a cube, so that no corner shows once it is seen whole.
  const nodes = Array.from({ length: 330 }, () => new T.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize().multiplyScalar(3.3 * Math.cbrt(rng())));
  const links = nodes.map((a) =>
    nodes
      .filter((b) => b !== a)
      .sort((b, c) => a.distanceToSquared(b) - a.distanceToSquared(c))
      .slice(0, 4)
      .map((b) => {
        const bend = new T.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(a.distanceTo(b) * 0.75);
        return [b, bend, 0.3 + rng() * 0.7];
      }),
  );
  const cool = new T.Color(0x7d8fe0), warm = new T.Color(0xffc48b);
  while (list.length < count) {
    const k = Math.floor(rng() * nodes.length), [end, bend, rich] = links[k][Math.floor(rng() * 4)];
    if (rng() > rich) continue;
    const t = rng() ** 2, spread = 0.03 + rng() ** 5 * 0.26;
    const at = nodes[k].clone().lerp(end, t).addScaledVector(bend, 4 * t * (1 - t) * 0.5);
    at.x += (rng() - 0.5) * spread;
    at.y += (rng() - 0.5) * spread;
    at.z += (rng() - 0.5) * spread;
    const knot = Math.exp(-t * 14);
    list.push([at.multiplyScalar(size), cool.clone().lerp(warm, Math.min(1, knot * 0.8 + (rng() < 0.07))).multiplyScalar(0.75 + 0.8 * knot + rng() ** 3 * 0.5), 1.5 + rng() ** 6 * 2.2]);
  }
  return list;
}
