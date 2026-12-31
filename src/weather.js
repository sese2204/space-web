import * as T from 'three';
import { stars, clamp, smooth, random } from './voyage.js';
import { turnTo, world } from './lightride.js';
import { LIGHTS_GLSL, cityMaps } from './dusk.js';
import { observations } from './observations.js';
import { fieldNotes } from './field-notes.js';
import { grain, plumes, storm } from './plume.js';

const common = `
uniform vec2 screen, pan;
uniform float t, progress, match; // match: 1 stands where the photograph was taken
uniform vec3 frame;  // the photograph's pixel in the middle, and how many span the view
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
vec2 fold(vec2 q,vec2 lo,vec2 hi){ return hi-abs(hi-lo-abs(q-lo)); }
`;
// PIA19400, in its own pixels: where the sun is, and the two skylines under it
// every 50 pixels. `low` is the height, and `scale` the size, they take here.
const floats = (list) => list.map((n) => n.toFixed(1)).join();
const SUNSET = {
  at: 0.72, low: (0.3 - 0.43 * 0.72).toFixed(5), scale: 0.00099, sun: ['463.6', '636.1'],
  far: floats([684, 689, 694, 699, 695, 689, 689, 684, 676, 665, 655, 645, 634, 624, 616, 615, 619, 614, 609, 611, 617, 622, 624, 618, 605, 591, 581, 583]),
  brow: floats([775, 781, 786, 792, 799, 806, 812, 819, 826, 833, 841, 849, 855, 859, 864, 868, 870, 870, 869, 866, 865, 864, 864, 862, 860, 858, 858, 861]),
};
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
  mars: `
    const float FAR[28]=float[28](${SUNSET.far}), BROW[28]=float[28](${SUNSET.brow});
    p=mix(p,vec2(.085,${SUNSET.low})+(vec2(frame.x,-frame.y)-vec2(${SUNSET.sun[0]},-${SUNSET.sun[1]})+p*frame.z)*${SUNSET.scale},match);
    float set=progress*.43;
    vec2 d=p-vec2(.085,.3-set);
    float r=length(d), ground=-.5*screen.y/min(screen.x,screen.y);
    float low=smoothstep(.42,-.12,p.y), after=smoothstep(.62,1.,progress);
    float haze=fbm(p*vec2(2.2,8.)+vec2(t*.03,0.));
    vec3 far=mix(vec3(.43,.38,.345),vec3(.73,.6,.48),low)*(.9+.2*haze);
    // Fine dust scatters blue light forwards, so the glow hugs the sun.
    vec3 air=mix(far,vec3(.5,.68,.86),.92*exp(-r*2.7));
    air+=vec3(.5,.72,.95)*(.42*exp(-r*7.)+.3*exp(-r*22.));
    air*=mix(1.,.42,after);
    air+=vec3(.12,.24,.42)*after*exp(-length(p*vec2(1.,2.1)-vec2(.085,-.19))*3.4);
    col=air+vec3(1.,.99,.96)*1.3*(1.-smoothstep(.0135,.0165,r));
    vec3 veil=mix(far,vec3(.5,.62,.74),.55*exp(-abs(p.x-.085)*3.))*mix(.92,.36,after);
    // Both skylines are read off Curiosity's own photograph; past its edges
    // they carry on as low hills.
    vec2 at=vec2(${SUNSET.sun[0]},0.)+(p-vec2(.085,${SUNSET.low}))/${SUNSET.scale}*vec2(1.,-1.);
    float row=clamp(at.x/50.,0.,26.999), past=max(0.,abs(at.x-672.)-672.)*${SUNSET.scale};
    int i=int(row); float k=smoothstep(0.,1.,fract(row));
    float rough=fbm(vec2(p.x*60.,3.))-.49, roll=(fbm(vec2(p.x*3.7,8.))-.49)*min(1.,past*4.);
    float line=${SUNSET.low}-(mix(FAR[i],FAR[i+1],k)-${SUNSET.sun[1]})*${SUNSET.scale}+.004*rough+.09*roll;
    float brow=${SUNSET.low}-(mix(BROW[i],BROW[i+1],k)-${SUNSET.sun[1]})*${SUNSET.scale}+.003*rough-.05*roll;
    float deep=clamp((line-p.y)/max(.02,line-brow),0.,1.);
    float shade=.84+.32*fbm(vec2(p.x*13.+(line-p.y)*8.,(line-p.y)*31.));
    vec3 rock=mix(veil,vec3(.27,.175,.125)*mix(1.,.34,after)*shade,.36+.42*deep);
    col=mix(col,rock,smoothstep(.0018,-.0018,p.y-line));
    // The slope we stand on, with half-buried stones.
    float h=p.y-brow;
    if(h<0.){
      float z=.1/(-h+.012);
      vec2 g=vec2((p.x-.02)*z*9.,z*9.);
      float sand=fbm(g*.8)*.6+fbm(g*3.7)*.4;
      vec3 soil=vec3(.36,.22,.15)*(.42+.85*sand);
      soil*=.8+.5*smoothstep(.35,.75,fbm(g*vec2(9.,5.)));
      soil=mix(soil,veil*.42,exp(h*17.)*.6);
      col=mix(soil*mix(.82,.3,after),col,smoothstep(-.002,.0,h));
    }
  `,
};

