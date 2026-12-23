import * as T from 'three';
import { globe, stars, clamp, smooth } from './voyage.js';
import { observations } from './observations.js';
import { fieldNotes } from './field-notes.js';

const common = `
uniform vec2 screen, pan;
uniform float t, progress;
float hash(vec2 p){
  vec3 a=fract(p.xyx*.1031);
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 f=fract(p),i=floor(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p){
  float s=0.,a=.5;
  for(int i=0;i<6;i++){s+=noise(p)*a;p=mat2(1.65,1.21,-1.21,1.65)*p;a*=.5;}
  return s;
}
vec3 sky(vec2 p){
  vec2 st=p*290.;
  float star=step(.993,hash(floor(st)))*(1.-smoothstep(.03,.49,length(fract(st)-.5)));
  return vec3(.25,.5,.9)*(.028+star);
}
float flash(vec2 p){
  float k=floor(t*.36);
  vec2 offset=vec2(hash(vec2(k,7.))-.5,-.13-hash(vec2(k,3.))*.19);
  return exp(-length(p-offset)*16.)*pow(max(0.,cos(t*2.262)),40.)*abs(sin(24.*t));
}
`;
const scenes = {
  sun: `
    float h=p.y+.12+.22*p.x*p.x;
    vec2 a=vec2(p.x,h);
    float n=fbm(a*13.-vec2(0,t*.22));
    float plasma=fbm(a*36.+n*3.);
    float burst=sin(progress*3.14159);
    float loop=length(a*vec2(1.,1.2-.37*burst))+.055*(n-.5);
    float strand=fbm(vec2(loop*88.,atan(a.y,a.x)*3.-t*.65));
    float arcs=exp(-abs(loop-.245)*27.)*pow(strand,3.)*19.;
    float glow=exp(-max(0.,h)*12.)*(.4+n);
    float v=(arcs+glow)*smoothstep(-.08,.01,h)+
      (1.-smoothstep(-.018,.005,h+.04*(plasma-.5)))*(.4+plasma*plasma*5.);
    col+=vec3(1.-exp(-v*2.6),1.-exp(-v*v*.36),1.-exp(-v*v*.075));
  `,
  earth: `
    float h=p.y+.074+.22*p.x*p.x;
    vec2 a=vec2(p.x+t*.011,h);
    float rise=progress*progress;
    vec2 sun=vec2(.29,-.26+.36*rise);
    float sunbeam=length(p-sun);
    float clouds=fbm(vec2(a.x*7.,sqrt(abs(h))*25.));
    float city=fbm(a*12.)*noise(a*340.);
    vec3 ground=vec3(.07,.17,.32)*clouds+vec3(1.,.58,.15)*smoothstep(.48,.72,city);
    ground+=vec3(.52,.72,1.)*rise*clouds+flash(p)*vec3(.53,.75,1.);
    col=mix(ground,col,smoothstep(-.002,.0,h));
    col+=vec3(.12,.52,1.)*exp(-abs(h)*98.)*(.5+rise);
    for(int i=0;i<8;i++){
      float z=float(i)*.095;
      float x=a.x+z*.22;
      float warp=fbm(vec2(x*6.+z,t*.15));
      float dy=h-.034-.16*(warp-.5)+z*.07;
      float ray=noise(vec2(x*100.+warp*20.,t*.32));
      float v=smoothstep(-.014,.014,dy)*exp(-abs(dy)*18.)*(.08+.3*ray);
      col+=mix(vec3(.02,1.,.54),vec3(.64,.16,.86),smoothstep(.03,.13,dy))*v;
    }
    col+=vec3(1.,.62,.24)*(.032/max(.001,sunbeam))*rise*smoothstep(-.01,.01,h);
  `,
  mars: `
    vec2 d=p-vec2(.085,.27-progress*.38);
    float r=length(d), dust=smoothstep(.62,1.,progress);
    float haze=fbm(p*vec2(5.,12.)+vec2(t*.22,0));
    col=mix(vec3(.88,.53,.34),vec3(.21,.38,.59),exp(-r*3.5))*(.92+.14*haze);
    col+=vec3(.52,.82,1.)*(.035/max(.01,r)+1.-smoothstep(.009,.011,r));
    float h=p.y+.083-.092*fbm(vec2(p.x*13.,0));
    if(h<0.)col=vec3(.4,.185,.09)*(.2+fbm(vec2(p.x*20.,sqrt(-h)*38.)))*exp(h*1.8);
    col=mix(col,vec3(.9,.49,.25)*haze,dust*.93);
  `,
  titan: `
    float h=p.y+.035-.058*fbm(vec2(p.x*9.,0));
    float sun=length(p-vec2(-.14,.16));
    col=vec3(.95,.61,.21)*(.78+.17*fbm(p*5.+t*.026)) + .052/max(sun,.04)*vec3(.94,.73,.4);
    if(h<0.){
      float ripples=fbm(vec2(p.x*14.,p.y*185.+t*2.));
      col=vec3(.23,.148,.07)*ripples+vec3(.89,.62,.32)*exp(-abs(p.x+.14)*13.)*pow(ripples,3.)*3.;
    }
    vec2 rain=vec2((p.x+.12*p.y)*120.,(p.y+t*.44)*17.);
    rain.y+=hash(vec2(floor(rain.x),4.))*70.;
    col+=vec3(.91,.77,.53)*step(.81,hash(floor(rain)))*smoothstep(.28,0.31,.31-abs(fract(rain.x)-.5))*(1.-fract(rain.y))*.45;
  `,
};

