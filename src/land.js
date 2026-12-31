// A landscape you can cross in any direction: far terrain, a fine patch that
// follows the visitor, boulders, sky, sun and the light they give to metal.
import * as T from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { cells, span } from './terrain.js';
import { unpackHeights } from './elevation.js';
import { BOULDER_CELL, FINE, LEAN, PERIOD, TILE, createShape, groundSteps, hash } from './ground-shape.js';
import { NOISE_GLSL } from './shaders.js';
import { globe, stars } from './voyage.js';

export const planets = {
  mars: { gravity: 3.71, drag: 0.4, sun: [-0.72, 0.5, 0.36], light: [1, 0.86, 0.7, 4.4], fill: 0.85, tint: [1.12, 0.66, 0.43], stone: [0.36, 0.21, 0.145], dust: 0xb98058, haze: [0xc99a70, 0.00125], glow: 1.0 },
  moon: { gravity: 1.62, drag: 0, sun: [-0.8, 0.36, -0.3], light: [1, 0.97, 0.92, 5.2], fill: 0.07, tint: [0.72, 0.7, 0.67], stone: [0.34, 0.33, 0.31], dust: 0x8d8a85, haze: null, glow: 1 },
  mercury: { gravity: 3.7, drag: 0, sun: [0.6, 0.33, -0.4], light: [1, 0.95, 0.86, 6.4], fill: 0.08, tint: [0.62, 0.55, 0.48], stone: [0.3, 0.26, 0.23], dust: 0x8a7c6e, haze: null, glow: 1 },
  venus: { gravity: 8.87, drag: 3, sun: [0.3, 0.9, 0.2], light: [1, 0.66, 0.32, 1.5], fill: 1.5, tint: [0.7, 0.43, 0.22], stone: [0.34, 0.215, 0.12], dust: 0xa9722f, haze: [0xb9782f, 0.0021], glow: 1.1 },
};
const PATCH = 64;
const SLICE = 10; // milliseconds of work between two frames where there is no worker
const PATIENCE = 8000; // milliseconds to wait for shaders before drawing regardless

const SKY = {
  mars: `vec3 col=mix(vec3(.72,.5,.33),vec3(.3,.2,.145),pow(clamp(d.y*1.15,0.,1.),.62));
    col*=.94+.12*fbm(vec3(d.xz/(abs(d.y)+.2)*1.3,time*.01));
    col+=vec3(.42,.55,.68)*(.55*pow(s,26.)+.8*pow(s,260.)); col+=vec3(9.)*smoothstep(.99986,.99992,s);`,
  moon: 'vec3 col=vec3(.0006,.0008,.0014)+vec3(1.,.97,.9)*(.05*pow(s,90.)+.5*pow(s,1600.)); col+=vec3(26.)*smoothstep(.99984,.99991,s);',
  mercury: 'vec3 col=vec3(.0004)+vec3(1.,.93,.8)*(.09*pow(s,60.)+.8*pow(s,700.)); col+=vec3(30.)*smoothstep(.99955,.99972,s);',
  venus: `float c=fbm(vec3(d.xz/(abs(d.y)+.3)*1.1+time*.012,time*.008)); vec3 col=mix(vec3(.72,.43,.14),vec3(.6,.32,.085),pow(clamp(d.y,0.,1.),.6));
    col*=.74+.5*c; col+=vec3(.3,.18,.05)*pow(s,5.);`,
};

function skyDome(site, sun) {
  const mesh = new T.Mesh(new T.SphereGeometry(6000, 48, 32), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: sun }, time: { value: 0 } },
    vertexShader: 'varying vec3 at; void main(){ at=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 at; uniform vec3 sun; uniform float time; ${NOISE_GLSL}
      void main(){ vec3 d=normalize(at); float s=max(0.,dot(d,sun)); ${SKY[site]} gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = -9;
  mesh.frustumCulled = false;
  return mesh;
}

const float = (data, n) => {
  const tex = new T.DataTexture(data, n, n, T.RedFormat, T.FloatType);
  tex.needsUpdate = true;
  return tex;
};

