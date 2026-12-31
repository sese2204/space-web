import * as T from 'three';
import { clamp, smooth } from './voyage.js';
import { STARS_URL } from './config.js';
import { createHeavens, direction } from './lightride.js';

// Trace the Schwarzschild null orbit u = Rs/r in the plane of each ray.
// Intersect both near and far crossings of a thin, tilted luminous disk.
const fragmentShader = `
uniform vec2 screen;
uniform float time, radius, tilt, spin, fall, turn, shut, alpha;
#define RIM 2.598076 // rays passing at this distance circle for ever
float hash(vec2 p) {
  vec3 q=fract(p.xyx*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p) {
  vec2 a=floor(p), b=fract(p);
  b=b*b*(3.-2.*b);
  return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),
    mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
}
// Gas nearer the hole orbits faster, which would wind its pattern up without end.
// Two copies take turns starting afresh, each while it cannot be seen.
float swirl(float r, float phi, float inv, float age, float seed) {
  float a=phi+age*6.*pow(inv,1.5);
  vec2 st=vec2(r*6.+.2*cos(a),sin(a)*3.)+seed;
  return .24+.7*noise(st)+.45*noise(st*3.)+.25*noise(st*9.);
}
float gas(float r, float phi, float inv) {
  const float life=30.;
  float a=time/life+.5, b=time/life;
  float w=abs(fract(a)*2.-1.);
  float one=swirl(r,phi,inv,fract(a)*life,mod(floor(a),7.)*17.);
  float two=swirl(r,phi,inv,fract(b)*life,mod(floor(b),7.)*17.+5.);
  // Averaging two patterns flattens them; restore the contrast of one.
  return max(0.,.94+(mix(one,two,w)-.94)*inversesqrt(w*w+(1.-w)*(1.-w)));
}
#ifdef SKY
uniform samplerCube sky;
#endif
vec3 background(vec3 d) {
  d.xz=mat2(cos(spin),-sin(spin),sin(spin),cos(spin))*d.xz;
#ifdef SKY
  // The painted sky is ready for display; undo the exposure applied at the end.
  vec3 seen=pow(textureCube(sky,d).rgb,vec3(1.45));
  return -log(1.-min(seen,.97));
#else
  vec2 uv=vec2(d.x+.14*d.z,d.y+.43*d.z);
  float fog=noise(uv*7.)*.65+noise(uv*18.)*.35;
  float star=hash(floor(uv*280.));
  float point=max(0.,1.-length(fract(uv*280.)-.5)*2.);
  return vec3(.15,.25,.46)*pow(fog,3.)+vec3(.73,.9,1.)*step(.992,star)*point;
#endif
}
struct Ray { vec3 way, side; float v, b; };
Ray aim(vec2 pixel){
  vec2 xy=(pixel-.5*screen)/min(screen.x,screen.y)*1.14;
  xy*=1.+fall*.3;
  Ray ray;
  ray.way=normalize(vec3(xy,1.));
  ray.way.xz=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*ray.way.xz;
  float l=max(length(ray.way.xy),.00001);
  ray.side=vec3(ray.way.x,ray.way.y*cos(tilt),-ray.way.y*sin(tilt))/l;
  // Transform the camera ray from a radially moving frame. In the final
  // approach its speed reaches the free-fall value sqrt(Rs/r) in units of c.
  float u=1./radius, beta=fall*sqrt(u);
  ray.v=u*sqrt((1.-u)/(1.-beta*beta))*(ray.way.z-beta)/l;
  ray.b=inversesqrt(ray.v*ray.v+u*u*(1.-u));
  return ray;
}
// Light that circled the hole before leaving, as a line at least a pixel wide.
vec3 halo(Ray ray, float px){
  float d=(ray.b-RIM)/max(.0035,px*.75);
  float lean=clamp(1.-.55*ray.side.x,.5,1.5);
  return vec3(1.3,.62,.25)*lean*lean*exp(-d*d);
}
vec3 trace(Ray ray, float px, bool rim){
  vec3 axis=vec3(0,sin(tilt),cos(tilt)), side=ray.side;
  float u=1./radius, v=ray.v;
  vec3 color=vec3(0.), prev=axis;
  float trans=1.;
  int passes=0;
  const float stepSize=.085;
  for(int i=1;i<=100;i++){
    float a=float(i)*stepSize;
    float old=u;
    v+=.5*stepSize*(1.5*u-1.)*u;
    u+=stepSize*v;
    v+=.5*stepSize*(1.5*u-1.)*u;
    vec3 dir=cos(a)*axis+sin(a)*side;
    // From the third crossing on, the images of the disk are thinner than a
    // pixel and would break into dots. The halo stands for all of them.
    if(dir.y*prev.y<0. && ++passes<3){
      float w=prev.y/(prev.y-dir.y);
      float inv=mix(old,u,w);
      if(inv>1./12. && inv<1./3.){
        float r=1./inv;
        vec3 hit=normalize(mix(prev,dir,w));
        float bands=gas(r,atan(hit.z,hit.x)+spin,inv);
        float doppler=clamp(1.-side.x*sqrt(.5/(r-1.)),.5,1.5);
        float glow=pow(doppler,3.)*bands*pow(3.*inv,2.)*smoothstep(3.,3.45,r)*(1.-smoothstep(8.,12.,r));
        color+=trans*glow*vec3(3.5,1.16,.35)*mix(vec3(1.),vec3(.8,1.45,2.),smoothstep(1.,1.5,doppler));
        trans*=1.-.84*smoothstep(3.,3.4,r)*(1.-smoothstep(8.,12.,r));
      }
    }
    if(u<=0.){color+=trans*background(normalize(mix(prev,dir,old/(old-u))));break;}
    if(u>1.)break;
    prev=dir;
  }
  if(rim) color+=trans*halo(ray,px);
  return pow(1.-exp(-color),vec3(.69));
}
void main(){
  Ray ray=aim(gl_FragCoord.xy);
  // How far apart neighbouring pixels pass the hole, and in which direction.
  vec2 slope=vec2(dFdx(ray.b),dFdy(ray.b));
  float px=length(slope), away=acos(clamp(ray.way.z,-1.,1.));
  float light=smoothstep(shut-.3,shut,away);
  if(light<=0.){gl_FragColor=vec4(0.,0.,0.,alpha);return;}
  // Rays that end up circling: inwards from outside the photon sphere, or outwards from within.
  bool rim=(1./radius<.66667)==(ray.v>0.);
  vec3 color;
  // The images squeezed against the shadow need more than one ray a pixel.
  if(rim && ray.b>RIM-2.*px && ray.b<RIM+min(.5,20.*px)){
    vec2 across=.25*slope/max(px,1e-6);
    color=.5*(trace(aim(gl_FragCoord.xy-across),px,rim)+trace(aim(gl_FragCoord.xy+across),px,rim));
  } else color=trace(ray,px,rim);
  gl_FragColor=vec4(color*light,alpha);
}`;