function plume(ice) {
  return `
    float h=p.y+.15+.27*p.x*p.x-.025*fbm(vec2(p.x*15.,0));
    vec3 tint=${ice ? 'vec3(.56,.79,1.)' : 'vec3(1.,.56,.16)'};
    if(h<0.)col=tint*fbm(p*32.)*exp(h*6.)*.72;
    for(int i=0;i<6;i++){
      float f=float(i)-2.5;
      float x=p.x-f*(${ice ? '.046' : '.004'}+h*.11);
      float n=fbm(vec2(x*44.,h*9.-t*1.1));
      float e=exp(-abs(x+.018*(n-.5))/(.006+abs(h)*.13));
      col+=tint*e*n*smoothstep(-.01,0.,h)*exp(-abs(h)*6.)*1.6;
    }
    ${ice ? '' : 'col+=vec3(.85,.32,.06)*exp(-length(vec2(p.x,h))*26.);'}
  `;
}
// Voyager 1's own mosaic, set in motion. Two copies are carried along an
// invented flow and cross-faded so the distortion never accumulates.
const redSpot = `
  float aspect=screen.x/screen.y;
  float wide=min(940.,1590./max(aspect,1.))*(1.-.42*progress);
  vec2 focus=mix(vec2(1080.,800.),vec2(1010.,690.),progress);
  vec2 q=focus+vec2(p.x,-p.y)*wide;
  q=clamp(q,vec2(262.,322.),vec2(1890.,1285.));
  vec2 e=(q-vec2(1010.,690.))/vec2(440.,232.);
  float r=length(e);
  float spin=exp(-pow(max(0.,r-.45),2.)*2.6)*smoothstep(0.,.45,r);
  // Screen-down pixels: anticlockwise rotation, with jets to either side.
  vec2 flow=vec2(e.y*440.,-e.x*232.)*spin*.34;
  flow.x+=sign(e.y)*52.*smoothstep(1.,2.1,abs(e.y))*(1.-spin);
  q+=9.*spin*(vec2(noise(q*.011+t*.17),noise(q*.011+9.-t*.15))-.5);
  float a=fract(t*.105), b=fract(t*.105+.5);
  vec2 full=vec2(2200.,1597.);
  vec2 lo=vec2(262.,322.), hi=vec2(1890.,1285.);
  vec2 qa=clamp(q-flow*(a-.5),lo,hi)/full, qb=clamp(q-flow*(b-.5),lo,hi)/full;
  vec3 ca=texture2D(photo,vec2(qa.x,1.-qa.y)).rgb, cb=texture2D(photo,vec2(qb.x,1.-qb.y)).rgb;
  col=mix(ca,cb,abs(2.*a-1.));
  float l=dot(col,vec3(.3,.59,.11));
  col=mix(vec3(l),col,.86);
  col=mix(col,col*vec3(1.1,.83,.72),1.-smoothstep(.62,1.08,r));
  col=pow(max(col,0.),vec3(1.35))*1.12;
  col*=.9+.2*noise(q*.004-t*.05);
`;
function storm(id) {
  const hex = id === 'saturn',
    blue = id === 'neptune';
  return `
    p*=1.13-.52*progress;
    vec2 q=p*vec2(1.,${hex ? '1.' : '1.57'});
    float a=atan(q.y,q.x), r=length(q);
    float radial=${hex ? 'r*cos(mod(a+.5236,1.0472)-.5236)' : 'r'};
    float w=1.-smoothstep(.16,.38,radial);
    float twist=w*(2.3+t*.091);
    vec2 curl=vec2(cos(a+twist),sin(a+twist))*r;
    vec2 flow=mix(vec2(p.x+t*${blue ? '.19' : '.013'},p.y*4.),curl,w);
    float n=fbm(flow*7.+fbm(flow*12.-t*.04)*.66);
    float band=mix(p.y,radial,w)+n*.082;
    float v=.55+.22*sin(115.*band)+.18*sin(238.*band)+n*.29;
    vec3 c1=${hex ? 'vec3(.95,.8,.49)' : blue ? 'vec3(.29,.55,.99)' : 'vec3(1.,.84,.62)'};
    vec3 c2=${hex ? 'vec3(.19,.54,.57)' : blue ? 'vec3(.035,.09,.34)' : 'vec3(.91,.24,.08)'};
    col=mix(c1,c2,1.-smoothstep(.16,.217,radial+.046*(n-.5)))*v;
    col*=.59+.68*fbm(flow*38.+n);
    col+=vec3(.42,.61,.95)*flash(p);
  `;
}

