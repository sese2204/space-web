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
  note: '나란한 틈에서 얼음 알갱이가 솟습니다. 지평선의 토성은 실제로 보일 크기입니다.',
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
    float near=smoothstep(0.,1.,progress);
    vec3 eye=normalize(vec3(mix(-.03,.035,near),1.,mix(.36,.2,near)))*mix(1.085,1.045,near);
    float turn=-pan.x*1.5+mix(.02,-.05,near), nod=mix(-.2,-.1,near)-pan.y*1.4;
    vec3 look=vec3(sin(turn)*cos(nod),sin(nod),-cos(turn)*cos(nod));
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
      col=ice*(day*vec3(1.9,1.82,1.74)+vec3(.03,.045,.075)*(.6+.4*dot(n,normalize(vec3(.34,.5,-.9)))))+sheen;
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
      float wide=.0016+tall*.05, loose=.012+tall*.3;
      float thread=noise(vec2(fan*5.+sway*2.+k*9.,tall*7.-t*.35)), puff=noise(vec2(fan*11.-k*5.,tall*46.-t*1.9));
      float flow=.12+1.9*thread*thread+.8*puff*puff*thread;
      float edge=across+sway*wide*.7;
      jets+=power*flow*exp(-(off*off-across*across+edge*edge)/(wide*wide))*exp(-tall*8.)*.0115/(wide+.0022);
      mist+=power*exp(-off*off/(loose*loose))*exp(-tall*4.5)*.003/(loose+.012);
    }
    float ahead=max(0.,dot(ray,SUN)), glow=.7+1.2*ahead*ahead*ahead;
    float veil=1.-exp(-(jets*.62+mist*.09)*glow);
    float stars=smoothstep(0.,.05,veil)*step(1e3,hit)*step(gg,0.);
    col=mix(col*(1.-stars),mix(vec3(.3,.5,.95),vec3(.96,.985,1.),smoothstep(.02,.6,veil)),veil);
    col=pow(1.-exp(-col*1.65),vec3(.4545));
  `,
};

export const plumes = { io, enceladus };
