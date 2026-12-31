import * as T from 'three';
import { random } from './voyage.js';

// Two eruptions that share nothing but airlessness. On Io, gas and dust fly in
// ballistic arcs and rain back as an umbrella; on Enceladus, ice leaves the
// long fractures at the south pole and hardly falls back at all.

// Few bright stars, many faint ones, on true black.
const night = `
vec3 night(vec2 p){
  vec2 st=p*210., c=floor(st), at=.3+.4*vec2(hash(c+3.),hash(c+9.));
  float pick=hash(c), size=pow(max(0.,(pick-.985)/.015),5.);
  return mix(vec3(.6,.75,1.),vec3(1.,.86,.68),hash(c+5.))*step(.985,pick)*(.035+.9*size)*(1.-smoothstep(.05,.24+.2*size,length(fract(st)-at)));
}`;

// Lengths are in Io radii. The vent is Pele: about 300 km high, and it paints
// a red ring where the arcs land.
const io = {
  photo: 'maps/io.webp',
  code: '펠레 화산 · 분출과 표면의 잔무늬는 연출',
  note: '약 300 km까지 솟은 가스와 먼지가 우산처럼 퍼졌다가 떨어집니다.',
  head: night + `
uniform float mapped;
const float H=.165;
const vec3 SUN=vec3(-.862,.44,-.25);
mat2 spin(float a){ return mat2(cos(a),-sin(a),sin(a),cos(a)); }
// A thrown grain passes any point inside the envelope twice: rising, falling.
// Arcs crowd together at the envelope itself, which draws the bright canopy.
float arcs(vec3 q){
  float far=length(q), z=far-1., r=length(q.xz)/far;
  vec2 round=q.xz/max(length(q.xz),1e-4);
  // Bursts of unequal strength keep the edge ragged instead of glassy.
  vec2 ring=round*smoothstep(0.,.8*H,r);
  float gust=noise(ring*3.1+vec2(t*.05,7.))*.6+noise(ring*9.+vec2(3.,-t*.09))*.4;
  float top=H*(.8+.34*gust);
  float inside=1.-z/top-r*r/(4.*top*top);
  if(inside<=0.||z<0.) return 0.;
  float k=sqrt(inside), sum=0., near=(r*r+z*z)/(H*H);
  for(int i=0;i<2;i++){
    float rise=2.*top*(1.+(i==0?k:-k))/max(r,1e-3), lean=1.5708-atan(rise);
    float flight=r*sqrt(1.+rise*rise)*3.;
    vec2 from=round*lean;
    float thread=noise(from*15.+3.)*.55+noise(from*38.)*.45;
    float puff=noise(vec2(flight*8.-t*.62,dot(from,vec2(5.,8.))))*.55+noise(vec2(flight*23.-t*1.7,dot(from,vec2(-19.,13.))))*.45;
    float spread=i==0?.1/(.035+near):.62/(.35+r/H);
    sum+=smoothstep(.98,.42,lean)*(.05+2.6*thread*thread*thread)*(.15+1.7*puff*puff)*spread;
  }
  return sum*(.075/(k+.13))*smoothstep(0.,.16,inside);
}
// Volcanic pits too small for the map: flat dark floors, some with a pale rim
// of frost. Returns floor and frost.
vec2 pits(vec2 g,float px){
  vec2 sum=vec2(0.); float s=17.;
  for(int o=0;o<3;o++){
    vec2 q=g*s+float(o)*31., c=floor(q);
    float pick=hash(c), r=.04+.15*pow(hash(c+7.),3.);
    vec2 d=q-c-.3-.4*vec2(hash(c+2.),hash(c+4.));
    float a=atan(d.y,d.x), l=length(d*vec2(1.,.8+.5*hash(c+6.)))/r+.22*(noise(vec2(a*2.,pick*90.))-.5), e=px*s/r;
    float on=step(pick,.3*smoothstep(.4,.66,noise(g*6.+float(o)*4.)));
    sum.x=max(sum.x,on*(1.-smoothstep(1.-e,1.+e,l)));
    sum.y=max(sum.y,on*step(.5,hash(c+8.))*exp(-max(0.,l-1.)*1.7)*(1.-smoothstep(1.6,2.2,l)));
    s*=2.3;
  }
  return sum;
}
vec3 sulphur(vec2 g){
  float n=fbm(g*5.), m=fbm(g*17.+4.);
  vec3 c=mix(vec3(.62,.5,.2),vec3(.8,.74,.5),smoothstep(.35,.65,n));
  c=mix(c,vec3(.6,.29,.13),.7*exp(-pow((length(g)-.28)*12.,2.)));
  return c*mix(.2,1.,smoothstep(.27,.36,m));
}
`,
  body: `
    float near=smoothstep(0.,1.,progress);
    float up=mix(.72,.6,near), high=mix(1.78,1.46,near);
    vec3 eye=vec3(0.,cos(up),sin(up))*high;
    eye.xz=spin(mix(-.5,.12,near))*eye.xz;
    vec3 look=normalize(vec3(0.,1.03,0.)-eye), side=normalize(cross(look,vec3(0.,1.,0.)));
    vec3 rise=cross(side,look);
    vec2 at=(p+pan)*vec2(1.)+vec2(-.02,.03);
    vec3 ray=normalize(look*mix(1.35,1.3,near)+side*(at.x-pan.x*1.4)+rise*(at.y-pan.y*1.4));
    col=night(at+vec2(progress*.05,0.));
    float b=dot(eye,ray), gap=b*b-dot(eye,eye)+1., hit=1e4, limb=clamp(gap/max(fwidth(gap),1e-6)+.5,0.,1.);
    vec3 space=col;
    if(gap>0.&&b<0.){
      hit=-b-sqrt(gap);
      vec3 n=eye+ray*hit;
      // Longitude and latitude about Pele, on the Galileo and Voyager map.
      const float tip=-.33;
      vec3 s=vec3(n.x,n.y*sin(tip)-n.z*cos(tip),n.y*cos(tip)+n.z*sin(tip));
      vec2 uv=vec2(.7896+atan(s.x,s.z)/6.28319,.5+asin(clamp(s.y,-1.,1.))/3.14159);
      // The map holds 5 km a dot; frayed edges stand in for what is finer.
      vec2 fray=vec2(fbm(n.xz*95.),fbm(n.xz*95.+9.))-.5;
      uv+=fray*vec2(.0022,.0044);
      vec3 base=mix(sulphur(n.xz),pow(texture2D(photo,uv).rgb,vec3(1.9))*vec3(1.62,1.36,1.02),mapped);
      vec2 g=n.xz;
      float grain=fbm(g*70.), fine=fbm(g*260.);
      base=mix(base,base*base*1.5,.45)*(.78+.42*fine);
      // Sulphur flows and frost end in sharp edges.
      float px=hit*.0012, field=fbm(g*21.+3.+fray*1.4)+.2*(fine-.5);
      base*=mix(vec3(1.),vec3(.7,.64,.5),smoothstep(.56,.62,field)*(.55+.45*grain));
      base=mix(base,vec3(.86,.83,.66),.55*grain*smoothstep(.4,.33,field));
      vec2 pit=pits(g,px);
      base=mix(base,vec3(.9,.84,.62),pit.y*.2); base=mix(base,vec3(.045,.035,.03),pit.x*.82);
      base=mix(vec3(dot(base,vec3(.4,.5,.1))),base,.86);
      vec2 e=vec2(.0025,0.);
      vec2 slope=vec2(fbm((g+e)*90.)-fbm((g-e)*90.),fbm((g+e.yx)*90.)-fbm((g-e.yx)*90.));
      vec3 m=normalize(n-vec3(slope.x,0.,slope.y)*.2);
      float sun=dot(n,SUN), day=max(0.,dot(m,SUN))*smoothstep(-.03,.09,sun);
      col=base*(day*2.5+.006);
      // The umbrella dims the ground beneath it a little.
      col*=1.-.24*exp(-dot(g,g)*22.);
      float dark=smoothstep(.17,.05,dot(base,vec3(.34,.5,.16)));
      col+=vec3(1.,.21,.025)*dark*smoothstep(.16,-.08,sun)*(.25+.75*noise(g*90.+t*.2))*.7;
      // Lava lake at the vent, broken by cooled crust.
      float pool=smoothstep(.017,.006,length(g*vec2(.62,1.))+.012*(fine-.5));
      float crack=smoothstep(.1,.0,abs(noise(g*260.+t*.04)-.5));
      col+=vec3(1.,.3,.045)*pool*(.1+1.5*crack)+vec3(1.,.2,.03)*.1*exp(-length(g)*70.);
      col=mix(space,col,limb);
    }
    // Walk through the air only where the umbrella stands.
    vec3 mid=vec3(0.,1.02,0.), to=eye-mid;
    float mb=dot(to,ray), mg=mb*mb-dot(to,to)+4.6*H*H;
    if(mg>0.){
      float from=max(0.,-mb-sqrt(mg)), end=min(hit,-mb+sqrt(mg)), stride=(end-from)/46., sum=0., warm=0.;
      float walk=from+stride*hash(gl_FragCoord.xy);
      for(int i=0;i<46;i++){
        vec3 q=eye+ray*walk;
        float d=arcs(q)*stride;
        sum+=d*smoothstep(-.12,.1,dot(q,SUN)); warm+=d*exp(-(length(q)-1.)*42.);
        walk+=stride;
      }
      float veil=1.-exp(-sum*34.);
      vec3 dust=mix(vec3(.42,.56,.9),vec3(1.,.95,.84),smoothstep(.05,.75,veil));
      col=mix(col,vec3(0.),smoothstep(0.,.025,veil)*(1.-limb)); // no star shines through
      col=col*(1.-veil*.6)+dust*veil*1.05+vec3(1.,.36,.09)*(1.-exp(-warm*3.2))*.32;
    }
    col=pow(1.-exp(-col*1.5),vec3(.4545));
  `,
};