/** Full-screen ray-traced black hole, shared with the zoom journey. */
export function holeLayer(sky) {
  const uniforms = {
    ...(sky && { sky: { value: sky } }),
    fall: { value: 0 },
    turn: { value: 0 },
    shut: { value: 0 }, // angle around the hole that has gone dark
    screen: { value: new T.Vector2() },
    time: { value: 0 },
    radius: { value: 10 },
    tilt: { value: 0 },
    spin: { value: 0 },
    alpha: { value: 1 },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    defines: sky ? { SKY: 1 } : {},
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fragmentShader,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quad.renderOrder = 10;
  return { quad, uniforms };
}

// The real sky, stars and Milky Way together, drawn once around the traveller.
async function bakeSky(renderer, signal) {
  const catalogue = await (await fetch(STARS_URL, { signal })).json();
  const size = matchMedia('(max-width: 700px)').matches ? 1024 : 1536;
  const heavens = createHeavens(renderer, catalogue, { value: size / 1100 }),
    room = new T.Scene(),
    target = new T.WebGLCubeRenderTarget(size);
  heavens.face(direction(18.2, -8));
  room.add(heavens.group);
  new T.CubeCamera(0.1, 2000, target).update(renderer, room);
  heavens.group.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  heavens.dispose();
  return target;
}

// Where the last darkness starts to spread, and where nothing else is left.
const DUSK = 0.92,
  NIGHT = 0.985;

export async function build({ scene, camera, canvas, root, state, info, tool, seek, renderer, signal }) {
  let outside = false,
    turn = 0,
    clock = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sky = await bakeSky(renderer, signal);
  const { quad, uniforms } = holeLayer(sky.texture);
  scene.add(quad);
  function faceHole() {
    outside = false;
  }
  tool('원반 위에서', () => {
    faceHole();
    state.pitch = 0.93;
    seek(0.05);
  });
  tool('지평선 접근', () => {
    faceHole();
    state.pitch = 0;
    seek(0.34);
    state.playing = true;
  });
  const reverse = tool('뒤돌아보기', () => {
    // In the dark both ways look the same, so the button leads back out of it.
    if (state.p > NIGHT) return seek(DUSK);
    outside = !outside;
  });
  // What is inside stays unknown and undrawn. One line closes the journey.
  const last = document.createElement('p');
  last.textContent = '여기서부터는 빛도 돌아오지 못합니다';
  last.style.cssText = 'position:absolute;z-index:1;inset:46% 6% auto;margin:0;text-align:center;pointer-events:none;color:#e9f1ff;font:300 clamp(19px,2.7vw,36px)/1.5 var(--sans);letter-spacing:-.03em;word-break:keep-all';
  last.setAttribute('role', 'status');
  root.querySelector('.voyage').append(last);
  function story(p, radius) {
    const slow = '같은 반지름에 정지한 시계의 1초 동안 먼 곳에서는 ' + (1 / Math.sqrt(1 - 1 / radius)).toFixed(2) + '초가 흐릅니다.';
    if (p > 0.96) return ['', ''];
    if (outside) return ['바깥 우주', p > 0.65 ? slow : '블랙홀을 등지고 본 하늘입니다. 지구에서 보이는 별과 은하수를 그대로 옮겨 놓았습니다.'];
    if (p > 0.84) return ['사건의 지평선 앞', slow];
    if (p > 0.65) return ['낙하 시점', slow];
    if (p > 0.4) return ['낙하 시점', '빠르게 떨어질수록 별빛이 앞쪽으로 모여 보입니다.'];
    return ['휘어진 빛', '위아래로 드래그해 원반 뒤편에서 휘어 온 빛을 찾아보세요.'];
  }
  return {
    duration: 30,
    tilt: [-0.17, 1.4],
    living: !still, // the gas keeps orbiting while the traveller waits
    reset: faceHole,
    dispose: () => sky.dispose(),
    get animating() {
      return Math.abs((outside ? Math.PI : 0) - turn) > 0.001;
    },
    update(p, time, dt) {
      if (!still || state.playing) clock += dt;
      turn += ((outside ? Math.PI : 0) - turn) * (1 - Math.exp(-6 * dt));
      uniforms.turn.value = turn;
      // Falling faster shrinks the hole ahead, coming closer enlarges it. These
      // two curves are matched so that it never appears to back away.
      uniforms.fall.value = smooth(p, 0.1, 0.9);
      const radius = 1.006 + 9 * (1 - p) ** 1.4;
      uniforms.radius.value = radius;
      const dusk = clamp((p - DUSK) / (NIGHT - DUSK));
      // Starts within the shadow, or at the edge of the view when looking back,
      // and ends straight behind the traveller.
      const back = turn / Math.PI, from = 0.55 + 1.35 * back;
      uniforms.shut.value = dusk && from + (3.45 - from) * dusk ** (3 - 2 * back);
      last.style.opacity = smooth(p, 0.97, 0.995);
      last.hidden = p < 0.97;
      const label = p > NIGHT ? '어둠 직전으로' : outside ? '블랙홀 보기' : '뒤돌아보기';
      if (reverse.textContent !== label) reverse.textContent = label;
      uniforms.time.value = clock;
      uniforms.screen.value.set(canvas.width, canvas.height);
      uniforms.tilt.value = clamp(0.137 + state.pitch + 0.054 * Math.sin(time * 0.35), 0.018, 1.54);
      uniforms.spin.value = state.yaw;
      info('비회전 블랙홀 · ' + (dusk ? '마지막 어둠은 연출' : '광선 추적'), ...story(p, radius), (camera.aspect < 1 ? '지평선의 ' : '지평선 반지름의 ') + radius.toFixed(radius < 1.1 ? 3 : radius < 2 ? 2 : 1) + '배');
    },
  };
}
