import * as T from 'three';
import { clamp, smooth } from './voyage.js';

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
vec3 background(vec3 d) {
  d.xz=mat2(cos(spin),-sin(spin),sin(spin),cos(spin))*d.xz;
  vec2 uv=vec2(d.x+.14*d.z,d.y+.43*d.z);
  float fog=noise(uv*7.)*.65+noise(uv*18.)*.35;
  float star=hash(floor(uv*280.));
  float point=max(0.,1.-length(fract(uv*280.)-.5)*2.);
  return vec3(.15,.25,.46)*pow(fog,3.)+vec3(.73,.9,1.)*step(.992,star)*point;
}
void main(){
  vec2 xy=(gl_FragCoord.xy-.5*screen)/min(screen.x,screen.y)*1.14;
  xy*=1.+fall*1.55;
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
        float phi=atan(hit.z,hit.x)+time*6.*pow(inv,1.5)+spin;
        vec2 st=vec2(r*6.+.2*cos(phi),sin(phi)*3.);
        float bands=.24+.7*noise(st)+.45*noise(st*3.)+.25*noise(st*9.);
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
export function holeLayer() {
  const uniforms = {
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

export function build({ scene, canvas, state, info, tool, seek }) {
  let outside = false,
    turn = 0;
  const { quad, uniforms } = holeLayer();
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
  return {
    duration: 30,
    reset: faceHole,
    get animating() {
      return Math.abs((outside ? Math.PI : 0) - turn) > 0.001;
    },
    update(p, time, dt) {
      turn += ((outside ? Math.PI : 0) - turn) * (1 - Math.exp(-6 * dt));
      uniforms.turn.value = turn;
      uniforms.fall.value = smooth(p, 0.45, 0.89);
      const radius = 1.006 + 9 * (1 - p * p * p);
      uniforms.radius.value = radius;
      uniforms.time.value = time;
      uniforms.screen.value.set(canvas.width, canvas.height);
      uniforms.tilt.value = clamp(0.137 + state.pitch + 0.054 * Math.sin(time * 0.35), 0.018, 1.54);
      uniforms.spin.value = state.yaw;
      info(
        '비회전 블랙홀 · 광선 추적',
        outside ? '바깥 우주' : p > 0.94 ? '사건의 지평선 앞' : p > 0.65 ? '낙하 시점' : '휘어진 빛',
        p > 0.65
          ? '같은 반지름에 정지한 시계의 1초 동안 먼 곳에서는 ' +
              (1 / Math.sqrt(1 - 1 / radius)).toFixed(2) +
              '초가 흐릅니다.'
          : '위아래로 드래그해 원반 뒤편에서 휘어 온 빛을 찾아보세요.',
        radius.toFixed(3) + ' Rs',
      );
    },
  };
}