export function build({ scene, camera, canvas, state, info, item, light }) {
  const id = item.site;
  const record = () => fieldNotes[id] || observations[id][0];
  if (id === 'moon') {
    const earth = globe(1, 'earth'),
      moon = globe(12, 'moon');
    moon.position.set(0, -12.9, -4);
    moon.rotation.x = 1.36;
    scene.add(earth, moon, stars());
    camera.position.z = 5;
    light.position.set(4, 3, 2);
    earth.material.emissiveMap = earth.material.map;
    earth.material.emissive.setRGB(0.15, 0.21, 0.32);
    return {
      duration: 24,
      record,
      update(p) {
        earth.position.set(0.32, -4 + 6.2 * smooth(p, 0, 0.86), -14);
        earth.rotation.y = 1 + p;
        camera.rotation.set(state.pitch, state.yaw, -0.13, 'YXZ');
        info('달 궤도 · 축척 조정', item.title, '달의 지평선 위로 지구가 모습을 드러냅니다.', 'APOLLO 8');
      },
    };
  }
  const effect = (id === 'jupiter' && redSpot) ||
    scenes[id] || (['enceladus', 'io'].includes(id) ? plume(id === 'enceladus') : storm(id));
  const uniforms = {
    t: { value: 0 },
    progress: { value: 0 },
    screen: { value: new T.Vector2() },
    pan: { value: new T.Vector2() },
  };
  if (id === 'jupiter') uniforms.photo = { value: new T.TextureLoader().load('./media/PIA00022.webp') };
  const plane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:
        (id === 'jupiter' ? 'uniform sampler2D photo;' : '') +
        common +
        `
      void main(){
        vec2 p=(gl_FragCoord.xy-.5*screen)/min(screen.x,screen.y)-pan;
        vec3 col=sky(p);
        ${effect}
        gl_FragColor=vec4(col,1.);
      }`,
    }),
  );
  plane.frustumCulled = false;
  scene.add(plane);
  return {
    duration: 26,
    record,
    update(p) {
      uniforms.screen.value.set(canvas.width, canvas.height);
      uniforms.pan.value.set(clamp(state.yaw * 0.16, -0.28, 0.28), clamp(-state.pitch * 0.15, -0.21, 0.21));
      uniforms.progress.value = p;
      uniforms.t.value = p * 26;
      info(
        id === 'jupiter' ? '보이저 1호 사진 · 흐름은 연출' : '자연 현상 · 연출', item.title, item.note + ' · 드래그로 시점 이동', Math.round(p * 100) + '%');
    },
  };
}
