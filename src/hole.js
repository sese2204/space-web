import * as T from 'three';
import { clamp, smooth } from './voyage.js';
import { STARS_URL } from './config.js';
import { createHeavens, direction } from './lightride.js';

// Trace the Schwarzschild null orbit u = Rs/r in the plane of each ray.
// Intersect both near and far crossings of a thin, tilted luminous disk.
const fragmentShader = `
uniform vec2 screen;
uniform float time, radius, tilt, spin, fall, turn, alpha;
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
void main(){
  vec2 xy=(gl_FragCoord.xy-.5*screen)/min(screen.x,screen.y)*1.14;
  xy*=1.+fall*.3;
  vec3 axis=vec3(0,sin(tilt),cos(tilt));
  vec3 direction=normalize(vec3(xy,1.));
  direction.xz=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*direction.xz;
  float l=max(length(direction.xy),.00001);
  vec3 side=vec3(direction.x,direction.y*cos(tilt),-direction.y*sin(tilt))/l;
  // Transform the camera ray from a radially moving frame. In the final
  // approach its speed reaches the free-fall value sqrt(Rs/r) in units of c.
  float u=1./radius, beta=fall*sqrt(u);
  float v=u*sqrt((1.-u)/(1.-beta*beta))*(direction.z-beta)/l;
  float b=inversesqrt(v*v+u*u*(1.-u));
  vec3 color=vec3(0.), prev=axis;
  float trans=1.;
  const float stepSize=.085;
  for(int i=1;i<=100;i++){
    float a=float(i)*stepSize;
    float old=u;
    v+=.5*stepSize*(1.5*u-1.)*u;
    u+=stepSize*v;
    v+=.5*stepSize*(1.5*u-1.)*u;
    vec3 dir=cos(a)*axis+sin(a)*side;
    if(dir.y*prev.y<0.){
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
  float d=abs(b-2.598);
  if((u<.66667 && v>0.) || (u>=.66667 && v<0.)) color+=trans*vec3(1.,.68,.39)*(.55*exp(-d*130.)+.09*exp(-d*7.));
  gl_FragColor=vec4(pow(1.-exp(-color),vec3(.69)),alpha);
}`;

/** Full-screen ray-traced black hole, shared with the zoom journey. */
export function holeLayer(sky) {
  const uniforms = {
    ...(sky && { sky: { value: sky } }),
    fall: { value: 0 },
    turn: { value: 0 },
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

export async function build({ scene, camera, canvas, state, info, tool, seek, renderer, signal }) {
  let outside = false,
    turn = 0,
    clock = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sky = await bakeSky(renderer, signal);
  const { quad, uniforms } = holeLayer(sky.texture);
  scene.add(quad);
  function faceHole() {
    outside = false;
    reverse.textContent = '뒤돌아보기';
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
  const reverse = tool('뒤돌아보기', (button) => {
    outside = !outside;
    button.textContent = outside ? '블랙홀 보기' : '뒤돌아보기';
  });
  function story(p, radius) {
    const slow = '같은 반지름에 정지한 시계의 1초 동안 먼 곳에서는 ' + (1 / Math.sqrt(1 - 1 / radius)).toFixed(2) + '초가 흐릅니다.';
    if (outside) return ['바깥 우주', p > 0.65 ? slow : '블랙홀을 등지고 본 하늘입니다. 지구에서 보이는 별과 은하수를 그대로 옮겨 놓았습니다.'];
    if (p > 0.94) return ['사건의 지평선 앞', slow];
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
      uniforms.time.value = clock;
      uniforms.screen.value.set(canvas.width, canvas.height);
      uniforms.tilt.value = clamp(0.137 + state.pitch + 0.054 * Math.sin(time * 0.35), 0.018, 1.54);
      uniforms.spin.value = state.yaw;
      info('비회전 블랙홀 · 광선 추적', ...story(p, radius), (camera.aspect < 1 ? '지평선의 ' : '지평선 반지름의 ') + radius.toFixed(radius < 1.1 ? 3 : radius < 2 ? 2 : 1) + '배');
    },
  };
}
