// Mesh builders that turn a body's `render` config (see bodies.js) into Three.js
// objects. Each returns a Group so callers can position / parent it freely.
import { TEX, PTEX } from './config.js';
import { atmosphereMaterial, coronaMaterial, nightLightsPatch, proceduralMoonMaterial, sunMaterial } from './shaders.js';

const bases = { TEX, PTEX, LRO: new URL('../media/maps/', import.meta.url).href };
const url = (base, file) => bases[base] + file;

export function buildSun(THREE, radius) {
  const group = new THREE.Group();
  const time = { value: 0 };
  const core = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 96), sunMaterial(THREE, time));
  const corona = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), coronaMaterial(THREE, time, radius * 7, radius));
  corona.frustumCulled = false;
  corona.userData.decor = true; // not a click target
  group.add(core, corona);
  return { group, mesh: core, time };
}

// Flat ring with radial UVs so a strip texture maps inner->outer correctly.
function buildRing(THREE, loader, sRGB, cfg) {
  const geo = new THREE.RingGeometry(cfg.inner, cfg.outer, 200, 1);
  const p = geo.attributes.position, uv = geo.attributes.uv, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    uv.setXY(i, (v.length() - cfg.inner) / (cfg.outer - cfg.inner), 0.5);
  }
  uv.needsUpdate = true;
  const colorTex = sRGB(loader.load(url(cfg.base, cfg.color)));
  const alphaTex = loader.load(url(cfg.base, cfg.alpha));
  colorTex.wrapS = colorTex.wrapT = THREE.ClampToEdgeWrapping;
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: colorTex, alphaMap: alphaTex, transparent: true, side: THREE.DoubleSide, depthWrite: false,
  }));
  mesh.rotation.x = Math.PI * 0.5;
  return mesh;
}

// A night side seen up close keeps a trace of its own colour, strongest where it
// faces the camera so that the globe stays round. No real light does this. Dark
// moons get relatively more, and colours fade as they do to an eye at night.
const nightFill = (fill) => (shader) => {
  shader.uniforms.fill = fill;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float fill;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
      'float tone = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));\n' +
      'totalEmissiveRadiance += mix(vec3(tone), diffuseColor.rgb, 0.6) / (tone + 0.25)\n' +
      '  * fill * max(0.0, dot(normal, normalize(vViewPosition)));');
};

// Returns { group, mesh, clouds, fill }. `group` carries axial tilt + any ring;
// callers set group.position and parent it.
export function buildBody(THREE, loader, sRGB, body, sunDir) {
  const r = body.render;
  const group = new THREE.Group();
  if (r.tilt) group.rotation.z = r.tilt;
  let mesh, clouds = null, fill = null;

  if (r.kind === 'earth') {
    const mat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      map: sRGB(loader.load(url(r.base, r.tex.map))),
      specularMap: loader.load(url(r.base, r.tex.spec)),
      normalMap: loader.load(url(r.base, r.tex.normal)),
      shininess: r.shininess,
      specular: new THREE.Color(r.specular),
    });
    const nightTex = sRGB(loader.load(url(r.base, r.night)));
    mat.onBeforeCompile = nightLightsPatch(nightTex, sunDir);
    mesh = new THREE.Mesh(new THREE.SphereGeometry(r.radius, 96, 96), mat);
    group.add(mesh);
    clouds = new THREE.Mesh(
      new THREE.SphereGeometry(r.radius * 1.016, 64, 64),
      new THREE.MeshPhongMaterial({ map: loader.load(url(r.base, r.clouds)), transparent: true, opacity: 0.85, depthWrite: false })
    );
    group.add(clouds);
    if (r.atmosphere) {
      group.add(new THREE.Mesh(
        new THREE.SphereGeometry(r.atmosphere.radius, 64, 64),
        atmosphereMaterial(THREE, new THREE.Color(r.atmosphere.color[0], r.atmosphere.color[1], r.atmosphere.color[2]), sunDir)
      ));
    }
  } else if (r.kind === 'moon' && r.procedural) {
    mesh = new THREE.Mesh(new THREE.SphereGeometry(r.radius, 72, 72), proceduralMoonMaterial(THREE, r.procedural, sunDir));
    group.add(mesh);
  } else {
    const opts = { map: sRGB(loader.load(url(r.base, r.tex.map))), shininess: r.shininess || 3 };
    if (r.tex.bump) { opts.bumpMap = loader.load(url(r.base, r.tex.bump)); opts.bumpScale = r.bumpScale || 0.05; }
    if (r.color != null) opts.color = r.color;
    mesh = new THREE.Mesh(new THREE.SphereGeometry(r.radius, 80, 80), new THREE.MeshPhongMaterial(opts));
    fill = { value: 0 };
    mesh.material.onBeforeCompile = nightFill(fill);
    // Exposure for dark moons, which would sink into the night at one setting.
    if (r.gain) mesh.material.color.setScalar(r.gain);
    // Mars' basemap runs from 0° to 360°; Pluto is turned to show its heart, and
    // some moons to show the side their real maps resolve best.
    if (r.mapCenter) mesh.rotation.y = THREE.MathUtils.degToRad(r.mapCenter);
    group.add(mesh);
  }

  if (r.ring) group.add(buildRing(THREE, loader, sRGB, r.ring));
  return { group, mesh, clouds, fill };
}