/** Bytes that repeat across the ground or cover it once, sharp at a slant. */
function bytes(data, n, wrap = T.ClampToEdgeWrapping) {
  const tex = new T.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = wrap;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function smoothNormals(samples, width) {
  const n = cells + 1, out = new Uint16Array(n * n * 4), e = width / cells, half = T.DataUtils.toHalfFloat;
  const at = (i, j) => samples[Math.min(cells, Math.max(0, j)) * n + Math.min(cells, Math.max(0, i))] / 100;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      out[(j * n + i) * 4] = half((at(i + 1, j) - at(i - 1, j)) / (2 * e));
      out[(j * n + i) * 4 + 1] = half((at(i, j + 1) - at(i, j - 1)) / (2 * e));
      out[(j * n + i) * 4 + 3] = half(1);
    }
  const tex = new T.DataTexture(out, n, n, T.RGBAFormat, T.HalfFloatType);
  tex.magFilter = tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function rockShape(seed, detail, sharp = false) {
  const ball = new T.IcosahedronGeometry(1, detail);
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  // Shared corners round the edges off, as wind and impacts do.
  const geo = mergeVertices(ball, 1e-4), at = geo.attributes.position, v = new T.Vector3();
  // Cut a ball with random planes: broken stone has flat faces and sharp edges.
  const cuts = Array.from({ length: 17 }, (_, i) => {
    const y = hash(seed, i, 1) * 2 - 1, a = hash(seed, i, 2) * 6.283, s = Math.sqrt(1 - y * y);
    return [new T.Vector3(Math.cos(a) * s, y, Math.sin(a) * s), 0.62 + 0.32 * hash(seed, i, 3)];
  });
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i).normalize();
    let r = 1;
    for (const [n, d] of cuts) {
      const c = v.dot(n);
      if (c > 0.05) r = Math.min(r, d / c);
    }
    r *= 1 + 0.03 * Math.sin(v.x * 4 + v.z * 5 + seed * 3) + 0.035 * Math.sin(v.x * 9 + seed) * Math.sin(v.y * 11 + seed * 2) + 0.02 * Math.sin(v.z * 23 + v.x * 17);
    at.setXYZ(i, v.x * r, v.y * r, v.z * r);
  }
  const stone = sharp ? geo.toNonIndexed() : geo;
  if (sharp) geo.dispose();
  stone.computeVertexNormals();
  return stone;
}

/** Lets the page draw and answer before more work. A chain of timeouts would crawl in a hidden tab. */
export async function breathe(signal) {
  const { port1, port2 } = new MessageChannel();
  await new Promise((done) => {
    port1.onmessage = done;
    port2.postMessage(0);
  });
  port1.close();
  signal.throwIfAborted();
}

