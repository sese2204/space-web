// Scenery for the birthday trip. The camera stays at the origin looking along
// -Z while everything else streams past, so the ride never leaves the traveller.
import * as T from 'three';
import { BODIES } from './bodies.js';
import { buildBody, buildSun } from './builders.js';
import { NOISE_GLSL } from './shaders.js';
import { random } from './voyage.js';

const TAU = Math.PI * 2;

/** Unit vector for equatorial coordinates: +Y north, right ascension to the left. */
export function direction(raHours, dec) {
  const a = (raHours / 24) * TAU,
    d = T.MathUtils.degToRad(dec);
  return new T.Vector3(Math.cos(d) * Math.cos(a), Math.sin(d), -Math.cos(d) * Math.sin(a));
}

const hues = [
  [-0.3, '#8fb4ff'], [0, '#bcd2ff'], [0.4, '#f4f3ff'], [0.65, '#ffeccb'], [1, '#ffc483'], [1.6, '#ff9450'],
].map(([at, hex]) => [at, new T.Color().setStyle(hex, T.LinearSRGBColorSpace)]);
/** Display colour for a B-V colour index. */
export function starColor(index) {
  let i = 1;
  while (i < hues.length - 1 && index > hues[i][0]) i++;
  const [a, from] = hues[i - 1],
    [b, to] = hues[i];
  return from.clone().lerp(to, T.MathUtils.clamp((index - a) / (b - a), 0, 1));
}

/** A camera-facing light whose apparent size does not depend on distance. */
export function flare(color, size) {
  const uniforms = { tint: { value: new T.Color(color) }, size: { value: size }, power: { value: 1 } };
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `uniform float size; varying vec2 p;
        void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(0.,0.,0.,1.);
          gl_Position.xy+=p*size*gl_Position.w*vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.); }`,
      fragmentShader: `uniform vec3 tint; uniform float power; varying vec2 p;
        void main(){ float r=length(p); if(r>1.) discard;
          float edge=(1.-r)*(1.-r);
          float core=exp(-r*r*1400.), halo=.018/(r+.022)*edge+.16*exp(-r*7.)*edge;
          float ray=exp(-abs(p.y)*120.)*exp(-abs(p.x)*6.)*.34*edge;
          gl_FragColor=vec4(mix(tint,vec3(1.),min(1.,core+halo*.6))*(core*1.6+halo+ray)*power,1.); }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

function points(list, size, material = {}) {
  const position = [],
    color = [],
    scale = [];
  for (const [at, tint, width] of list) {
    position.push(at.x, at.y, at.z);
    color.push(tint.r, tint.g, tint.b);
    scale.push(width);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geo.setAttribute('width', new T.Float32BufferAttribute(scale, 1));
  const mesh = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms: { unit: size, travel: { value: 0 }, power: { value: 1 } },
      vertexShader: `attribute vec3 color; attribute float width; uniform float unit, travel, power; varying vec3 tint;
        void main(){ vec3 p=position; float w=width; tint=color*power;
          ${material.flow ? 'p.z=mod(p.z+travel,520.)-505.; float d=length(p); w*=1.+60./max(d,5.); tint*=smoothstep(505.,260.,d);' : ''}
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); gl_PointSize=w*unit; }`,
      fragmentShader: `varying vec3 tint; void main(){ float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(tint*(exp(-r*r*7.)*1.25)*smoothstep(1.,.6,r),1.); }`,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

// The Milky Way is painted once into a cube map, then costs one lookup a pixel.
function paintMilkyWay(renderer) {
  const target = new T.WebGLCubeRenderTarget(1024, { type: T.HalfFloatType });
  const north = direction(192.86 / 15, 27.13),
    centre = direction(266.4 / 15, -28.94);
  const paint = new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: { north: { value: north }, centre: { value: centre } },
    vertexShader: 'varying vec3 at; void main(){ at=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'precision highp float; varying vec3 at; uniform vec3 north, centre;' + NOISE_GLSL + `
      void main(){ vec3 p=normalize(at);
        float b=dot(p,north), c=dot(p,centre);
        float bulge=smoothstep(.35,1.,c);
        vec3 q=p*3.1+fbm(p*2.3+4.)*1.5;
        float cloud=fbm(q*1.7), fine=fbm(p*13.+cloud*2.);
        float width=.021+.05*bulge*bulge;
        float band=exp(-b*b/width);
        float lane=smoothstep(.42,.66,fbm(vec3(p.x*5.,p.y*5.,p.z*5.)+vec3(b*9.)+cloud))*exp(-b*b/.007);
        float light=band*(.25+.75*bulge)*(.05+2.3*cloud*cloud*cloud+1.1*fine*fine*cloud);
        light*=1.-.86*lane;
        vec3 col=mix(vec3(.2,.3,.56),vec3(.6,.47,.38),bulge*.8+.1*cloud)*light*.72;
        float rose=smoothstep(.62,.8,fbm(p*7.+11.))*band;
        col+=vec3(.2,.035,.075)*rose*.35;
        col+=vec3(.004,.007,.016)*(.5+cloud);
        gl_FragColor=vec4(col,1.); }`,
  });
  const room = new T.Scene(),
    shell = new T.Mesh(new T.SphereGeometry(10, 48, 32), paint);
  room.add(shell);
  new T.CubeCamera(0.1, 100, target).update(renderer, room);
  shell.geometry.dispose();
  paint.dispose();
  return target;
}

export function createHeavens(renderer, catalogue, unit) {
  const group = new T.Group(),
    target = paintMilkyWay(renderer),
    rng = random(977);
  const dome = new T.Mesh(
    new T.SphereGeometry(1500, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthTest: false,
      depthWrite: false,
      uniforms: { sky: { value: target.texture } },
      vertexShader: 'varying vec3 at; void main(){ at=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 at; uniform samplerCube sky;
        void main(){ vec3 c=pow(textureCube(sky,at).rgb,vec3(.72));
          float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
          gl_FragColor=vec4(c+(n-.5)/200.,1.); }`,
    }),
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  const list = catalogue.map(([ra, dec, mag, index]) => {
    const glow = T.MathUtils.clamp((7 - mag) / 6.5, 0.12, 1.15);
    return [direction(ra, dec).multiplyScalar(1200), starColor(index).multiplyScalar(0.45 + glow * 0.9), 2.6 + 8.5 * glow * glow];
  });
  // Faint unresolved stars gather towards the galactic plane.
  const plane = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), direction(192.86 / 15, 27.13));
  for (let i = 0; i < 16000; i++) {
    const a = rng() * TAU,
      y = (rng() - 0.5) * 2 * (i % 3 ? rng() ** 1.6 * 0.5 : 1),
      r = Math.sqrt(1 - y * y);
    const at = new T.Vector3(r * Math.cos(a), y, r * Math.sin(a)).applyQuaternion(plane).multiplyScalar(1200);
    list.push([at, starColor(rng() * 1.3 - 0.2).multiplyScalar(0.2 + rng() ** 3 * 0.6), 1.9 + rng() * 1.3]);
  }
  group.add(dome, points(list, unit));
  return {
    group,
    /** Turns the sky so that this star lies straight ahead. */
    face(ahead) {
      const right = new T.Vector3().crossVectors(ahead, new T.Vector3(0, 1, 0)).normalize(),
        up = new T.Vector3().crossVectors(right, ahead);
      group.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, ahead.clone().negate())).invert();
    },
    dispose: () => target.dispose(),
  };
}

