// The Earth below a station in orbit, and the Sun that sets and rises on it.
import * as T from 'three';
import { globe, particles, stars, smooth } from './voyage.js';
import { TEX } from './config.js';
import { NOISE_GLSL } from './shaders.js';

const RADIUS = 1900, CENTRE = [0, -2030, -250]; // the horizon dips 22 degrees, as it does 420 km up
const NOON = [-0.55, 0.62, 0.55]; // where the Sun stands until the first sunset
const LAMP = 99.6; // distance of the shadow-casting light
const DAY = 4.6; // strength of sunlight
const CALM = 0.0011, SWIFT = 0.012; // ground speed in radians per second, as it is and once the hours fly
const BRIGHT = 220; // stars that stand out
const FAST = 0.07, SLOW = 0.021; // the Sun's, away from the horizon and near it
// The track runs over the open Pacific until sunset; the lights of California
// rise as the last glow fades, and North America passes below by night.
const TRACK = [[30, -138], [39, -94]];

/** `cityLights(uv, px)`: lamps on the ground at a spot of the globe's own map, in
    linear light, where `px` is the size of a pixel in degrees. */
export const LIGHTS_GLSL = `
uniform sampler2D cityMap, worldMap;
float lampHash(vec2 p){ vec3 a=fract(p.xyx*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
// Single lamps, about 1 on average; \`share\` is how many cells have one.
float lampDots(vec2 g,float share){
  float sum=0.; vec2 c=floor(g);
  for(int i=0;i<4;i++){
    vec2 id=c+vec2(i&1,i>>1)-step(fract(g),vec2(.5)); vec2 d=g-id-.2-.6*vec2(lampHash(id+3.),lampHash(id+7.));
    float h=lampHash(id+11.), lot=lampHash(id);
    sum+=smoothstep(lot-.06,lot+.06,share)*exp(-dot(d,d)*18.)*(.1+4.2*h*h*h);
  }
  return sum*5./share;
}
// The grain keeps a few pixels between lamps, from near or far, down to 600 m.
// Every size is turned another way, so the cells never line up.
float lampGrain(vec2 g,float share,float px){
  float level=log2(min(.5/px,190.)), base=floor(level); vec2 a=vec2(cos(base*2.4),sin(base*2.4)), b=vec2(cos(base*2.4+2.4),sin(base*2.4+2.4));
  return mix(lampDots(mat2(a.x,a.y,-a.y,a.x)*g*exp2(base),share),lampDots(mat2(b.x,b.y,-b.y,b.x)*g*exp2(base+1.),share),smoothstep(.1,.9,level-base));
}
vec3 cityLights(vec2 uv,float px){
  vec2 at=uv*vec2(360.,180.)-vec2(180.,90.), g=at*vec2(cos(radians(at.y)),1.);
  // North America fills the upper part of the detailed map, Europe the rest.
  bool west=at.x<-40.;
  vec2 low=west?vec2(-128.,16.):vec2(-14.,40.), size=west?vec2(60.,36.):vec2(50.,26.);
  vec2 q=(at-low)/size, k=vec2(1.,west?.6001:.3999), st=vec2(0.,west?.3999:0.)+q*k, rim=smoothstep(vec2(0.),vec2(.04),q)*smoothstep(vec2(1.),vec2(.96),q);
  float inside=rim.x*rim.y, sum=0., wide=0.;
  if(inside>0.){
    float fine=textureGrad(cityMap,st,dFdx(at)/size*k,dFdy(at)/size*k).r;
    wide=textureLod(cityMap,st,max(3.,log2(px*70.))).r;
    // Close together downtown, scattered further out.
    sum=.5*pow(fine,1.5)*(1.+.7*wide*wide*wide)*mix(lampGrain(g,clamp(fine,.12,.72),px),1.,.12+.2*wide)*inside;
  }
  if(inside<1.){
    // Elsewhere the map is 20 km coarse: it only tells how closely lamps stand.
    float thick=smoothstep(.03,1.,texture2D(worldMap,uv).r);
    sum+=(1.-inside)*.4*thick*thick*lampGrain(g,clamp(thick*.8,.03,1.),px); wide=max(wide*inside,(1.-inside)*thick*.8);
  }
  // Sodium orange; only the middle of a big city turns white.
  vec3 tone=mix(vec3(1.,.36,.07),vec3(1.,.54,.2),smoothstep(.1,.6,wide));
  return mix(tone,vec3(1.,.84,.62),smoothstep(.76,1.,wide))*sum;
}`;