// Over Europe at night, looking north from a station's height. Lengths are in
// Earth radii; the ground is the night-lights map under faint moonlight.
const aurora = {
  photo: 'maps/earth.webp',
  code: '위성 야간 지도 · 오로라와 경로는 연출',
  note: '초록빛은 약 100 km 위, 붉은빛은 그보다 높은 곳에서 산소가 냅니다.',
  head: `
uniform float mapped;
vec3 spot(float lat,float lon){ return vec3(cos(lat)*sin(lon),sin(lat),cos(lat)*cos(lon)); }
vec2 chart(vec3 n){ return vec2(.5+atan(n.x,n.z)/6.28319,.5+asin(clamp(n.y,-1.,1.))/3.14159); }
// Curtains hang along bent lines around the magnetic pole. Bending the ground
// before measuring lets one line fold back over itself.
float curtains(vec3 n,float blur){
  const vec3 POLE=vec3(-.1536,.9869,.0478), EAST=normalize(cross(vec3(0.,0.,1.),POLE)), NEAR=cross(POLE,EAST);
  float down=acos(clamp(dot(n,POLE),-1.,1.));
  vec2 q=vec2(atan(dot(n,EAST),dot(n,NEAR))*.52,down);
  vec2 slow=vec2(t*.018,-t*.013);
  vec2 bend=vec2(noise(q*vec2(9.,13.)+slow),noise(q*vec2(8.,11.)+slow.yx+5.))-.5;
  vec2 curl=vec2(noise(q*vec2(27.,34.)-slow*2.),noise(q*vec2(31.,30.)+slow*2.+9.))-.5;
  vec2 w=q+bend*vec2(.15,.13)+curl*vec2(.055,.04);
  float ray=noise(vec2(w.x*330.+t*.22,q.y*8.))*.6+noise(vec2(w.x*820.-t*.35,3.))*.4;
  // Seen edge-on, one step of the sum crosses several rays: so they are softened.
  ray=mix(ray,.5,smoothstep(.003,.02,blur)*.8);
  float sum=0.;
  for(int i=0;i<3;i++){
    float k=float(i), off=w.y-(.6-.066*k), live=smoothstep(.27,.6,noise(vec2(q.x*7.+k*9.+t*.02,k*4.)));
    // Sharp towards the equator, trailing off towards the pole.
    float wide=off>0.?.0026:.007+.004*k;
    float soft=sqrt(wide*wide+blur*blur*.5);
    sum+=(1.-.24*k)*live*wide/soft*exp(-off*off/(soft*soft));
  }
  return sum*(.1+2.1*ray*ray*ray+.5*ray);
}
${LIGHTS_GLSL}
`,
  body: `
    float up1=smoothstep(0.,1.,progress), rise=smoothstep(.45,1.,progress);
    float lat=mix(.79,.86,up1), lon=mix(.06,.2,up1), high=1.068;
    vec3 over=spot(lat,lon), north=normalize(vec3(0.,1.,0.)-over*over.y), east=cross(north,over);
    float turn=-pan.x*1.5+mix(.12,.5,up1), nod=-.29-pan.y*1.4;
    vec3 level=north*cos(turn)+east*sin(turn), look=level*cos(nod)+over*sin(nod);
    vec3 side=normalize(cross(look,over)), rise1=cross(side,look), eye=over*high;
    vec2 at=p+pan;
    vec3 ray=normalize(look*(screen.y>screen.x?1.4:1.05)+side*at.x+rise1*at.y);
    // The Sun comes up in the north-east, far behind the curved edge.
    vec3 flat1=north*cos(.98)+east*sin(.98);
    float below=mix(-.62,-.335,rise); vec3 sun=flat1*cos(below)+over*sin(below);
    vec2 dome=vec2(atan(dot(ray,side),dot(ray,level)),dot(ray,over))*1.3;
    vec2 cell=dome*190., id=floor(cell); float pick=hash(id), big=pow(max(0.,(pick-.978)/.022),6.);
    col=mix(vec3(.65,.78,1.),vec3(1.,.87,.7),hash(id+5.))*step(.978,pick)*(.05+big)*(1.-smoothstep(.04,.2+.2*big,length(fract(cell)-.3-.4*vec2(hash(id+3.),hash(id+9.)))));
    float b=dot(eye,ray), miss=high*high-b*b, gap=1.-miss, hit=1e4, limb=clamp(gap/max(fwidth(gap),1e-6)+.5,0.,1.);
    float tall=(b<0.?sqrt(max(0.,miss)):high+.5*b*b)-1., ahead=max(0.,dot(normalize(ray-over*dot(ray,over)),flat1));
    // Dawn lies in thin layers over the edge: orange low, blue above.
    float dawn=smoothstep(.2,1.,rise)*(.06+pow(ahead,9.));
    float skin=max(0.,tall);
    vec3 glow=vec3(1.,.4,.1)*exp(-skin*230.)*1.5+vec3(.75,.75,.6)*exp(-pow((skin-.0065)*260.,2.))*.5+vec3(.16,.42,1.)*exp(-skin*75.)*.9;
    vec3 rim=glow*dawn*1.8+vec3(.05,.14,.3)*exp(-skin*120.)*.22;
    // Airglow: a hairline of green about 95 km up, all round the planet.
    rim+=vec3(.2,.5,.16)*exp(-pow((tall-.0149)/.0016,2.))*.13;
    col=col*(1.-exp(-skin*90.))*(1.-min(1.,dawn*exp(-skin*60.)*2.))+rim;
    col+=vec3(1.,.93,.8)*(3.*smoothstep(.9999,.99997,dot(ray,sun))+.5*exp(-acos(clamp(dot(ray,sun),-1.,1.))*26.)*rise)*smoothstep(-.0005,.002,tall)*step(.001,rise);
    vec3 space=col;
    if(limb>0.&&b<0.){
      hit=-b-sqrt(max(0.,gap));
      vec3 n=normalize(eye+ray*hit); vec2 uv=chart(n);
      float slant=max(.05,-dot(ray,n)), px=hit/(1.05*min(screen.x,screen.y)*sqrt(slant));
      vec3 land=texture2D(photo,uv).rgb*mapped; land*=land;
      float cloud=smoothstep(.5,.74,fbm(uv*vec2(46.,34.)+vec2(t*.004,2.)))*.75;
      vec3 ground=mix(vec3(.0035,.007,.016),vec3(.02,.03,.045),smoothstep(.0,.22,land.r+land.g*.5))+land*vec3(.03,.045,.075);
      ground=mix(ground,vec3(.03,.042,.065),cloud);
      // The picture is mixed as it is shown, so linear light is encoded first.
      vec3 city=cityLights(uv,degrees(px))*2.4; float glare=max(city.r,1e-5);
      ground=mix(ground,vec3(0.),.5*min(glare,1.)*(1.-cloud))+city/glare*min(pow(glare,.8),1.25)*(1.-.8*cloud)*(1.-.6*rise);
      // Aurora light on the ground and cloud tops below it.
      ground+=vec3(.05,.42,.2)*curtains(n,.012)*(.05+.2*cloud);
      // A storm lights its own cloud from inside.
      float beat=floor(t*.4); vec3 storm=spot(.9+.16*hash(vec2(beat,7.)),.1+.5*hash(vec2(beat,3.)));
      float bolt=pow(max(0.,cos(t*2.513)),40.)*abs(sin(24.*t));
      ground+=vec3(.55,.72,1.)*bolt*exp(-length(n-storm)*70.)*(.25+1.6*fbm(uv*vec2(300.,170.)));
      float air=1.-exp(-.02/slant);
      ground=mix(ground,vec3(.006,.016,.036)+glow*dawn*.22,air);
      ground+=vec3(.1,.17,.27)*smoothstep(-.12,.22,dot(n,sun))*(.4+cloud)*rise;
      col=mix(space,ground,limb);
    }
    // Sampled by height, so every ray of light stands upright on its own spot.
    vec3 light=vec3(0.); float shift=hash(gl_FragCoord.xy);
    for(int i=0;i<48;i++){
      float h=(float(i)+.5+(shift-.5)*.75)/48., r=1.0157+.0335*h*h*1.1+.004*h, root=r*r-miss;
      if(root<=0.) continue;
      root=sqrt(root);
      vec3 tint=mix(vec3(.1,1.,.4),vec3(.55,.1,.36),smoothstep(.38,.85,h))*exp(-h*3.1)*smoothstep(0.,.05,h)*(1.-smoothstep(.55,1.,h));
      tint+=vec3(.5,.1,.32)*exp(-pow(h/.05,2.))*.35;
      float path=min(9.,r/root)*(.12+h), blur=min(.05,(.0737*h+.004)/48.*r/root);
      float one=-b-root, two=-b+root;
      if(one>0.) light+=tint*curtains(normalize(eye+ray*one),blur)*path;
      if(limb<1.&&two>0.) light+=tint*curtains(normalize(eye+ray*two),blur)*path*(1.-limb);
    }
    col+=light*.095*(1.-.55*rise*ahead);
    col=pow(1.-exp(-col*1.9),vec3(.4545));
  `,
};
// Down through Titan's haze to a lake shore. The Sun keeps its place all the
// way: a point above the haze, a smear within it.
const titan = {
  code: '대기 하강 · 고도와 지형은 연출',
  steps: [[0, '주황빛 안개층 위입니다. 해가 아직 또렷합니다.'], [0.15, '메테인이 햇빛에 부서져 생긴 안개를 통과합니다.'], [0.52, '구름 아래로 나오면 메테인 호수가 드러납니다.'], [0.82, '중력이 지구의 7분의 1이라 빗방울이 천천히 떨어집니다.']],
  head: `
// Above zero is lake. Noise shapes them all, but the beach we land on is a
// plain line across the view.
float lake(vec2 g){
  float wild=smoothstep(5.,40.,length(g-vec2(2.,3.)));
  float own=1.-length((g-vec2(8.,64.4))/vec2(74.,60.6))+(fbm(g*.034+4.)-.49)*1.5;
  float beach=(g.y-3.9-.12*g.x+(fbm(g*.42+2.)-.49)*2.6)*.02;
  return mix(beach,max(own,(fbm(g*.021+11.)-.6)*3.)+(fbm(g*.3)-.49)*.07,wild);
}
`,
  body: `
    float sink=smoothstep(.0,.26,progress), out1=smoothstep(.5,.7,progress), land=smoothstep(.5,1.,progress);
    float settle=smoothstep(.8,1.,progress), fog=1.-smoothstep(.54,.7,progress);
    float low=smoothstep(.5,-.08,p.y), sun=length(p-vec2(-.16,.17));
    float mist=fbm(p*vec2(1.8,4.6)+vec2(t*.02,t*.006));
    vec3 air=mix(vec3(.42,.235,.07),vec3(.86,.56,.22),low)*(.82+.3*mist);
    // The sun is only a warm smear behind kilometres of haze.
    air+=vec3(1.,.74,.38)*(.36*exp(-sun*5.5)+.22*exp(-sun*2.));
    vec3 veil=vec3(.8,.51,.2)*(.88+.2*mist);
    // Banks of haze stream upwards past the window as we fall.
    float fall=progress*26.;
    float banks=0.;
    for(int i=0;i<3;i++){
      float k=float(i), s=1.1+k*1.3;
      banks+=(fbm(vec2(p.x*s+k*7.,p.y*s*1.9-fall*(.32+.3*k)+k*3.))-.49)*(1.-.22*k);
    }
    float inside=smoothstep(.12,.3,progress)*fog, cloud=smoothstep(.36,.5,progress)*fog;
    float lift=clamp(.5+banks*mix(.9,1.5,cloud),0.,1.);
    vec3 thick=mix(vec3(.3,.165,.055),vec3(.86,.55,.23),lift)*mix(.92,.7,cloud)+air*.22*(1.-.4*cloud)*(.5+lift);
    col=mix(air,thick,inside);

    // The horizon starts high, looking down, and drops as the craft levels out.
    float line0=mix(.36,-.055,smoothstep(.55,.97,progress));
    float high=exp(4.1*(1.-smoothstep(.48,.97,progress))), ahead=145.*(1.-smoothstep(.46,1.,progress));
    vec3 haze=mix(veil,air,.35);
    for(int i=0;i<3;i++){
      float k=float(i);
      float line=line0+.073*(1.-k*.02)-.022*k+(.13-.025*k)*(fbm(vec2(p.x*(2.1+k*1.7)+k*5.7+2.,k*2.))-.42)*smoothstep(-.1,.45,abs(p.x+.16)+.12*k);
      line=line0+(line-line0)*mix(.12,1.,settle*settle);
      col=mix(col,mix(haze,vec3(.13,.07,.028),(.26+.27*k)*mix(.25,1.,settle)),smoothstep(.003,-.003,p.y-line)*out1);
    }
    float shore=line0+.004*fbm(vec2(p.x*9.,1.))*settle;
    float h=p.y-shore;
    if(h<0.&&out1>0.){
      float z=.09/(-h+.006), size=high*z*8.;
      vec2 g=vec2((p.x+.16)*size,size-ahead);
      float px=size*size/(high*.09*8.)*.0016;
      // Methane under low gravity: slow, smooth swell, lost from sight up high.
      float calm=smoothstep(.12,.9,px);
      float swell=fbm(g*vec2(.5,1.4)+vec2(t*.12,t*.32))+.5*fbm(g*vec2(1.6,4.)-vec2(t*.2,-t*.5));
      swell=mix(swell,.72,calm);
      float tilt=(swell-.72)*min(1.,.25+z*.05);
      float up=clamp(-h*1.1+tilt*.35,0.,.6);
      vec3 mirror=mix(vec3(.86,.56,.22),vec3(.4,.22,.07),smoothstep(0.,.42,up))*.62;
      mirror+=vec3(1.,.72,.36)*exp(-abs(p.x+.16+tilt*.25)*(7.-6.*min(1.,-h*2.)))*(.22+.75*smoothstep(.1,.42,tilt));
      vec3 sea=mix(vec3(.07,.036,.014),mirror,mix(.12,.42,settle)+.58*exp(h*mix(11.,6.,settle)));
      vec2 c=floor(g*1.1), u=fract(g*1.1)-.5;
      float beat=t*.55+hash(c)*9., life=fract(beat), who=hash(c+floor(beat));
      float ring=abs(length((u+(vec2(hash(c+4.),hash(c+6.))-.5)*.3)*vec2(1.,1.3))-life*.36);
      sea+=vec3(1.,.8,.5)*step(.45,who)*smoothstep(.035,0.,ring)*(1.-life)*.3*exp(h*2.)*settle*(1.-calm);
      // Ground: dark plains cut by channels that drain to the lakes.
      float edge=lake(g), soft=max(mix(.012,.0015,settle),fwidth(edge)*.8), wet=smoothstep(-soft,soft,edge);
      float hills=fbm(g*.11+3.)*.6+fbm(g*.6)*.4;
      vec2 bent=g*.055+.7*vec2(fbm(g*.05),fbm(g*.05+7.));
      float vein=abs(noise(bent)-.5)+.5*abs(noise(bent*2.7+4.)-.5);
      float river=smoothstep(.075,.02,vein)*smoothstep(.02,.4,-edge)*smoothstep(3.,14.,length(g))*(1.-smoothstep(.5,3.,px));
      vec3 soil=mix(vec3(.2,.11,.042),vec3(.6,.37,.155),smoothstep(.32,.62,hills));
      soil=mix(soil,vec3(.07,.035,.012),river*.85);
      // Rounded pebbles of water ice on the beach where we stop.
      float fine=(1.-smoothstep(.05,.3,px))*smoothstep(.8,.94,progress);
      if(fine>0.){
        soil=mix(soil,vec3(.26,.15,.065)*(.7+.6*fbm(g*9.)),fine);
        float s=5.;
        for(int i=0;i<3;i++){
          vec2 q=g*s+float(i)*13., id=floor(q); float pick=hash(id), r=.14+.26*hash(id+2.);
          vec2 d=(q-id-.42-.16*vec2(hash(id+4.),hash(id+6.)))*vec2(1.,.8); float l=length(d)/r, e=px*s/r+.06;
          float on=step(pick,.5)*fine*(1.-smoothstep(.12,.4,px*s));
          soil*=1.-.55*on*smoothstep(1.5,.7,length(d-vec2(.05,-.3)*r)/r);
          vec3 stone=mix(vec3(.13,.075,.035),vec3(.8,.54,.28),clamp(.42+.5*d.y/r+.28*d.x/r*sign(-.16-p.x)-.25*l*l+.2*(hash(id+8.)-.5),0.,1.));
          soil=mix(soil,stone,on*(1.-smoothstep(1.-e,1.+e*.3,l)));
          s*=2.1;
        }
        // The last reach of each slow wave leaves the beach dark and shining.
        float lap=smoothstep(-.009-.005*sin(t*.5+g.x),0.,edge)*fine;
        soil=mix(soil,mirror*.5,lap*.7);
      }
      vec3 floor1=mix(soil,sea,wet);
      float reach=exp(h*mix(9.,42.,settle))*mix(1.,.6,settle);
      float clear=1.-(1.-reach)*mix(out1*.8,1.,settle);
      col=mix(col,mix(floor1,haze,clear),out1);
    }
    // Drops half a centimetre wide drift down at a walking pace.
    float rain=smoothstep(.6,.86,progress);
    if(rain>0.) for(int i=0;i<4;i++){
      float k=float(i), s=9.+k*9.;
      vec2 q=vec2(p.x+p.y*.05+k*.37,p.y+t*(.34-.055*k))*vec2(s,s*.42);
      vec2 c=floor(q); q.y+=hash(vec2(c.x,k))*7.; c=floor(q);
      vec2 u=fract(q)-.5; u.x+=(hash(c+k)-.5)*.7;
      float drop=step(.68,hash(c+k*3.))*smoothstep(.035+.012*k,.004,abs(u.x))*smoothstep(-.2,-.14,u.y)*smoothstep(.16,-.13,u.y);
      col+=vec3(1.,.82,.54)*drop*(.34-.06*k)*rain;
    }
    // Above it all: black sky, a hard sun, and the haze top rising to meet us.
    if(sink<1.){
      float top=mix(-.13,1.25,sink*sink)-.16*p.x*p.x;
      float over=p.y-top;
      float z=.12/(max(0.,-over)+.03);
      float deck=fbm(vec2(p.x*z*3.,z*5.+progress*9.));
      vec3 roof=mix(vec3(.5,.27,.075),vec3(.93,.6,.24),smoothstep(.2,.75,deck))*(.62+.5*exp(over*3.));
      roof+=vec3(1.,.7,.34)*.3*exp(-length((p-vec2(-.16,top))*vec2(1.,1.8))*3.5);
      vec2 cell=p*150., id=floor(cell);
      vec3 dark=vec3(.8,.88,1.)*step(.985,hash(id))*(.1+.7*pow(hash(id+4.),5.))*(1.-smoothstep(.05,.3,length(fract(cell)-.5)));
      dark+=vec3(1.,.93,.8)*(1.6*smoothstep(.0085,.006,sun)+.34*exp(-sun*22.)+.13*exp(-sun*5.));
      // Titan's haze turns blue where it is thinnest, with a detached layer above.
      dark+=vec3(.95,.55,.2)*exp(-max(0.,over)*52.)*.8+vec3(.2,.3,.75)*exp(-max(0.,over)*17.)*.4;
      dark+=vec3(.26,.36,.85)*exp(-pow((over-.105)/.009,2.))*.3;
      vec3 view=mix(roof,dark,smoothstep(-.02,.012,over+.012*(fbm(vec2(p.x*7.,progress*4.))-.5)));
      // The roof itself thickens into the air we fall through.
      col=mix(view,col,smoothstep(.45,1.,sink)*smoothstep(.05,-.5,over));
    }
  `,
};
// Voyager 1's own mosaic, set in motion. Two copies are carried along an
// invented flow and cross-faded so the distortion never accumulates.
const redSpot = `
  float aspect=screen.x/screen.y;
  float wide=min(940.,1590./max(aspect,1.))*(.84-.27*progress);
  vec2 focus=mix(vec2(1080.,800.),vec2(1010.,690.),progress);
  // A tall screen sees past the photograph: its bands are folded back there,
  // and darkened before the fold can be read as a second storm.
  if(aspect<1.){ wide*=.74; focus.y=mix(803.,745.,progress); }
  wide=mix(wide,frame.z,match); focus=mix(focus,frame.xy,match);
  vec2 q=focus+vec2(p.x,-p.y)*wide;
  vec2 lo=vec2(262.,322.), hi=vec2(1890.,1285.);
  vec2 over=max(max(lo-q,q-hi),0.);
  float past=aspect<1.?max(over.x,over.y):0.;
  q=fold(q,lo,hi);
  vec2 e=(q-vec2(1010.,690.))/vec2(440.,232.);
  float r=length(e);
  float spin=exp(-pow(max(0.,r-.45),2.)*2.6)*smoothstep(0.,.45,r);
  // Screen-down pixels: anticlockwise rotation, with jets to either side.
  vec2 flow=vec2(e.y*440.,-e.x*232.)*spin*.34;
  flow.x+=sign(e.y)*52.*smoothstep(1.,2.1,abs(e.y))*(1.-spin);
  flow*=1.-match;
  q+=9.*(1.-match)*spin*(vec2(noise(q*.011+t*.17),noise(q*.011+9.-t*.15))-.5);
  float a=fract(t*.105), b=fract(t*.105+.5);
  vec2 full=vec2(2200.,1597.);
  vec2 qa=fold(q-flow*(a-.5),lo,hi)/full, qb=fold(q-flow*(b-.5),lo,hi)/full;
  vec3 ca=texture2D(photo,vec2(qa.x,1.-qa.y)).rgb, cb=texture2D(photo,vec2(qb.x,1.-qb.y)).rgb;
  col=mix(ca,cb,abs(2.*a-1.));
  float l=dot(col,vec3(.3,.59,.11));
  col=mix(vec3(l),col,.86);
  col=mix(col,col*vec3(1.1,.83,.72),1.-smoothstep(.62,1.08,r));
  col=pow(max(col,0.),vec3(1.35))*1.12;
  col*=mix(.9+.2*noise(q*.004-t*.05),1.,match);
  // Beside the photograph the scene ends where the photograph does.
  col=mix(col,vec3(.004,.012,.035),mix(smoothstep(0.,95.,past),step(.01,past),match));
`;
// Cassini's polar projection wrapped back onto the globe it came from.
const hexagon = `
  float s=progress*progress*(3.-2.*progress);
  float lean=mix(.5,1.2,s), far=mix(3.3,1.5,s);
  vec3 eye=vec3(0.,-cos(lean),sin(lean))*far;
  // Straight down the axis, the hexagon's corners fall on the projection's.
  lean=mix(lean,1.5708,match); far=mix(far,.98*frame.z/394.-.107,match);
  eye=vec3(0.,-cos(lean),sin(lean))*far;
  vec3 look=normalize(vec3(0.,mix(.34,.0,s)*(1.-match),-.06)-eye), side=vec3(1.,0.,0.), up=cross(side,look);
  vec3 ray=normalize(look*1.25+side*p.x+up*p.y);
  const float R=2.92; vec3 c0=vec3(0.,0.,-R);
  vec3 oc=eye-c0; float b0=dot(oc,ray), disc=b0*b0-dot(oc,oc)+R*R;
  if(disc>0.){
    vec3 n=normalize(oc+ray*(-b0-sqrt(disc)));
    float polar=acos(clamp(n.z,-1.,1.))/.349, turn=atan(n.y,n.x);
    float w=.95*exp(-polar*polar*70.)+.3*exp(-polar*polar*5.)+.2*exp(-pow((polar-.78)*9.,2.)); w*=1.-match;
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

const DURATION = 26;

// The Moon from Apollo 8's height: 110 km up, so the horizon lies 20 degrees
// below level and bends only slightly. One unit is that height.
const MOON = 1737 / 110;
const regolith = `
uniform float along; varying vec2 q; varying vec3 w;
float hash(vec2 p){ vec3 a=fract(p.xyx*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
float noise(vec2 p){
  vec2 f=fract(p),i=floor(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
// Craters of every size: height, its two slopes, and fresh bright soil.
vec4 craters(vec2 at,float px){
  vec4 sum=vec4(0.); float s=.62;
  for(int o=0;o<LAYERS;o++){
    float keep=1.-smoothstep(.12,.4,px*s);
    if(keep<=0.) break;
    vec2 g=at*s+float(o)*17.3, c=floor(g);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 id=c+vec2(i,j);
      float pick=hash(id+3.1); if(pick>.72) continue;
      float size=hash(id+8.7), r=.1+.36*size*size, age=hash(id+5.3);
      vec2 d=g-id-.2-.6*vec2(hash(id),hash(id+1.7));
      float l=length(d)/r; if(l>2.) continue;
      float deep=r*mix(.07,.31,age*age), h, dh;
      if(l<1.){ h=1.25*l*l-1.; dh=2.5*l; if(l<.45){ h=mix(h,-.74,.6); dh*=.4; } }
      else { float e=exp(-(l-1.)*4.)*.25, f=(2.-l); h=e*f; dh=-e*(4.*f+1.); }
      float soft=smoothstep(1.,.86,l)+smoothstep(1.,1.12,l); // rounded rim
      vec2 dir=d/max(length(d),1e-4);
      sum+=keep*vec4(h*deep/s,dir*dh*deep/r*soft,step(.93,age)*exp(-l*1.3));
    }
    s*=1.93;
  }
  return sum;
}`;

function moonGround(sun) {
  const columns = 420, rows = 420, spread = 1.45, place = [], index = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      // Closer together ahead, where a long lens looks.
      const u = i / columns * 2 - 1;
      place.push(u * (0.2 + 0.8 * u * u) * spread, 0.12 * (7.4 / 0.12) ** (j / rows), 0);
    }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i, b = a + columns + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(place, 3));
  geometry.setIndex(index);
  const ground = new T.Mesh(geometry, new T.ShaderMaterial({
    uniforms: { along: { value: 0 }, sun: { value: sun } },
    vertexShader: '#define LAYERS 5\n' + regolith + `
      void main(){
        float a=position.x, s=position.y; const float R=${MOON.toFixed(3)};
        vec2 flat1=vec2(sin(a),-cos(a))*s;
        q=flat1-vec2(0.,along);
        float h=craters(q,s*.004).x+.05*(noise(q*.8)+.5*noise(q*2.1)-.75);
        vec3 up=vec3(sin(a)*sin(s/R),cos(s/R),-cos(a)*sin(s/R));
        w=up*(R+h)-vec3(0.,R,0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader: '#define LAYERS 9\n' + regolith + `
      uniform vec3 sun;
      void main(){
        vec2 dx=dFdx(q), dy=dFdy(q);
        float px=sqrt(max(1e-12,length(dx)*length(dy)));
        vec4 c=craters(q,px);
        vec3 up=normalize(w+vec3(0.,${MOON.toFixed(3)},0.));
        vec3 n=normalize(up-(vec3(c.y,0.,c.z)-up*dot(up,vec3(c.y,0.,c.z))));
        vec3 eye=normalize(cameraPosition-w);
        float in1=max(0.,dot(n,sun)), out1=max(.05,dot(n,eye));
        float soil=noise(q*1.3)*.5+noise(q*4.7)*.3+noise(q*23.)*.2;
        // Lunar soil scatters back evenly, so the ground hardly dims at the edge.
        float lit=mix(in1,2.*in1/(in1+out1)*.62,.5);
        vec3 col=vec3(.2,.194,.186)*(.72+.56*soil)*(1.+.7*min(1.,c.w))*lit*1.5;
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  }));
  ground.frustumCulled = false;
  return ground;
}

// as08-14-2383, in its own pixels: the middle of Earth's disc and its width.
const DISC = { at: [1090, 1026], width: 287 };
const LENS = 0.95; // degrees across half of Earth's disc from the Moon
const TILT = 0.112; // how far the horizon slopes in the photograph

function earthrise({ scene, camera, canvas, state, info, item, light }) {
  const rad = T.MathUtils.degToRad, Z = new T.Vector3(0, 0, 1);
  // From the horizon to Earth's middle is 1.76 discs in the photograph.
  const level = rad(-19.9 + 1.76 * 2 * LENS);
  const shot = new T.Quaternion().setFromEuler(new T.Euler(level, 0, TILT, 'YXZ'));
  // The Sun's direction and Earth's face are those of 24 December 1968, 16:38
  // UT, with the west of the globe up as Apollo 8 saw it.
  const seen = (angle, away) => new T.Vector3(Math.sin(away) * Math.cos(angle), Math.sin(away) * Math.sin(angle), Math.cos(away)).applyQuaternion(shot);
  const sun = seen(rad(73), rad(67));
  const earth = world('earth', sun),
    moon = moonGround(sun),
    sky = stars();
  turnTo(earth.body, -9.8, -0.4, seen(0, 0), seen(rad(-38), Math.PI / 2));
  const surface = earth.mesh.material;
  // The long lens asks for the sharper map, which also comes with the site.
  surface.map = new T.TextureLoader().load('./media/maps/earth.webp');
  surface.map.colorSpace = T.SRGBColorSpace;
  surface.map.anisotropy = 8;
  const relief = surface.normalMap;
  surface.normalMap = null;
  surface.shininess = 60;
  surface.specular.set(0x1c2836); // a glint, not a broad sheen
  sky.position.y = 1;
  scene.add(earth.group, moon, sky);
  camera.position.set(0, 1, 0);
  light.intensity = 13;
  light.position.copy(sun).multiplyScalar(100);
  scene.children.find((o) => o.isHemisphereLight).intensity = 0.1;
  const wide = Math.tan(rad(camera.fov / 2)), own = new T.Quaternion(), turn = new T.Euler();
  /** Trades the wide view for the astronauts' long lens, by `m`. */
  function lens(m) {
    const { clientWidth: w, clientHeight: h } = canvas, { x, y, scale } = state.print || { x: 0, y: 0, scale: 1 };
    const long = (h * Math.tan(rad(LENS))) / (scale * DISC.width);
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(wide * (long / wide) ** m));
    if (m) camera.setViewOffset(w, h, (w / 2 - x - DISC.at[0] * scale) * m, (h / 2 - y - DISC.at[1] * scale) * m, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  return {
    duration: 24,
    pan: 0.6,
    tilt: [-0.3, 0.15], // the Moon's edge never leaves the view
    photo: {
      record: observations.moon[0], size: [1920, 1920], focus: [1090, 1230], at: 0.86,
      scene: '지형은 연출 · 지구의 방향은 계산',
      note: '망원 렌즈로 당겨 지구를 실제 크기 비율로 맞췄습니다. 1968년 12월 24일, 아폴로 8호가 본 지구와 햇빛의 방향입니다.',
    },
    update(p) {
      const m = state.match || 0;
      const rise = T.MathUtils.lerp(rad(-26 + 18.5 * smooth(p, 0, 0.86)), level, m);
      earth.group.position.set(6 * (1 - m), 1 + 300 * Math.sin(rise), -300 * Math.cos(rise));
      // Drawn four times too large for the wide view; true to size for the lens.
      earth.group.scale.setScalar(T.MathUtils.lerp(21, 300 * Math.tan(rad(LENS)), m));
      moon.material.uniforms.along.value = p * 2.6;
      // Until they arrive, empty maps would light the globe from behind and
      // cover it with black cloud.
      if (!surface.normalMap && relief.image) {
        surface.normalMap = relief;
        surface.needsUpdate = true;
      }
      earth.clouds.visible = !!earth.clouds.material.map.image;
      camera.quaternion.setFromEuler(turn.set(state.pitch - 0.2, state.yaw, TILT, 'YXZ')).slerp(shot, m);
      lens(m);
      info('달 궤도 · 지형과 축척은 연출', item.title, '달의 지평선 위로 지구가 모습을 드러냅니다.', 'APOLLO 8');
    },
  };
}

// Dust to scatter on the Great Red Spot. It follows the same flow the picture
// is moved by, only faster, so a stroke is soon wound into the storm.
const MOTES = 900, TAIL = 24, LIFE = 15, HURRY = 1.05;
/** The shader's flow, in the photograph's pixels: anticlockwise, with jets to either side. */
export function redFlow(x, y) {
  const a = (x - 1010) / 440, b = (y - 690) / 232, r = Math.hypot(a, b);
  const spin = Math.exp(-(Math.max(0, r - 0.45) ** 2) * 2.6) * smooth(r, 0, 0.45);
  return [b * 440 * spin * 0.34 + Math.sign(b) * 52 * smooth(Math.abs(b), 1, 2.1) * (1 - spin), -a * 232 * spin * 0.34];
}
function motes({ scene, canvas, uniforms, state, signal }) {
  const total = MOTES * TAIL, at = new Float32Array(total * 3).fill(-1e4), fade = new Float32Array(total), rng = random(9);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(at, 3));
  geometry.setAttribute('fade', new T.BufferAttribute(fade, 1));
  const points = new T.Points(geometry, new T.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { screen: uniforms.screen, pan: uniforms.pan, match: uniforms.match, view: { value: new T.Vector3() } },
    vertexShader: `uniform vec2 screen, pan; uniform vec3 view; attribute float fade; varying float f;
      void main(){ f=fade; float side=min(screen.x,screen.y);
        vec2 p=vec2(position.x-view.x,view.y-position.y)/view.z+pan;
        gl_Position=vec4(2.*p*side/screen,0.,1.); gl_PointSize=side*(.0022+.0036*fade); }`,
    fragmentShader: `uniform float match; varying float f;
      void main(){ float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(1.,.94,.8)*.62*f*f*(1.-smoothstep(.2,1.,r))*(1.-match),1.); }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 1;
  scene.add(points);
  const list = Array.from({ length: MOTES }, () => ({ age: LIFE, x: 0, y: 0, u: 0, v: 0 }));
  let next = 0, beat = 0, last = null, invited = false;
  const view = points.material.uniforms.view.value;
  function scatter(x, y, u = 0, v = 0, loose = 13) {
    const a = rng() * 6.283, d = loose * Math.sqrt(rng()), one = list[next], i = next * TAIL;
    Object.assign(one, { age: rng() * 2, x: x + d * Math.cos(a), y: y + d * Math.sin(a), u: u * (0.6 + 0.8 * rng()), v: v * (0.6 + 0.8 * rng()) });
    for (let k = 0; k < TAIL; k++) at.set([one.x, one.y], (i + k) * 3);
    next = (next + 1) % MOTES;
  }
  const spot = (e) => {
    const { left, top, width, height } = canvas.getBoundingClientRect(), side = Math.min(width, height), pan = uniforms.pan.value;
    return [view.x + ((e.clientX - left - width / 2) / side - pan.x) * view.z, view.y + ((e.clientY - top - height / 2) / side + pan.y) * view.z];
  };
  const fingers = new Set(), on = (type, run) => canvas.addEventListener(type, run, { capture: true, signal });
  on('pointerdown', (e) => {
    fingers.add(e.pointerId);
    last = fingers.size === 1 ? { at: spot(e), time: e.timeStamp } : null;
    if (last) for (let i = 0; i < 26; i++) scatter(...last.at, 0, 0, 26);
  });
  // One finger scatters dust instead of moving the picture; two still zoom.
  on('pointermove', (e) => {
    if (!last || !fingers.has(e.pointerId)) return;
    e.stopImmediatePropagation();
    const to = spot(e), dx = to[0] - last.at[0], dy = to[1] - last.at[1], took = Math.max(8, e.timeStamp - last.time) / 1000;
    const count = Math.min(24, Math.ceil(Math.hypot(dx, dy) / 5));
    const push = Math.min(1, 420 / Math.max(1, Math.hypot(dx, dy) / took)) * 0.55 / took;
    for (let i = 0; i < count; i++) scatter(last.at[0] + dx * (i + 1) / count, last.at[1] + dy * (i + 1) / count, dx * push, dy * push);
    last = { at: to, time: e.timeStamp };
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(type, (e) => {
    fingers.delete(e.pointerId);
    last = null;
  });
  return (dt, focus) => {
    view.set(...focus);
    if (state.match) return;
    if (!invited) {
      invited = true; // a first stroke shows that dust can lie here
      for (let i = 0; i < 90; i++) scatter(700 + 300 * (i / 90), 760 + 90 * Math.sin(i / 90 * 1.6));
    }
    beat += dt;
    const shift = beat > 0.03;
    if (shift) beat %= 0.03;
    const calm = Math.exp(-1.6 * dt);
    list.forEach((one, n) => {
      const i = n * TAIL;
      if (one.age >= LIFE) return;
      one.age += dt;
      const [fx, fy] = redFlow(one.x, one.y), [mx, my] = redFlow(one.x + fx * HURRY * dt / 2, one.y + fy * HURRY * dt / 2);
      one.x += (mx * HURRY + one.u) * dt;
      one.y += (my * HURRY + one.v) * dt;
      one.u *= calm;
      one.v *= calm;
      if (shift) at.copyWithin((i + 1) * 3, i * 3, (i + TAIL - 1) * 3);
      at.set([one.x, one.y], i * 3);
      const strength = smooth(LIFE - one.age, 0, 3);
      for (let k = 0; k < TAIL; k++) fade[i + k] = strength * (1 - k / TAIL);
    });
    geometry.attributes.position.needsUpdate = geometry.attributes.fade.needsUpdate = true;
  };
}
/** The view redSpot takes: the photograph's pixel in the middle, and its span. */
function redView(p, aspect) {
  const wide = Math.min(940, 1590 / Math.max(aspect, 1)) * (0.84 - 0.27 * p);
  return aspect < 1 ? [1080 - 70 * p, 803 - 58 * p, wide * 0.74] : [1080 - 70 * p, 800 - 110 * p, wide];
}

// The photograph each scene can be held against, and how it is framed.
const photos = {
  mars: {
    record: fieldNotes.mars, size: [1344, 1080], focus: [560, 600], at: SUNSET.at, scene: '능선은 사진을 본뜸 · 색과 땅은 연출',
    note: '능선과 태양의 자리를 큐리오시티 사진에 맞췄습니다. 해 둘레만 푸르고 멀어질수록 잿빛이 됩니다.',
  },
  jupiter: {
    record: observations.jupiter[0], size: [2200, 1597], crop: [262, 322, 1890, 1285], keep: [690, 430, 1330, 960], focus: [1010, 851], at: 0,
    scene: '색을 진하게 하고 흐름을 더함', note: '장면은 이 사진을 움직인 것입니다. 사진 속 대적점은 훨씬 옅은 황토색입니다.',
  },
  saturn: {
    record: observations.saturn[0], size: [1024, 1024], keep: [92, 92, 932, 932], focus: [512, 512], round: 505, at: 0.8,
    scene: '눈에 보일 법한 색으로 다시 칠함', note: '사진의 보라와 분홍은 입자의 종류를 구분하려고 넣은 색입니다. 여섯 변의 자리는 그대로입니다.',
  },
  neptune: {
    record: observations.neptune[0], size: [700, 852], focus: [350, 350], at: 0,
    scene: '흐름과 짙은 푸른색은 연출', note: '1989년 보이저 2호가 약 280만 km 밖에서 찍었습니다. 원본 폭이 700픽셀이라 가까이서는 흐릿합니다.',
  },
};

export function build({ scene, camera, canvas, state, info, item, light, signal }) {
  const id = item.site;
  if (id === 'moon') return earthrise({ scene, camera, canvas, state, info, item, light });
  const record = () => (id === 'earth' ? fieldNotes.earth : observations[id][0]);
  // [shader, photograph it moves, caption, note]
  const moving = {
    jupiter: [redSpot, 'PIA00022.webp', '보이저 1호 사진 · 흐름과 색은 연출', '문지르면 흩뿌린 알갱이가 소용돌이를 타고 돕니다. 실제로는 한 바퀴에 며칠이 걸립니다.'],
    neptune: [storm.body, 'maps/dark-spot.webp'],
    saturn: [hexagon, 'PIA17652.webp', '카시니 사진 · 흐름과 색은 연출'],
  }[id];
  const plume = { ...plumes, earth: aurora, titan }[id],
    file = moving?.[1] || plume?.photo;
  const effect = moving?.[0] || scenes[id] || plume.body;
  const uniforms = {
    t: { value: 0 },
    progress: { value: 0 },
    match: { value: 0 },
    frame: { value: new T.Vector3(0, 0, 1) },
    screen: { value: new T.Vector2() },
    pan: { value: new T.Vector2() },
  };
  if (file) {
    uniforms.mapped = { value: 0 };
    const photo = new T.TextureLoader().load('./media/' + file, () => (uniforms.mapped.value = 1));
    photo.wrapS = plume ? T.RepeatWrapping : T.MirroredRepeatWrapping;
    photo.wrapT = T.MirroredRepeatWrapping;
    uniforms.photo = { value: photo };
  }
  if (id === 'neptune') uniforms.grain = { value: grain() };
  // Asked for only when this trip opens, from where the globe gets the same map.
  if (id === 'earth') Object.assign(uniforms, cityMaps());
  const plane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:
        (file ? 'uniform sampler2D photo;' : '') +
        common +
        (plume?.head || (id === 'neptune' ? storm.head : '')) +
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
  const drift = id === 'jupiter' && motes({ scene, canvas, uniforms, state, signal });
  // Rain, light and fire keep going while the trip waits; progress only moves
  // the traveller. People who ask for less motion get a still scene.
  const living = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let clock = state.p * DURATION;
  return {
    duration: DURATION,
    living,
    pan: id === 'jupiter' ? 0.75 : 1.75, // stay inside the photograph
    tilt: id === 'jupiter' ? [-0.7, 0.7] : [-1.4, 1.4],
    record,
    photo: photos[id],
    update(p, time, dt) {
      const { match = 0, print } = state;
      clock = living ? clock + dt * (1 - match) : time; // held still beside the photograph
      uniforms.screen.value.set(canvas.width, canvas.height);
      uniforms.pan.value.set(clamp(state.yaw * 0.16, -0.28, 0.28), clamp(-state.pitch * 0.15, -0.21, 0.21));
      uniforms.progress.value = p;
      uniforms.t.value = clock;
      uniforms.match.value = match;
      if (match) uniforms.frame.value.set(...print.centre, print.span);
      if (drift) drift(dt, redView(p, canvas.width / canvas.height));
      const now = id === 'neptune' && storm.steps.findLast((s) => p >= s[0]);
      info(
        now?.[1] || moving?.[2] || plume?.code || '자연 현상 · 연출',
        item.title,
        now?.[2] || moving?.[3] || plume?.steps?.findLast((s) => p >= s[0])[1] || plume?.note || item.note + ' · 드래그로 시점 이동', Math.round(p * 100) + '%');
    },
  };
}