/** The slow part of a site, in a worker. Where none can run, in slices between frames. */
async function workOut(job, signal) {
  let worker, stop;
  try {
    return await new Promise((resolve, reject) => {
      stop = () => reject(signal.reason);
      signal.addEventListener('abort', stop, { once: true });
      worker = new Worker(new URL('./ground-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => resolve(e.data);
      worker.onerror = worker.onmessageerror = (e) => reject(Error(e.message || 'no module worker'));
      worker.postMessage(job);
    });
  } catch (error) {
    signal.throwIfAborted();
    console.warn('[exoscape] ground worker unavailable', error);
  } finally {
    worker?.terminate();
    signal.removeEventListener('abort', stop);
  }
  const steps = groundSteps(...job);
  for (;;) {
    const until = performance.now() + SLICE;
    while (performance.now() < until) {
      const { done, value } = steps.next();
      if (done) return value;
    }
    await breathe(signal);
  }
}

/** Covers the empty scene and its idle controls until the first picture. */
function notice(canvas, text) {
  const el = document.createElement('p');
  el.className = 'exp-message land-wait';
  el.setAttribute('role', 'status');
  el.style.cssText = 'inset:0;z-index:4;margin:0;box-sizing:border-box;background:#04060c';
  el.textContent = text;
  canvas.parentNode.append(el);
  return el;
}

/** Sends textures and shaders ahead one at a time, or the first picture would stop the page. */
async function warm(renderer, scene, textures, signal, parts = [...scene.children]) {
  for (const tex of textures) {
    renderer.initTexture(tex);
    await breathe(signal);
  }
  const until = performance.now() + PATIENCE, camera = new T.Camera();
  for (const part of parts) {
    renderer.compile(part, camera, scene);
    await breathe(signal);
  }
  // Nothing is drawn yet, so the commands would sit in their queue.
  renderer.getContext().flush();
  // three's own compileAsync would trip over a scene that is closed meanwhile.
  for (const program of [...renderer.info.programs]) {
    while (performance.now() < until && !program.isReady()) {
      await new Promise(requestAnimationFrame);
      signal.throwIfAborted();
    }
    program.getUniforms(); // also reads the compiler's log, which is slow
    await breathe(signal);
  }
}

async function elevations(site, signal) {
  const r = await fetch('./media/maps/' + site + '.dem', { signal });
  if (!r.ok) throw Error(r.statusText);
  return unpackHeights(await r.arrayBuffer(), cells + 1);
}
/** Decoded away from the page; an <img> would be decoded while it is sent to the GPU. */
async function orthophoto(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw Error(r.statusText);
  const tex = new T.Texture(await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  tex.colorSpace = T.SRGBColorSpace;
  tex.flipY = false; // has no effect on a bitmap; the shader reads it from the top
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export async function createLand(site, renderer, signal) {
  const planet = planets[site], measured = site in span, width = span[site] || 1800, picture = './media/maps/' + site + '.webp';
  const sun = new T.Vector3(...planet.sun).normalize();
  const wait = notice(renderer.domElement, measured ? '지형을 불러오고 있습니다…' : '지형을 만들고 있습니다…');
  const [made, surveyed, photo] = await Promise.all([
    workOut(measured ? [site] : [site, width, site === 'mercury' && sun.toArray()], signal),
    measured && elevations(site, signal),
    measured ? orthophoto(picture, signal) : null,
  ]);
  signal.throwIfAborted();
  const samples = surveyed || made.samples;
  if (samples.length !== (cells + 1) ** 2) throw Error('Invalid elevation grid');
  const shape = createShape(site, samples, width, made.mid, made.tile);
  const scene = new T.Scene();
  const look = bytes(made.look, TILE, T.RepeatWrapping);
  const shared = {
    baseMap: { value: float(Float32Array.from(samples, (v) => v / 100), cells + 1) },
    ...(measured ? { slopeMap: { value: smoothNormals(samples, width) }, photo: { value: photo } } : { survey: { value: bytes(made.survey, cells * FINE + 1) }, midMap: { value: float(made.mid, cells * FINE + 1) } }),
    tileMap: { value: float(shape.tile, TILE) },
    look: { value: look },
    middle: { value: new T.Vector2() },
    shade: { value: new T.Vector4(0, 0, 1, 0) }, // x, z, radius and depth of the shadow right below a craft
    tint: { value: new T.Vector3(...planet.tint) },
    stone: { value: new T.Vector3(...planet.stone) },
  };
  await breathe(signal);
  const across = cells * FINE, surveyAt = `texture2D(survey,((vAt.xz/WIDE+.5)*${across}.+.5)/${across + 1}.)`;
  const constants = `const float WIDE=${width.toFixed(4)}, CELLS=${cells}.;`;
  function soil(patch) {
    const mat = new T.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          varying vec3 vAt; uniform sampler2D baseMap, tileMap; uniform vec2 middle; ${constants}
          float baseAt(vec2 p){ vec2 q=clamp((p/WIDE+.5)*CELLS,0.,CELLS-.001); ivec2 i=ivec2(q); vec2 f=q-vec2(i);
            float nw=texelFetch(baseMap,i,0).r, ne=texelFetch(baseMap,i+ivec2(1,0),0).r, sw=texelFetch(baseMap,i+ivec2(0,1),0).r, se=texelFetch(baseMap,i+1,0).r;
            return f.x+f.y<=1. ? nw*(1.-f.x-f.y)+ne*f.x+sw*f.y : se*(f.x+f.y-1.)+ne*(1.-f.y)+sw*(1.-f.x); }
          ${measured ? '' : `uniform sampler2D midMap;
          float midAt(vec2 p){ vec2 q=clamp((p/WIDE+.5)*${across}.,0.,${across}.-.001); ivec2 i=ivec2(q); vec2 f=q-vec2(i);
            return mix(mix(texelFetch(midMap,i,0).r,texelFetch(midMap,i+ivec2(1,0),0).r,f.x),mix(texelFetch(midMap,i+ivec2(0,1),0).r,texelFetch(midMap,i+1,0).r,f.x),f.y); }`}
          float fineAt(vec2 p){ vec2 q=fract(p/${PERIOD}.)*${TILE}.; ivec2 i=ivec2(q); vec2 f=q-vec2(i); int w=${TILE - 1};
            return mix(mix(texelFetch(tileMap,i&w,0).r,texelFetch(tileMap,(i+ivec2(1,0))&w,0).r,f.x),mix(texelFetch(tileMap,(i+ivec2(0,1))&w,0).r,texelFetch(tileMap,(i+1)&w,0).r,f.x),f.y); }`)
        .replace('#include <begin_vertex>', `vec3 transformed=position;
          ${patch ? `transformed.xz+=middle; vec2 far=abs(position.xz); transformed.y=baseAt(transformed.xz)+(fineAt(transformed.xz)${measured ? '' : '+midAt(transformed.xz)'})*(1.-smoothstep(${PATCH / 2 - 7}.,${PATCH / 2 - 0.6},max(far.x,far.y)));` : ''}
          vAt=transformed;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vAt; uniform sampler2D look, ${measured ? 'slopeMap, photo' : 'survey'}; uniform vec2 middle; uniform vec3 tint; uniform vec4 shade; ${constants}`)
        .replace('#include <map_fragment>', `
          ${patch ? '' : `vec2 off=abs(vAt.xz-middle); if(max(off.x,off.y)<${PATCH / 2 - 0.45}) discard;`}
          float away=length(vViewPosition);
          vec4 near1=texture2D(look,vAt.xz/${PERIOD}.);
          vec4 near2=texture2D(look,mat2(.8,.6,-.6,.8)*vAt.xz/6.1);
          vec4 near3=texture2D(look,mat2(.6,-.8,.8,.6)*vAt.xz/173.);
          ${measured ? `vec3 ortho=texture2D(photo,vAt.xz/WIDE+.5).rgb;
          float grey=dot(ortho,vec3(.3,.5,.2));` : `vec4 known=${surveyAt}; float grey=known.b;`}
          float close=1.-smoothstep(20.,150.,away);
          // Contrast in the orbital photograph fades close by, where it is only blur.
          // Seen along the ground its bright spots would smear into streaks, so it fades there too.
          float low=1.-smoothstep(.03,.2,abs(normalize(cameraPosition-vAt).y));
          float tone=mix(grey,${measured ? '.3' : '.2'}+.35*grey,max(close*.6,low*${measured ? '.75' : '.3'}));
          tone*=1.+(near1.b-.5)*1.5*close+(near2.b-.5)*.55*close;
          tone*=.86+.28*mix(.5,near2.a,close)+.3*(near3.b-.5);
          tone*=1.+(near1.a-.5)*.42*(1.-smoothstep(2.,16.,away));
          diffuseColor.rgb=tint*tone*mix(vec3(1.),vec3(1.05,.98,.92),near3.a);
          diffuseColor.rgb*=1.-shade.w*exp(-pow(length(vAt.xz-shade.xy)/shade.z,2.)*1.6);`)
        .replace('#include <normal_fragment_maps>', `
          vec2 lean=${measured ? 'texture2D(slopeMap,((vAt.xz/WIDE+.5)*CELLS+.5)/(CELLS+1.)).xy' : `(known.xy-.502)*${LEAN}`};
          // From above, the repeating relief thins out in broad patches, or its pattern shows.
          float fine=(1.-smoothstep(60.,420.,away))*mix(1.,smoothstep(.3,.75,near3.a*.4+near3.b*.6),smoothstep(14.,70.,away)*.75);
          lean+=(near1.xy-.502)*2.4*fine;
          vec2 grit=(near2.xy-.502)*2.4; lean+=(mat2(.8,-.6,.6,.8)*grit)*.62*(1.-smoothstep(8.,70.,away));
          normal=normalize((viewMatrix*vec4(normalize(vec3(-lean.x,1.,-lean.y)),0.)).xyz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          ${measured ? '' : 'reflectedLight.directDiffuse*=known.a; reflectedLight.directSpecular*=known.a;'}`);
    };
    mat.customProgramCacheKey = () => site + patch;
    return mat;
  }
  const wide = new T.PlaneGeometry(width, width, cells, cells).rotateX(-Math.PI / 2);
  for (let k = 0; k < samples.length; k++) wide.attributes.position.setY(k, samples[k] / 100);
  wide.computeBoundingSphere();
  const far = new T.Mesh(wide, soil(false)),
    patch = new T.Mesh(new T.PlaneGeometry(PATCH, PATCH, 320, 320).rotateX(-Math.PI / 2), soil(true));
  patch.frustumCulled = false;
  far.receiveShadow = patch.receiveShadow = true;
  scene.add(far, patch);
  await breathe(signal);

  const stone = new T.MeshStandardMaterial({ roughness: 0.96 });
  stone.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt, vFace;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt=(instanceMatrix*vec4(position,1.)).xyz; vFace=normalize(mat3(instanceMatrix)*normal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt, vFace; uniform sampler2D look${measured ? '' : ', survey'}; uniform vec3 stone, tint; ${constants}`)
      .replace('#include <map_fragment>', `
        vec3 blend=pow(abs(vFace),vec3(4.)); blend/=blend.x+blend.y+blend.z;
        vec4 a1=texture2D(look,vAt.zy/9.), b1=texture2D(look,vAt.xz/9.), c1=texture2D(look,vAt.xy/9.);
        vec4 grain=a1*blend.x+b1*blend.y+c1*blend.z;
        vec4 grain2=texture2D(look,vAt.zy/2.1)*blend.x+texture2D(look,vAt.xz/2.1)*blend.y+texture2D(look,vAt.xy/2.1)*blend.z;
        diffuseColor.rgb*=stone*(.72+.5*grain2.a)*(1.+(grain.b-.5)*1.7);
        // Dust settles on the faces that look up.
        diffuseColor.rgb=mix(diffuseColor.rgb,tint*.42*(.8+.4*grain2.a),smoothstep(.62,.96,vFace.y+(grain.b-.5)*.8)*.75);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 bend=vec3(0.,(a1.y-.502),(a1.x-.502))*blend.x+vec3((b1.x-.502),0.,(b1.y-.502))*blend.y+vec3((c1.x-.502),(c1.y-.502),0.)*blend.z;
        normal=normalize((viewMatrix*vec4(normalize(vFace-bend*1.5),0.)).xyz);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        ${measured ? '' : `float open=${surveyAt}.a; reflectedLight.directDiffuse*=open; reflectedLight.directSpecular*=open;`}`);
  };
  const kinds = [];
  for (let i = 0; i < 5; i++) {
    const mesh = new T.InstancedMesh(rockShape(i + 3, 9), stone, 420);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    kinds.push(mesh);
    await breathe(signal);
  }
  const pebbles = new T.InstancedMesh(rockShape(31, 1, true), stone, 2600);
  pebbles.castShadow = pebbles.receiveShadow = true;
  pebbles.frustumCulled = false;
  scene.add(...kinds, pebbles);

  const dome = skyDome(site, sun);
  scene.add(dome);
  const light = new T.DirectionalLight(new T.Color(...planet.light.slice(0, 3)), planet.light[3]);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  Object.assign(light.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 700 });
  light.shadow.normalBias = 0.03;
  light.shadow.bias = -0.0004;
  scene.add(light, light.target);
  if (planet.haze) scene.fog = new T.FogExp2(...planet.haze);
  // Stones without a colour yet would get another shader than the one they are drawn with.
  for (const mesh of [...kinds, pebbles]) mesh.setColorAt(0, new T.Color());
  let faint, home;
  if (!planet.haze) {
    faint = stars();
    faint.material.fog = false;
    faint.material.opacity = 0.9;
    faint.scale.setScalar(20);
    faint.material.size *= 20;
    scene.add(faint);
  }
  if (site === 'moon') {
    // Seen from Tranquility Base, Earth hangs high in the west.
    home = globe(1, 'earth');
    home.material.fog = false;
    home.scale.setScalar(88);
    home.rotation.set(0.3, 2.2, 0.2);
    scene.add(home);
  }

  // What polished metal reflects: this sky above and this ground below.
  const room = new T.Scene(), floor = new T.Mesh(new T.CircleGeometry(5000, 40), new T.MeshBasicMaterial({ color: new T.Color(...planet.tint).multiplyScalar(site === 'venus' ? 0.4 : 0.34) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -30;
  room.add(skyDome(site, sun), floor);
  const pmrem = new T.PMREMGenerator(renderer), mood = pmrem.fromScene(room, 0.01, 0.1, 9000);
  scene.environment = mood.texture;
  pmrem.dispose();
  room.children.forEach((o) => (o.geometry.dispose(), o.material.dispose()));
  // Terrain takes a softer share, or shadows would lose their depth.
  far.material.envMapIntensity = patch.material.envMapIntensity = stone.envMapIntensity = planet.fill;
  await breathe(signal);
  await warm(renderer, scene, Object.values(shared).map((u) => u.value).filter((v) => v.isTexture), signal);

  const dummy = new T.Object3D(), tone = new T.Color(), last = new T.Vector2(1e9, 0), lastSmall = new T.Vector2(1e9, 0);
  function scatter(x, z) {
    const count = kinds.map(() => 0), reach = 15, ci = Math.floor(x / BOULDER_CELL), cj = Math.floor(z / BOULDER_CELL);
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        const r = i * i + j * j > reach * reach ? null : shape.rock(ci + i, cj + j);
        if (!r || Math.abs(r.x) > width / 2 || Math.abs(r.z) > width / 2) continue;
        const k = Math.floor(r.kind * kinds.length), mesh = kinds[k];
        if (count[k] >= mesh.instanceMatrix.count) continue;
        dummy.position.set(r.x, r.y + r.r * r.flat * 0.05, r.z);
        dummy.rotation.set(0, r.turn, 0);
        dummy.scale.set(r.r * 1.08, r.r * r.flat, r.r * (0.86 + 0.2 * r.kind));
        dummy.updateMatrix();
        mesh.setMatrixAt(count[k], dummy.matrix);
        mesh.setColorAt(count[k]++, tone.setScalar(0.75 + 0.6 * ((r.kind * 7) % 1)));
      }
    kinds.forEach((mesh, k) => {
      mesh.count = count[k];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }
  function sprinkle(x, z) {
    const cell = 1.15, reach = 24, ci = Math.floor(x / cell), cj = Math.floor(z / cell);
    let n = 0;
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        const a = ci + i, b = cj + j, d = Math.hypot(i, j) / reach;
        // Stones gather in patches and leave smooth sand between them.
        if (d > 1 || n >= 2600 || hash(a, b, 51) > 0.25 + 0.75 * hash(a >> 3, b >> 3, 52)) continue;
        const px = (a + hash(a, b, 53)) * cell, pz = (b + hash(a, b, 54)) * cell, r = (0.018 + 0.085 * hash(a, b, 55) ** 3) * (1 - d ** 6);
        dummy.position.set(px, shape.bare(px, pz) + r * 0.08, pz);
        dummy.rotation.set((hash(a, b, 56) - 0.5) * 0.7, hash(a, b, 57) * 6.28, (hash(a, b, 59) - 0.5) * 0.7);
        dummy.scale.set(r * (1.05 + 0.5 * hash(a, b, 60)), r * (0.55 + 0.4 * hash(a, b, 61)), r);
        dummy.updateMatrix();
        pebbles.setMatrixAt(n, dummy.matrix);
        pebbles.setColorAt(n++, tone.setScalar(0.65 + 0.5 * hash(a, b, 58)));
      }
    pebbles.count = n;
    pebbles.instanceMatrix.needsUpdate = true;
    if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  }
  const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), sun).normalize(), over = new T.Vector3().crossVectors(sun, right), aim = new T.Vector3();
  return {
    scene, planet, shape, width, measured, sun,
    photo: photo && { image: { src: picture } },
    limit: width / 2 - 60,
    /** Readies the shaders of whatever has been added to the scene since. */
    warm: () => warm(renderer, scene, [], signal),
    /** The same for one thing that joins while the visitor is already under way. */
    welcome(part) {
      const maps = new Set();
      part.traverse((o) => o.material && Object.values(o.material).forEach((v) => v?.isTexture && maps.add(v)));
      return warm(renderer, scene, maps, signal, [part]);
    },
    /** Light that comes from the whole sky still leaves a dark patch underneath. */
    shade: (x, z, radius, depth) => shared.shade.value.set(x, z, radius, depth),
    /** Keeps the fine ground, stones and shadows around `focus`. */
    follow(focus, camera, time) {
      wait.remove();
      shared.middle.value.set(Math.round(focus.x / 0.4) * 0.4, Math.round(focus.z / 0.4) * 0.4);
      if (Math.hypot(focus.x - last.x, focus.z - last.y) > 6) scatter(...last.set(focus.x, focus.z).toArray());
      if (Math.hypot(focus.x - lastSmall.x, focus.z - lastSmall.y) > 2.5) sprinkle(...lastSmall.set(focus.x, focus.z).toArray());
      const grain = 52 / 2048, a = Math.round(focus.dot(right) / grain) * grain, b = Math.round(focus.dot(over) / grain) * grain;
      aim.copy(right).multiplyScalar(a).addScaledVector(over, b).addScaledVector(sun, focus.dot(sun));
      light.target.position.copy(aim);
      light.position.copy(aim).addScaledVector(sun, 120);
      dome.position.copy(camera.position);
      dome.material.uniforms.time.value = time;
      if (faint) faint.position.copy(camera.position);
      if (home) home.position.copy(camera.position).add(aim.set(-0.42, 0.88, 0.2).normalize().multiplyScalar(3600));
    },
    dispose() {
      for (const u of Object.values(shared)) if (u.value?.isTexture) u.value.dispose();
      photo?.image.close();
      mood.dispose();
      light.shadow.dispose();
    },
  };
}