// Lengths are in Enceladus radii, with the south pole at the top.
const enceladus = {
  code: '남극의 갈라진 틈 · 지형과 분출은 연출',
  steps: [
    [0, '나란한 틈에서 얼음 알갱이가 솟습니다. 지평선의 토성은 실제로 보일 크기입니다.'],
    [0.5, '기둥 사이로 떠올라 우주로 물러납니다.'],
    [0.78, '해를 마주 보면 얼음 기둥이 역광에 빛납니다. 카시니도 이런 방향에서 분출을 또렷이 찍었습니다.'],
  ],
  head: night + `
const vec3 SUN=vec3(-.712,.281,-.643);
const vec2 ALONG=vec2(.45,-.893), ACROSS=vec2(.893,.45);
float lane(vec2 q,float k){
  float a=dot(q,ALONG);
  return dot(q,ACROSS)-(k-1.5)*.125+.02*sin(a*9.+k*2.1)+.007*sin(a*31.+k*4.);
}
float reach(vec2 q,float k){ return smoothstep(.36,.24,abs(dot(q,ALONG)-.03*k)); }
// What is finer than a pixel fades out, so distant ice never breaks into dots.
float seen(float size,float px){ return 1.-smoothstep(.22,.6,px/size); }
// Folds run beside a fracture and die out a few kilometres away from it.
float folds(vec2 q,float k,float s,float px){
  float a=dot(q,ALONG), wave=.0035*noise(vec2(a*26.,k*5.))+.0016*noise(vec2(a*80.,k*9.+s*60.));
  float n=1.-abs(2.*noise(vec2((s+wave)*230.,a*17.+k*7.))-1.), m=1.-abs(2.*noise(vec2((s+wave)*520.+9.,a*44.))-1.);
  return mix(.45,n*n,seen(.0043,px))*.7+mix(.45,m*m,seen(.0019,px))*.3;
}
// Snow buries everything else: long swells and a few half-sunken blocks.
float snow(vec2 q,float px){
  float h=noise(q*8.)*.0052+noise(q*19.+4.)*.0017*seen(.05,px)+noise(q*vec2(47.,61.)+7.)*.00042*seen(.02,px);
  h+=noise(q*vec2(170.,230.))*.00011*seen(.005,px)+noise(q*mat2(1.,.6,-.6,1.)*430.)*.00005*seen(.002,px);
  float keep=seen(.0022,px);
  if(keep>0.){
    vec2 g=q*210., c=floor(g); float pick=hash(c+2.);
    if(pick>.9+.07*noise(q*13.)){
      float r=.06+.2*pow(hash(c+4.),3.); vec2 d=g-c-.3-.4*vec2(hash(c+6.),hash(c+8.));
      d+=.35*r*(vec2(noise(g*9.),noise(g*9.+5.))-.5);
      h+=keep*r*.0021*smoothstep(1.,.3,length(d)/r);
    }
  }
  return h;
}
float land(vec2 q,float px){
  float h=snow(q,px);
  for(int i=0;i<4;i++){
    float k=float(i), s=abs(lane(q,k)), on=reach(q,k);
    if(s>.05||on<=0.) continue;
    float wide=max(.0036,px*2.6), thin=.0036/wide, near=exp(-pow(s/.019,2.));
    h+=on*(near*(.0013+.0024*folds(q,k,s,px))-.0068*thin*thin*exp(-pow(s/wide,2.)));
  }
  return h;
}
// The broad shape alone meets the ray. Walls steeper than the line of sight
// would tear into dots there; light and shadow draw those instead.
float mass(vec2 q){
  float h=noise(q*8.)*.0052+noise(q*19.+4.)*.0017;
  for(int i=0;i<4;i++){ float k=float(i), s=lane(q,k)/.019; h+=reach(q,k)*.0022*exp(-s*s); }
  return h;
}
vec2 vent(float i){
  float k=mod(i,4.), a=(hash(vec2(i,3.))-.5)*.58+.03*k;
  vec2 q=ALONG*a;
  return q-ACROSS*lane(q,k);
}
`,
  body: `
    float near=smoothstep(0.,.62,progress), leave=smoothstep(.42,1.,progress);
    vec3 eye=normalize(vec3(mix(-.03,.035,near),1.,mix(.36,.2,near)))*mix(1.085,1.045,near);
    // Then up between the jets and back, until the whole moon hangs below them.
    float back=mix(.2,1.16,leave*leave), away1=1.045*pow(2.75,smoothstep(0.,1.,leave));
    if(leave>0.) eye=vec3(.035*(1.-leave)+.12*leave,cos(back),sin(back))*away1;
    float turn=-pan.x*1.5+mix(.02,-.05,near), nod=mix(-.2,-.1,near)-pan.y*1.4;
    vec3 look=vec3(sin(turn)*cos(nod),sin(nod),-cos(turn)*cos(nod));
    vec3 pole=normalize(vec3(.12,1.,0.)-eye);
    pole=normalize(pole-pan.x*1.5*cross(pole,vec3(0.,1.,0.))-vec3(0.,pan.y*1.4,0.));
    look=normalize(mix(look,pole,smoothstep(.25,.9,leave)));
    vec3 side=normalize(cross(look,vec3(0.,1.,0.))), rise=cross(side,look);
    vec2 at=p+pan;
    vec3 ray=normalize(look*1.02+side*at.x+rise*at.y);
    col=night(vec2(atan(ray.x,-ray.z),ray.y)*1.1);
    // Saturn never leaves this horizon: 29 degrees wide, its rings edge-on.
    vec3 giant=vec3(.342,0.,-.94)*3.95;
    float gb=dot(giant,ray), gg=gb*gb-dot(giant,giant)+1.;
    float ringed=length(vec2(ray.x,ray.z)/length(ray.xz)*3.95-giant.xz);
    float line=smoothstep(.0022,.0004,abs(ray.y))*1.4*smoothstep(2.27,2.2,ringed)*smoothstep(1.1,1.3,ringed);
    if(gg>0.){
      vec3 n=ray*(gb-sqrt(gg))-giant;
      float sun=dot(n,SUN), band=noise(vec2(n.y*15.,2.))*.6+noise(vec2(n.y*43.,8.))*.4;
      vec3 gold=mix(vec3(.6,.43,.24),vec3(.88,.72,.48),band);
      vec3 disc=gold*(.42*smoothstep(-.03,1.,sun)+.0006);
      disc*=1.-.75*smoothstep(.03,.0,abs(n.y-.12))*step(0.,sun);
      col=mix(col,disc,clamp(gg/max(fwidth(gg),1e-6),0.,1.));
    }
    col+=vec3(.5,.44,.35)*line*.45;
    float b=dot(eye,ray), hit=1e4, h=.004;
    float gap=b*b-dot(eye,eye)+(1.+h)*(1.+h), limb=clamp(gap/max(fwidth(gap),1e-6)+.5,0.,1.);
    if(limb>0.&&b<0.){
      vec3 space=col, q=eye; float px=0.;
      for(int i=0;i<4;i++){
        gap=max(0.,b*b-dot(eye,eye)+(1.+h)*(1.+h));
        hit=-b-sqrt(gap); q=eye+ray*hit; px=hit*.0014/max(.07,-dot(ray,normalize(q)));
        h=mix(h,mass(q.xz),.8);
      }
      vec2 g=q.xz;
      float e=max(.0004,px*.6), l0=land(g,px);
      vec2 slope=vec2(land(g+vec2(e,0.),px)-l0,land(g+vec2(0.,e),px)-l0)/e;
      vec2 grit=g*mat2(1.,.5,-.5,1.)*1300.;
      slope+=(vec2(noise(grit)+noise(grit*2.3),noise(grit+9.)+noise(grit*2.3+9.))-1.)*.06*seen(.0008,px);
      vec3 up=normalize(q), n=normalize(up-vec3(slope.x,0.,slope.y));
      float shade=1.;
      for(int i=1;i<9;i++){
        float s=float(i)*float(i)*.0006;
        shade=min(shade,1.-smoothstep(0.,.0011+px*.5,land(g+SUN.xz*s,px)-l0-s*max(.02,dot(up,SUN))));
      }
      shade=mix(shade,1.,smoothstep(.002,.009,px));
      float open=9.;
      for(int i=0;i<4;i++) open=min(open,abs(lane(g,float(i)))+.1*(1.-reach(g,float(i))));
      // Coarse fresh ice near the fractures is bluer than the snow between them.
      vec3 ice=mix(vec3(.93,.96,1.),vec3(.5,.78,.88),exp(-open*95.));
      ice*=.93+.07*noise(g*31.);
      float day=max(0.,dot(n,SUN))*shade;
      vec3 sheen=vec3(.8,.9,1.)*pow(max(0.,dot(n,normalize(SUN-ray))),26.)*.16*shade;
      // Saturn's own light keeps the shadows from going black.
      col=ice*(day*vec3(1.9,1.82,1.74)+vec3(.03,.045,.075)*(1.-.72*leave)*(.6+.4*dot(n,normalize(vec3(.34,.5,-.9)))))+sheen;
      float wide=max(.0032,px*1.2);
      col*=1.-.82*(.0032/wide)*exp(-pow(open/wide,2.));
      col=mix(space,col,limb);
    }
    // Every jet is a thin cone. Its light is summed where the ray passes nearest.
    float jets=0., mist=0.;
    for(int i=0;i<44;i++){
      float k=float(i);
      vec2 foot=vent(k);
      vec3 base=normalize(vec3(foot.x,sqrt(1.-dot(foot,foot)),foot.y));
      vec3 axis=normalize(base+.36*(vec3(hash(vec2(k,11.)),.5,hash(vec2(k,17.)))-.5));
      vec3 w=eye-base; float c=dot(ray,axis), rw=dot(ray,w), aw=dot(axis,w), den=max(.02,1.-c*c);
      float away=(c*aw-rw)/den, tall=(aw-c*rw)/den;
      if(away<0.||away>hit+.012||tall<-.003) continue;
      vec3 miss=w+ray*away-axis*tall;
      float off=length(miss), across=dot(miss,normalize(cross(ray,axis)));
      float power=hash(vec2(k,23.)); power=.1+power*power*power*1.1;
      power*=smoothstep(.03,.26,away); // the nearest would only be a white wall
      power*=.8+.2*sin(t*(.3+.4*hash(vec2(k,5.)))+k);
      // Threads fan out from the vent and drift; the edge frays with height.
      float fan=across/(.004+tall*.1);
      float sway=noise(vec2(tall*15.-t*.5,k*3.))-.5;
      float wide=max(.0016+tall*.05,away*.0011), loose=.012+tall*.3;
      float thread=noise(vec2(fan*5.+sway*2.+k*9.,tall*7.-t*.35)), puff=noise(vec2(fan*11.-k*5.,tall*46.-t*1.9));
      float flow=.12+1.9*thread*thread+.8*puff*puff*thread;
      float edge=across+sway*wide*.7;
      jets+=power*flow*exp(-(off*off-across*across+edge*edge)/(wide*wide))*exp(-tall*8.)*.0115/(wide+.0022);
      mist+=power*exp(-off*off/(loose*loose))*exp(-tall*4.5)*.003/(loose+.012);
    }
    float ahead=max(0.,dot(ray,SUN)), glow=(.7+1.2*ahead*ahead*ahead)*(1.+1.3*leave);
    float veil=1.-exp(-(jets*.62+mist*.09)*glow);
    float stars=smoothstep(0.,.05,veil)*step(1e3,hit)*step(gg,0.);
    col=mix(col*(1.-stars),mix(vec3(.3,.5,.95),vec3(.96,.985,1.),smoothstep(.02,.6,veil)),veil);
    col=pow(1.-exp(-col*1.65),vec3(.4545));
  `,
};

