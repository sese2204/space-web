import * as T from 'three';
import { globe, stars, clamp, smooth } from './voyage.js';
import { world } from './lightride.js';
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
    float set=progress*.43;
    vec2 d=p-vec2(.085,.3-set);
    float r=length(d), ground=-.5*screen.y/min(screen.x,screen.y);
    float low=smoothstep(.42,-.12,p.y), after=smoothstep(.62,1.,progress);
    float haze=fbm(p*vec2(2.2,8.)+vec2(t*.03,0.));
    vec3 far=mix(vec3(.45,.37,.32),vec3(.8,.62,.46),low)*(.9+.2*haze);
    // Fine dust scatters blue light forwards, so the glow hugs the sun.
    vec3 air=mix(far,vec3(.5,.68,.86),.92*exp(-r*2.7));
    air+=vec3(.5,.72,.95)*(.42*exp(-r*7.)+.3*exp(-r*22.));
    air*=mix(1.,.42,after);
    air+=vec3(.12,.24,.42)*after*exp(-length(p*vec2(1.,2.1)-vec2(.085,-.19))*3.4);
    col=air+vec3(1.,.99,.96)*1.3*(1.-smoothstep(.0135,.0165,r));
    vec3 veil=mix(far,vec3(.5,.62,.74),.55*exp(-abs(p.x-.085)*3.))*mix(.92,.36,after);
    for(int i=0;i<4;i++){
      float k=float(i), f=1.8+k*1.5;
      float line=-.055-k*.034-k*k*.007+(.12-.017*k)*(fbm(vec2(p.x*f+k*7.3,k*3.1))-.5)+.006*fbm(vec2(p.x*42.,k));
      float in1=smoothstep(.0018,-.0018,p.y-line);
      float shade=.8+.35*fbm(vec2(p.x*(12.+k*9.),(line-p.y)*(34.-k*3.)+k));
      vec3 rock=mix(veil,vec3(.27,.165,.115)*mix(1.,.34,after)*shade,.32+.21*k);
      col=mix(col,rock,in1);
    }
    // The plain in front of us, with half-buried stones.
    float h=p.y+.215-.02*fbm(vec2(p.x*5.,2.));
    if(h<0.){
      float z=.1/(-h+.012);
      vec2 g=vec2((p.x-.02)*z*9.,z*9.);
      float sand=fbm(g*.8)*.6+fbm(g*3.7)*.4;
      vec3 soil=vec3(.42,.25,.165)*(.5+.9*sand);
      soil*=.8+.5*smoothstep(.35,.75,fbm(g*vec2(9.,5.)));
      soil=mix(soil,veil*.55,exp(h*17.)*.75);
      col=mix(soil*mix(1.,.36,after),col,smoothstep(-.002,.0,h));
    }
  `,
  titan: `
    float low=smoothstep(.5,-.08,p.y);
    float sun=length(p-vec2(-.16,.17));
    float mist=fbm(p*vec2(1.8,4.6)+vec2(t*.02,t*.006));
    vec3 air=mix(vec3(.42,.235,.07),vec3(.86,.56,.22),low)*(.82+.3*mist);
    // The sun is only a warm smear behind kilometres of haze.
    air+=vec3(1.,.74,.38)*(.36*exp(-sun*5.5)+.22*exp(-sun*2.));
    col=air;
    vec3 veil=vec3(.8,.51,.2)*(.88+.2*mist);
    for(int i=0;i<3;i++){
      float k=float(i);
      float line=.018-.022*k+(.13-.025*k)*(fbm(vec2(p.x*(2.1+k*1.7)+k*5.7+2.,k*2.))-.42)*smoothstep(-.1,.45,abs(p.x+.16)+.12*k);
      col=mix(col,mix(veil,vec3(.13,.07,.028),.26+.27*k),smoothstep(.003,-.003,p.y-line));
    }
    float shore=-.055+.004*fbm(vec2(p.x*9.,1.));
    float h=p.y-shore;
    if(h<0.){
      float z=.09/(-h+.006);
      vec2 g=vec2((p.x+.16)*z*8.,z*8.);
      // Methane under low gravity: slow, smooth swell.
      float swell=fbm(g*vec2(.5,1.4)+vec2(t*.12,t*.32))+.5*fbm(g*vec2(1.6,4.)-vec2(t*.2,-t*.5));
      float tilt=(swell-.72)*min(1.,.25+z*.05);
      float up=clamp(-h*1.1+tilt*.35,0.,.6);
      vec3 mirror=mix(vec3(.86,.56,.22),vec3(.4,.22,.07),smoothstep(0.,.42,up))*.62;
      mirror+=vec3(1.,.72,.36)*exp(-abs(p.x+.16+tilt*.25)*(7.-6.*min(1.,-h*2.)))*(.22+.75*smoothstep(.1,.42,tilt));
      col=mix(vec3(.07,.036,.014),mirror,.42+.58*exp(h*6.));
      vec2 c=floor(g*1.1), u=fract(g*1.1)-.5;
      float beat=t*.55+hash(c)*9., life=fract(beat), who=hash(c+floor(beat));
      float ring=abs(length((u+(vec2(hash(c+4.),hash(c+6.))-.5)*.3)*vec2(1.,1.3))-life*.36);
      col+=vec3(1.,.8,.5)*step(.45,who)*smoothstep(.035,0.,ring)*(1.-life)*.3*exp(h*2.);
      col=mix(col,veil,exp(h*42.)*.6);
    }
    // Drops half a centimetre wide drift down at a walking pace.
    for(int i=0;i<4;i++){
      float k=float(i), s=9.+k*9.;
      vec2 q=vec2(p.x+p.y*.05+k*.37,p.y+t*(.34-.055*k))*vec2(s,s*.42);
      vec2 c=floor(q); q.y+=hash(vec2(c.x,k))*7.; c=floor(q);
      vec2 u=fract(q)-.5; u.x+=(hash(c+k)-.5)*.7;
      float drop=step(.68,hash(c+k*3.))*smoothstep(.035+.012*k,.004,abs(u.x))*smoothstep(-.2,-.14,u.y)*smoothstep(.16,-.13,u.y);
      col+=vec3(1.,.82,.54)*drop*(.34-.06*k);
    }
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
// Voyager 2's closest face-on view, carried along the spot's own rotation.
const darkSpot = `
  float aspect=screen.x/screen.y;
  float tall=(aspect>1.?600.:700.)*(1.-.36*progress);
  vec2 focus=mix(vec2(352.,345.),vec2(345.,335.),progress);
  vec2 q=focus+vec2(p.x,-p.y)*tall;
  vec2 e=(q-vec2(345.,318.))/vec2(243.,138.);
  float r=length(e);
  float spin=exp(-pow(max(0.,r-.55),2.)*3.4)*smoothstep(0.,.5,r);
  vec2 flow=vec2(e.y*243.,-e.x*138.)*spin*.3;
  flow.x-=(20.+16.*sin(q.y*.03))*(1.-spin); // the fastest winds known blow westward
  q+=4.*(vec2(noise(q*.02+t*.2),noise(q*.02+9.-t*.17))-.5);
  float a=fract(t*.1), b=fract(t*.1+.5);
  vec2 full=vec2(700.,852.);
  vec2 qa=(q-flow*(a-.5))/full, qb=(q-flow*(b-.5))/full;
  vec3 ca=texture2D(photo,vec2(qa.x,1.-qa.y)).rgb, cb=texture2D(photo,vec2(qb.x,1.-qb.y)).rgb;
  vec3 c=mix(ca,cb,abs(2.*a-1.));
  // Beyond the frame the photograph dissolves into plain blue haze.
  vec2 rim=smoothstep(vec2(0.),vec2(110.,70.),q)*smoothstep(vec2(0.),vec2(110.,90.),full-q);
  c=mix(vec3(.36,.47,.84),c,rim.x*rim.y);
  float white=smoothstep(.6,.93,c.g);
  float dark=smoothstep(.56,.33,dot(c,vec3(.3,.4,.3)));
  float wisp=fbm(vec2(q.x*.012+t*.05,q.y*.075));
  col=mix(vec3(.11,.31,.8),vec3(.035,.085,.34),dark)*(.5+.8*c.b)*(.86+.3*wisp);
  col+=vec3(.05,.16,.3)*smoothstep(.45,.8,wisp)*(1.-dark);
  col=mix(col,vec3(.86,.95,1.),white*.9);
  col*=1.08-.42*dot(p,p);
`;
// Cassini's polar projection wrapped back onto the globe it came from.
const hexagon = `
  float s=progress*progress*(3.-2.*progress);
  float lean=mix(.5,1.2,s), far=mix(3.3,1.5,s);
  vec3 eye=vec3(0.,-cos(lean),sin(lean))*far;
  vec3 look=normalize(vec3(0.,mix(.34,.0,s),-.06)-eye), side=vec3(1.,0.,0.), up=cross(side,look);
  vec3 ray=normalize(look*1.25+side*p.x+up*p.y);
  const float R=2.92; vec3 c0=vec3(0.,0.,-R);
  vec3 oc=eye-c0; float b0=dot(oc,ray), disc=b0*b0-dot(oc,oc)+R*R;
  if(disc>0.){
    vec3 n=normalize(oc+ray*(-b0-sqrt(disc)));
    float polar=acos(clamp(n.z,-1.,1.))/.349, turn=atan(n.y,n.x);
    float w=.95*exp(-polar*polar*70.)+.3*exp(-polar*polar*5.)+.2*exp(-pow((polar-.78)*9.,2.));
    float a=fract(t*.075), b=fract(t*.075+.5);
    float ta=turn+w*(a-.5)*3., tb=turn+w*(b-.5)*3.;
    float keep=min(polar,.955)*.4935;
    vec2 ua=.5+keep*vec2(cos(ta),sin(ta)), ub=.5+keep*vec2(cos(tb),sin(tb));
    // Step round a stray processing mark in the projection.
    ua.y+=.05*step(length(ua-vec2(.167,.46)),.024); ub.y+=.05*step(length(ub-vec2(.167,.46)),.024);
    vec3 ca=texture2D(photo,ua).rgb, cb=texture2D(photo,ub).rgb;
    vec3 c=mix(ca,cb,abs(2.*a-1.));
    c.g=min(c.g,max(c.r,c.b)*.95);
    float in6=smoothstep(.1,.42,c.b-c.g);
    vec3 gold=vec3(1.,.8,.5)*(.2+.95*c.g+.35*c.r);
    vec3 blue=vec3(.44,.63,.68)*(.16+1.05*c.g+.3*c.r);
    vec3 cap=mix(gold,blue,in6)+vec3(1.,.78,.5)*max(0.,c.r-.42)*.5;
    vec2 round=vec2(cos(turn),sin(turn));
    float lat=polar*4.6+.22*fbm(round*2.4+polar*4.);
    float bands=fbm(vec2(lat*2.3,3.))*.65+fbm(vec2(lat*9.,round.x*1.1+t*.02))*.35;
    vec3 body=mix(vec3(.66,.5,.3),vec3(.98,.83,.57),smoothstep(.25,.75,bands));
    col=mix(cap*1.12,body*.92,smoothstep(.84,.95,polar));
    vec3 sun=normalize(vec3(-.55,.1,.72));
    col*=.1+1.12*pow(max(0.,dot(n,sun)),.8);
    float rim=1.-max(0.,dot(n,-ray));
    col=mix(col,vec3(.95,.8,.55)*max(0.,dot(n,sun)),pow(rim,4.)*.6);
    col=pow(max(col,0.),vec3(1.12));
  }
`;