/** Anonymous stars that stream by between the named ones. */
export function createFlow(unit) {
  const rng = random(4211);
  const list = Array.from({ length: 5200 }, () => {
    const a = rng() * TAU,
      r = 6 + rng() ** 0.8 * 210;
    return [
      new T.Vector3(Math.cos(a) * r, Math.sin(a) * r, rng() * 520),
      starColor(rng() * 1.5 - 0.25).multiplyScalar(0.55 + rng() * 0.8),
      2.2 + rng() ** 3 * 3.6,
    ];
  });
  return points(list, unit, { flow: true });
}

/** A name that keeps its size on screen, however far away it is. */
export function caption(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.font = '500 32px "Space Grotesk", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#e3efff';
  ctx.fillText(text, 256, 32);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const mark = new T.Sprite(
    new T.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }),
  );
  mark.scale.set(0.3, 0.0375, 1);
  mark.center.set(0.5, 1.7);
  return mark;
}

/** A site globe scaled to radius 1, lit along the shared sun vector. */
export function world(id, sun) {
  const spec = BODIES.find((b) => b.id === id),
    loader = new T.TextureLoader();
  const sRGB = (map) => {
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    return map;
  };
  const { group, mesh, clouds } = buildBody(T, loader, sRGB, spec, sun);
  const holder = new T.Group();
  group.scale.setScalar(1 / spec.render.radius);
  holder.add(group);
  return { group: holder, body: group, mesh, clouds };
}

/** A fly-by: rush in from `far`, linger near `hold`, then sweep past the camera. */
export function flyBy(object, u, hold, exit, far = 74) {
  object.visible = u > 0 && u < 1;
  const s = u * 2 - 1,
    late = Math.max(0, s);
  object.position.set(
    hold[0] + exit[0] * late ** 2,
    hold[1] + exit[1] * late ** 2,
    s < 0 ? hold[2] + 0.9 * s - far * (-s) ** 3.2 : hold[2] + 0.9 * s + (exit[2] - hold[2]) * s ** 3,
  );
}

/** Orients a globe so a place faces `out`, with its north towards `north`. */
export function turnTo(object, lat, lon, out, north) {
  const [a, b] = [lat, lon].map(T.MathUtils.degToRad);
  const up = new T.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b));
  const frame = (axis, towards) => {
    const z = axis.clone().normalize(),
      x = new T.Vector3().crossVectors(towards, z).normalize();
    return new T.Matrix4().makeBasis(x, new T.Vector3().crossVectors(z, x), z);
  };
  const from = frame(up, new T.Vector3(0, 1, 0)).invert();
  object.quaternion.setFromRotationMatrix(frame(out, north).multiply(from));
}

/** The destination: the site's sun shader, recoloured for another star. */
export function createSun() {
  const { group, mesh, time } = buildSun(T, 1),
    tint = { value: new T.Color(1, 1, 1) },
    power = { value: 1 }; // strength of the corona
  for (const part of group.children) {
    const mat = part.material;
    mat.uniforms.tint = tint;
    mat.uniforms.power = power;
    mat.fragmentShader = mat.fragmentShader
      .replace('void main(){', 'uniform vec3 tint; uniform float power; void main(){')
      .replace(/}\s*$/, `float heat=dot(gl_FragColor.rgb,vec3(.42,.4,.18));
        gl_FragColor.rgb=mix(tint*tint*(.34+heat*.95),vec3(1.),smoothstep(.72,1.25,heat)*.62);${mat.transparent ? ' gl_FragColor.a*=power;' : ''} }`);
  }
  // `heat` is already a local in the photosphere shader.
  mesh.material.fragmentShader = mesh.material.fragmentShader.replace(/float heat=dot[\s\S]*$/, (s) => s.replaceAll('heat', 'glow'));
  return { group, time, power, tint: tint.value };
}