/** Uniforms for the above: NASA's Black Marble where the trips pass, a coarse map elsewhere. */
export function cityMaps() {
  const loader = new T.TextureLoader(), city = loader.load('./media/maps/city-lights.webp'), world = loader.load(TEX + 'earth_lights_2048.png');
  city.format = T.RedFormat;
  world.colorSpace = T.SRGBColorSpace;
  city.anisotropy = world.anisotropy = 16;
  return { cityMap: { value: city }, worldMap: { value: world } };
}

const onMap = ([lat, lon]) => {
  const a = T.MathUtils.degToRad(lat), b = T.MathUtils.degToRad(lon);
  return new T.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b));
};
/** Axes built from an up direction and a rough way ahead. */
const frame = (up, ahead) => {
  const side = new T.Vector3().crossVectors(up, ahead).normalize();
  return new T.Matrix4().makeBasis(new T.Vector3().crossVectors(side, up), up, side);
};

/** Orbital maps are soft this close, so fine grain is woven into them. */
function sharpen(mat, clouds, sun, lights) {
  mat.map.anisotropy = 16;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { sun: { value: sun } }, clouds ? {} : lights);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlobe, vOut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlobe=normalize(position); vOut=mat3(modelMatrix)*vGlobe;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGlobe, vOut; uniform vec3 sun; ${NOISE_GLSL}${clouds ? '' : LIGHTS_GLSL}`)
      .replace('#include <map_fragment>', clouds
        ? `vec3 q=vGlobe*62.; q+=1.4*vec3(fbm(q*.6),fbm(q*.6+9.),fbm(q*.6+17.));
          vec4 puff=texture2D(map,vMapUv+(vec2(fbm(q),fbm(q+31.))-.5)*.007); float thick=puff.a*max(puff.r,.6);
          // Towards the horizon the grain is finer than a pixel and would sparkle,
          // so its average takes over, and the bare edge of the layer fades.
          vec3 gx=dFdx(vGlobe), gy=dFdy(vGlobe); float px=max(length(gx),length(gy));
          vec3 blur=smoothstep(.15,.5,px*vec3(130.,500.,1600.));
          float billow=mix(fbm(q*2.1),.48,blur.x), lumps=mix(fbm(q*8.+3.),.48,blur.y), crumbs=mix(fbm(q*26.+7.),.48,blur.z);
          float field=smoothstep(.44,.66,fbm(vGlobe*21.+4.));
          float cover=smoothstep(.36,.78,thick*.8+(billow-.46)*1.5+(lumps-.5)*.7);
          // Fair-weather cumulus, too small for the map.
          float puffs=smoothstep(.52,.74,fbm(vGlobe*420.+5.)*.62+mix(fbm(vGlobe*1300.),.48,smoothstep(.15,.5,px*1300.))*.42);
          cover=max(cover,field*mix(puffs,.22,smoothstep(.15,.5,px*420.))*.8);
          diffuseColor.a*=cover*smoothstep(.02,.1,dot(normalize(vNormal),normalize(vViewPosition)));
          diffuseColor.rgb=vec3(.56,.585,.62)*(.62+.5*lumps+.36*crumbs);`
        : `vec3 q=vGlobe*260.; float grain=fbm(q), fine=fbm(q*5.+11.);
          vec2 stir=(vec2(fbm(q*1.4+3.),fbm(q*1.4+23.))-.5)*.0011;
          vec3 land=min(texture2D(map,vMapUv+stir).rgb,.58);
          float dry=smoothstep(.0,.06,max(land.r,land.g)-land.b*.92);
          vec3 sea=mix(vec3(.01,.046,.135),land,.3)*(.86+.28*fbm(vGlobe*34.));
          diffuseColor.rgb*=mix(sea,land*(.42+.5*grain+.34*fine+.44*fbm(vGlobe*3900.))*vec3(1.08,1.,.86),dry);`)
      // Water mirrors the Sun in a broad glitter; land does not.
      .replace('#include <roughnessmap_fragment>', clouds ? 'float roughnessFactor=1.;' : 'float roughnessFactor=mix(.42+.12*grain,1.,dry);')
      .replace('#include <emissivemap_fragment>', clouds ? '' : `float dark=1.-smoothstep(-.12,.03,dot(normalize(vOut),sun));
          float step1=degrees(sqrt(length(dFdx(vGlobe))*length(dFdy(vGlobe))));
          if(dark>0.) totalEmissiveRadiance+=dark*cityLights(vMapUv,step1)*1.5;`);
  };
  mat.customProgramCacheKey = () => 'orbit' + clouds;
}

function atmosphere(sun) {
  return new T.Mesh(new T.SphereGeometry(RADIUS + 45, 320, 200), new T.ShaderMaterial({
    transparent: true, side: T.BackSide, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { sun: { value: sun } },
    vertexShader: 'varying vec3 n, w; void main(){ n=normalize(mat3(modelMatrix)*normal); vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `varying vec3 n, w; uniform vec3 sun; void main(){ vec3 ray=normalize(w-cameraPosition); float rim=clamp(dot(ray,n)*3.6,0.,1.), high=dot(n,sun);
      vec3 col=vec3(.16,.42,1.)*pow(rim,2.2)*smoothstep(-.25,.4,high)*1.2;
      // Light that grazes the air turns red low down, strongest under the Sun.
      float graze=(high+.01)/.15, low=exp(-graze*graze), facing=max(dot(ray,sun),0.), deep=rim/.77;
      vec3 band=mix(vec3(.08,.26,1.),vec3(.95,.72,.5),smoothstep(.38,.62,deep));
      band=mix(mix(band,vec3(1.,.42,.08),smoothstep(.6,.82,deep)),vec3(.9,.1,.015),smoothstep(.82,1.,deep));
      col=mix(col,band*pow(deep,1.5)*(.9*pow(facing,3.)+2.6*pow(facing,30.)),low);
      // The faint green line of airglow over the night side.
      col+=vec3(.16,.42,.2)*smoothstep(.16,.3,rim)*(1.-smoothstep(.32,.46,rim))*(1.-smoothstep(-.3,.02,high))*.16;
      gl_FragColor=vec4(col,1.); }`,
  }));
}

/** The disc itself and the glare a visor adds around it. */
function sunDisc() {
  const round = (size, shade) => {
    const n = 256, data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) data.set([255, 255, 255, 255 * shade(Math.min(1, Math.hypot((i % n) - 127.5, Math.floor(i / n) - 127.5) / 128))], i * 4);
    const map = new T.DataTexture(data, n, n);
    map.minFilter = map.magFilter = T.LinearFilter;
    map.needsUpdate = true;
    const o = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    o.scale.setScalar(size);
    return o;
  };
  const core = round(100, (r) => 1 - smooth(r, 0.72, 0.95)), glare = round(2600, (r) => 0.8 * (1 - r) ** 18 + 0.2 * (1 - r) ** 5), both = new T.Group();
  both.add(core, glare);
  return { both, tint: (color) => (core.material.color.copy(color).multiplyScalar(14), glare.material.color.copy(color).multiplyScalar(4)) };
}

/** Work lamps on the hull and one on the helmet, for the night side. */
function createLamps(scene) {
  const head = new T.SpotLight(0xeaf2ff, 0, 60, 0.55, 0.8, 1.2);
  const hull = [[-14, 7, 7], [14, 7, 7], [0, -6, 16], [0, -4, -20]].map((p) => {
    const lamp = new T.PointLight(0xffd9a6, 0, 34, 1.5);
    lamp.position.set(...p);
    return lamp;
  });
  scene.add(head, head.target, ...hull);
  return (camera, night) => {
    head.intensity = 26 * night;
    hull.forEach((lamp) => (lamp.intensity = 34 * night));
    head.position.copy(camera.position);
    camera.getWorldDirection(head.target.position).add(camera.position);
  };
}

/** Lights the scene by the hour. `shiny` materials mirror the sunlit Earth. */
export function createOrbit({ scene, light, renderer, shiny }) {
  const load = (name) => new T.TextureLoader().load(TEX + name), sun = new T.Vector3(...NOON).normalize(), lights = cityMaps();
  const earth = globe(RADIUS, 'earth'), clouds = new T.Mesh(
    new T.SphereGeometry(RADIUS + 6, 320, 200),
    new T.MeshStandardMaterial({ map: load('earth_clouds_1024.png'), transparent: true, opacity: 0.92, depthWrite: false }),
  );
  // The limb fills the view, so it needs more corners than a distant globe.
  earth.geometry.dispose();
  earth.geometry = new T.SphereGeometry(RADIUS, 320, 200);
  earth.add(clouds);
  sharpen(earth.material, false, sun, lights);
  sharpen(clouds.material, true, sun, lights);
  const up = new T.Vector3(...CENTRE).negate().normalize(), axis = new T.Vector3().crossVectors(up, sun).normalize();
  const dip = Math.acos(RADIUS / Math.hypot(...CENTRE));
  // The station flies away from the sunset and into the sunrise.
  const [from, to] = TRACK.map(onMap), start = new T.Quaternion().setFromRotationMatrix(frame(up, sun.clone().negate()).multiply(frame(from, to).transpose()));
  const home = new T.Group(), sky = new T.Group(), night = stars(), disc = sunDisc();
  // A sky of equal specks looks empty: a few stars stand out, as they do to the eye.
  const bright = particles(BRIGHT, (r) => [...new T.Vector3().setFromSphericalCoords(400, Math.acos(2 * r() - 1), r() * Math.PI * 2), [0xbfd2ff, 0xffffff, 0xffe3bd][Math.floor(r() * 3)]], 1.45, 0.9);
  home.position.set(...CENTRE);
  home.add(earth, atmosphere(sun));
  night.scale.setScalar(12);
  night.material.size *= 12;
  disc.both.position.copy(sun).multiplyScalar(5000);
  bright.scale.setScalar(12);
  bright.material.size *= 12;
  sky.add(night, bright, disc.both);
  scene.add(home, sky);
  shiny.push(earth.material, clouds.material);
  const lamps = createLamps(scene), hemisphere = scene.children.find((o) => o.isHemisphereLight), noon = sun.clone(), roll = new T.Quaternion();
  const white = new T.Color(0xfff4e7), ember = new T.Color(0xff7a35), horizon = new T.Vector3();
  let turned = 0, ground = 0, pace = 0, height = 1;
  return {
    /** Away from the ground, and how far below level its edge lies. */
    up, dip, sun,
    /** Sun above the horizon in radians, and whether it is on its way down. */
    get height() { return height; },
    get sinking() { return Math.sin(turned + noon.angleTo(up)) > 0; },
    /** The point of the horizon where the Sun leaves or returns, seen from `at`. */
    horizon: (at) => horizon.copy(up).multiplyScalar(-Math.sin(dip)).addScaledVector(frameOut(sun, up), Math.cos(dip)).multiplyScalar(5000).add(at),
    dispose: () => Object.values(lights).forEach((map) => map.value.dispose()),
    reset() {
      turned = pace = ground = 0;
    },
    /** `running`: the hours pass, some fifty times faster than in orbit. */
    update(camera, dt, running) {
      pace += ((running ? 1 : 0) - pace) * (1 - Math.exp(-0.5 * dt));
      const near = Math.exp(-(((height - 0.03) / 0.16) ** 2));
      turned += dt * pace * (FAST + (SLOW - FAST) * near);
      ground += dt * (CALM + (SWIFT - CALM) * pace);
      sky.quaternion.setFromAxisAngle(axis, turned);
      sun.copy(noon).applyQuaternion(sky.quaternion);
      earth.quaternion.copy(roll.setFromAxisAngle(axis, ground)).multiply(start);
      sky.position.copy(camera.position);
      height = Math.asin(sun.dot(up)) + dip;
      const day = smooth(height, -0.012, 0.03), below = smooth(sun.dot(up), -0.35, 0.35), dark = 1 - smooth(height, -0.05, 0.02);
      light.position.copy(sun).multiplyScalar(LAMP);
      light.intensity = DAY * day;
      light.color.copy(ember).lerp(white, smooth(height, 0, 0.3));
      disc.tint(light.color);
      // Eyes used to the dark find more stars.
      night.material.color.setScalar(1 + 2.5 * dark);
      bright.material.color.setScalar(0.25 + 1.6 * dark);
      hemisphere.intensity = 0.02 + 0.08 * below;
      shiny.forEach((mat) => (mat.envMapIntensity = 0.035 + 0.965 * below));
      renderer.toneMappingExposure = 1.05 + 0.35 * dark;
      lamps(camera, dark);
    },
  };
}

const flat = new T.Vector3();
const frameOut = (sun, up) => flat.copy(sun).addScaledVector(up, -sun.dot(up)).normalize();