export const plumes = { io, enceladus };

// Voyager 2's closest face-on view, carried along the spot's own rotation. Then
// down over its bright edge and in among the clouds, which are imagined.
export const storm = {
  steps: [
    [0, '보이저 2호 사진 · 흐름과 색은 연출', '지구만 한 폭풍, 대흑점입니다. 둘레의 흰 구름은 메테인 얼음으로 이뤄져 있습니다.'],
    [0.42, '보이저 2호 사진 · 흐름과 색은 연출', '폭풍 가장자리의 흰 구름으로 내려갑니다.'],
    [0.58, '구름 속은 상상으로 그린 연출', '구름 사이로 들어왔습니다. 여기까지 와 본 탐사선은 없습니다.'],
    [0.86, '구름 속은 상상으로 그린 연출', '깊어질수록 햇빛이 줄어 푸른 어둠만 남습니다.'],
  ],
  head: `
uniform sampler2D grain;
// Two slices of one random picture make noise in three directions.
float noise3(vec3 q){
  vec3 i=floor(q), f=fract(q); f=f*f*(3.-2.*f);
  vec2 rg=textureLod(grain,(i.xy+vec2(37.,17.)*i.z+f.xy+.5)/256.,0.).rg;
  return mix(rg.r,rg.g,f.z);
}
// The gap between the clouds wanders; we keep to its middle.
vec2 gap(float z){ return vec2(1.1*sin(z*.21)+.5*sin(z*.47+1.),.32*sin(z*.33+2.)); }
float cloud(vec3 q,float fine){
  vec2 off=q.xy-gap(q.z);
  float walls=abs(off.x)*.36-.52, floor1=(-off.y-.7)*.55, roof=(off.y-1.5)*.45;
  // Drawn out along the wind.
  vec3 s=q*vec3(1.05,1.35,.72)+vec3(0.,0.,t*.04);
  float n=noise3(s)*.5+noise3(s*2.13+3.)*.26;
  if(fine>0.) n+=(noise3(s*4.4+vec3(0.,t*.1,7.))-.5)*.17*fine+(noise3(s*9.7)-.5)*.1*fine*fine+(noise3(s*21.)-.5)*.05*pow(fine,6.);
  float big=max(max(walls,floor1),roof-.1);
  return (n-.5)*5.2+min(big,.4)*3.; // below nothing it tells how near the cloud is
}
vec3 inside(vec2 p,float dive){
  float z0=dive*15.+t*.34; vec2 c=gap(z0), next=gap(z0+2.2);
  vec3 eye=vec3(c.x,c.y+.16-.3*dive,z0);
  vec3 look=normalize(vec3((next.x-c.x)*.55,(next.y-c.y)*.4-.05-.12*dive,2.2)), side=normalize(vec3(look.z,0.,-look.x)), up=cross(look,side);
  float bank=-(next.x-c.x)*.16; p=mat2(cos(bank),-sin(bank),sin(bank),cos(bank))*p;
  vec3 ray=normalize(look*1.05+side*p.x+up*p.y);
  float dim=mix(1.,.42,smoothstep(.45,1.,dive));
  const vec3 SUN=vec3(.36,.78,.51);
  // Clear hydrogen and methane: pale towards the Sun above, blue-black below.
  float high=ray.y*.5+.5, sunward=max(0.,dot(ray,SUN));
  vec3 air=mix(vec3(.004,.016,.075),vec3(.04,.2,.72),smoothstep(.28,.82,high));
  air+=vec3(.3,.55,.72)*pow(sunward,5.)*.5;
  vec3 sum=vec3(0.); float through=1., far=.12+.07*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
  for(int i=0;i<60;i++){
    vec3 q=eye+ray*far;
    float raw=cloud(q,smoothstep(9.,1.2,far));
    // Short steps at an edge and long ones through clear air; far edges soften,
    // so that no step can jump over one and leave a speck.
    float stride=(.06+far*.045)*mix(1.9,.72,smoothstep(-.9,.05,raw)), d=clamp(raw/(1.+far*.13),0.,1.);
    if(d>.01){
      float thick=max(0.,min(1.,cloud(q+SUN*.34,0.)))*1.35+max(0.,min(1.,cloud(q+SUN*.95,0.)))*.9;
      float lit=exp(-thick*1.25), height=clamp(.5+(q.y-c.y)*.45,0.,1.);
      vec3 body=mix(vec3(.004,.02,.13),vec3(.05,.22,.72),height)+vec3(.78,.92,1.)*lit*lit*(.18+1.05*height);
      body=mix(body,air,1.-exp(-far*.13));
      float a=1.-exp(-d*stride*7.);
      sum+=through*a*body; through*=1.-a;
      if(through<.02) break;
    }
    far+=stride;
  }
  sum+=air*through;
  // Ice crystals close by streak past.
  for(int i=0;i<2;i++){
    float k=float(i); vec2 v=p-vec2(0.,.02); float ang=atan(v.y,v.x)*(26.+k*17.), id=floor(ang);
    float run=fract(hash(vec2(id,k))+t*(.32+.2*hash(vec2(id,9.)))), r=length(v);
    sum+=vec3(.6,.8,1.)*step(.72,hash(vec2(id,k+4.)))*smoothstep(.5,.2,abs(fract(ang)-.5))*exp(-pow((r-run*1.25)/(.012+.06*run),2.))*run*.16;
  }
  sum*=mix(vec3(1.),vec3(.45,.72,1.15),smoothstep(.5,1.,dive)); // red light is the first to go
  return pow(1.-exp(-sum*dim*2.),vec3(.8));
}
`,
  body: `
  float plunge=smoothstep(.36,.66,progress), enter=smoothstep(.5,.62,progress);
  if(enter<1.){
    float aspect=screen.x/screen.y;
    float tall=(aspect>1.?600.:700.)*(1.-.24*smoothstep(0.,.4,progress))*exp(-2.1*plunge*plunge);
    vec2 focus=mix(mix(vec2(352.,345.),vec2(345.,335.),progress),vec2(250.,452.),smoothstep(.34,.56,progress));
    tall=mix(tall,frame.z,match); focus=mix(focus,frame.xy,match);
    vec2 q=focus+vec2(p.x,-p.y)*tall;
    vec2 e=(q-vec2(345.,318.))/vec2(243.,138.);
    float r=length(e);
    float spin=exp(-pow(max(0.,r-.55),2.)*3.4)*smoothstep(0.,.5,r);
    vec2 flow=vec2(e.y*243.,-e.x*138.)*spin*.3;
    flow.x-=(20.+16.*sin(q.y*.03))*(1.-spin); // the fastest winds known blow westward
    flow*=1.-match;
    q+=4.*(1.-match)*(vec2(noise(q*.02+t*.2),noise(q*.02+9.-t*.17))-.5);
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
    // Close to it, the photograph's few pixels give way to drawn filaments.
    float strands=fbm(vec2(q.x*.05+q.y*.03-t*.1,q.y*.19-q.x*.05));
    white*=mix(1.,.45+1.1*strands,plunge);
    col=mix(col,vec3(.86,.95,1.),white*.9);
    col*=1.08-.42*dot(p,p)*(1.-match);
    // The nearest bank swallows the view before the next one opens.
    float bank=fbm(p*vec2(1.6,3.)*(1.4-plunge*.8)+vec2(t*.1,progress*7.));
    col=mix(col,vec3(.62,.8,.95)*(.62+.5*bank),smoothstep(.0,.55,smoothstep(.42,.58,progress)*1.35-(1.-bank)*.55));
  }
  if(enter>0.){
    float dive=smoothstep(.5,1.,progress);
    vec3 deep=inside(p,dive);
    float veil=fbm(p*vec2(2.1,3.4)+vec2(-t*.12,progress*9.));
    col=mix(col,deep,smoothstep(0.,.6,enter*1.5-(1.-veil)*.5));
  }
`,
};
/** Random picture behind noise3: green repeats red one slice further on. */
export function grain() {
  const n = 256, rng = random(77), red = Array.from({ length: n * n }, () => Math.floor(rng() * 256)), data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) data.set([red[y * n + x], red[((y + 17) % n) * n + ((x + 37) % n)], 0, 255], (y * n + x) * 4);
  const map = new T.DataTexture(data, n, n);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