export function build({ scene, camera, canvas, state, info, item, light }) {
  const id = item.site;
  const record = () => fieldNotes[id] || observations[id][0];
  if (id === 'moon') {
    // The sun stands high, so Earth shows a half phase as it did in 1968.
    const sun = new T.Vector3(0.5, 0.66, 0.56).normalize();
    const earth = world('earth', sun),
      moon = globe(12, 'moon');
    moon.position.set(0, -12.9, -4);
    moon.rotation.x = 1.36;
    earth.group.rotation.set(0.35, 0, -0.5);
    earth.group.scale.setScalar(1.35);
    scene.add(earth.group, moon, stars());
    camera.position.z = 5;
    light.intensity = 5.6;
    moon.material.color.setScalar(0.62);
    light.position.copy(sun).multiplyScalar(100);
    scene.children.find((o) => o.isHemisphereLight).intensity = 0.1;
    return {
      duration: 24,
      record,
      update(p) {
        earth.group.position.set(0.32, -4 + 6.4 * smooth(p, 0, 0.86), -14);
        earth.body.rotation.y = 2.6 + p * 0.5;
        camera.rotation.set(state.pitch, state.yaw, -0.13, 'YXZ');
        info('달 궤도 · 축척 조정', item.title, '달의 지평선 위로 지구가 모습을 드러냅니다.', 'APOLLO 8');
      },
    };
  }
  // [shader, photograph it moves, caption]
  const moving = {
    jupiter: [redSpot, 'PIA00022.webp', '보이저 1호 사진 · 흐름은 연출'],
    neptune: [darkSpot, 'maps/dark-spot.webp', '보이저 2호 사진 · 흐름과 색은 연출'],
    saturn: [hexagon, 'PIA17652.webp', '카시니 사진 · 흐름과 색은 연출'],
  }[id];
  const effect = moving?.[0] || scenes[id] || plume(id === 'enceladus');
  const uniforms = {
    t: { value: 0 },
    progress: { value: 0 },
    screen: { value: new T.Vector2() },
    pan: { value: new T.Vector2() },
  };
  if (moving) {
    const photo = new T.TextureLoader().load('./media/' + moving[1]);
    photo.wrapS = photo.wrapT = T.MirroredRepeatWrapping;
    uniforms.photo = { value: photo };
  }
  const plane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:
        (moving ? 'uniform sampler2D photo;' : '') +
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
        moving?.[2] || '자연 현상 · 연출',
        item.title,
        item.note + ' · 드래그로 시점 이동', Math.round(p * 100) + '%');
    },
  };
}
