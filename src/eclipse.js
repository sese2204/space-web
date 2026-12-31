// The sky during an eclipse. Positions and sizes arrive from clock.js; the
// light, the corona and the landscape are painted here.
import * as T from 'three';
import { NOISE_GLSL } from './shaders.js';

const head = `precision highp float;
uniform vec2 screen, offset, shift; uniform float alpha, time, size, lift, zoom;
${NOISE_GLSL}
// Everything is painted from a point on an endless sky, so turning or zooming
// never runs out of picture. The sun or moon at lift is the pivot.
vec2 sky(){ return ((gl_FragCoord.xy-.5*screen)/min(screen.x,screen.y)-shift)/zoom+vec2(0.,lift)*(1.-1./zoom); }
float stars(vec2 p){ vec2 c=floor(p*46.), f=fract(p*46.)-.5; float r=h31(vec3(c,3.));
  vec2 at=vec2(h31(vec3(c,7.)),h31(vec3(c,9.)))*.6-.3;
  return step(.86,r)*exp(-dot(f-at,f-at)*(260.-180.*smoothstep(.97,1.,r))*(1.+(zoom-1.)*1.6))*(.35+.65*h31(vec3(c,5.))); }
`;
const layer = (uniforms, fragmentShader) => {
  Object.assign(uniforms, {
    screen: { value: new T.Vector2(1, 1) }, offset: { value: new T.Vector2() },
    alpha: { value: 0 }, time: { value: 0 }, size: { value: 0.15 }, lift: { value: 0.1 },
    shift: { value: new T.Vector2() }, zoom: { value: 1 },
  });
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: head + fragmentShader,
    }),
  );
  quad.frustumCulled = false;
  quad.renderOrder = 20;
  quad.visible = false;
  return { quad, uniforms };
};

export function solarSky() {
  return layer({ ratio: { value: 1 }, covered: { value: 0 }, sea: { value: 0 } }, `
    uniform float ratio, covered, sea;
    // Prominences, each in its own frame: x along the limb, y above it, both in
    // solar radii. Outlines stay round and fade outwards; noise only combs the
    // gas inside into strands along its own shape.
    float wisp(vec2 p){ return .65*vnoise(vec3(p,3.))+.35*vnoise(vec3(p*2.3,8.)); }
    float hill(vec2 p,float w,float h){ p.x+=.02*(vnoise(vec3(p*16.,5.))-.5);
      float e=length(p/vec2(w,h)); return (1.-smoothstep(.3,1.,e))*(.6+.7*wisp(vec2(p.x*70.+p.y*20.,p.y*14.))); }
    float arch(vec2 p,float w,float h){ p+=.022*(vec2(vnoise(vec3(p*15.,1.)),vnoise(vec3(p*15.,6.)))-.5);
      p/=vec2(w,h); float e=length(p), turn=atan(p.y,p.x);
      float loop=exp(-pow((e-.84)/.12,2.))+.55*exp(-pow((e-.55)/.13,2.))+.22*(1.-smoothstep(.6,1.,e));
      return loop*(.9-.35*cos(turn))*(.45+.95*wisp(vec2(e*11.,turn*1.6))); }
    vec2 stand(float a,float at,float h){ return vec2(mod(a-at+3.14159,6.28318)-3.14159,h); }
    float prominences(float a,float h){
      vec2 lean=stand(a,3.5,h); lean.x-=5.*h*h;
      float v=arch(stand(a,.84,h),.125,.15)+hill(stand(a,1.04,h),.12,.085);
      v+=hill(stand(a,2.62,h),.2,.105)+hill(stand(a,2.53,h),.07,.14);
      v+=hill(lean,.06,.19)+hill(stand(a,3.44,h),.13,.08);
      return v+hill(stand(a,5.6,h),.1,.125)+hill(stand(a,5.76,h),.17,.085);
    }
    void main(){
      vec2 p=sky();
      float ground=-.5*screen.y/min(screen.x,screen.y);
      vec2 q=(p-vec2(0.,lift))/size;
      float open=1.-covered, r=length(q), px=1.6/(size*zoom*min(screen.x,screen.y));
      float total=smoothstep(.004,0.,open);
      // Eyes adapt, so the day only seems to fail in the last few per cent.
      float day=mix(.0,1.,pow(open,.36))*(1.-total);
      float h=clamp((p.y-ground)/1.1,0.,1.);
      vec3 noon=mix(vec3(.62,.86,1.15),vec3(.13,.36,.86),pow(h,.6));
      vec3 dusk=mix(vec3(.19,.17,.24),vec3(.012,.022,.06),smoothstep(0.,.62,h));
      dusk+=vec3(.95,.42,.13)*exp(-h*13.)*.75+vec3(.5,.2,.16)*exp(-h*5.5)*.26;
      vec3 air=mix(dusk,noon*mix(.35,1.,day),smoothstep(0.,.75,day));
      air+=vec3(.85,.92,1.)*stars(p)*(1.-smoothstep(0.,.25,day))*smoothstep(.1,.4,h);
      vec3 col=air;

      vec2 m=q-offset;
      float edge=smoothstep(-px,px,length(m)-ratio); // 1 outside the moon
      float disc=smoothstep(px,-px,r-1.);
      vec2 away=-offset/max(length(offset),.0001);
      float lamp=pow(open,.45);
      // Glare gathers on the side that is still uncovered.
      vec2 g=q-away*(1.-open)*.72;
      float gl=length(g);
      col+=vec3(1.,.93,.8)*lamp*(.85*exp(-gl*1.15)+.16*exp(-gl*.32))*(1.-total);
      // The corona: brighter at the limb, drawn into long equatorial streamers.
      float a=atan(q.y,q.x);
      vec2 dir=q/max(r,.0001);
      float ray=fbm(vec3(dir*2.3,time*.02)), fine=fbm(vec3(dir*11.,r*.5-time*.03)), hair=fbm(vec3(dir*34.,r*.9));
      float reach=1.05+1.5*ray*ray*2.2+.55*pow(abs(cos(a-.35)),3.);
      float d=max(0.,r-1.);
      // Finer threads that only exist once the view has moved closer.
      float close=smoothstep(1.,2.4,zoom);
      if(close>0.) hair=mix(hair,.55*hair+.45*fbm(vec3(dir*95.,r*2.5)),close);
      float corona=(1.5*exp(-d*6.5)+.62*exp(-d*2.7/reach)*(.38+.95*fine)*(.55+.9*hair))*smoothstep(4.6,1.2,r);
      float glow=smoothstep(.03,0.,open);
      col+=vec3(.86,.92,1.)*corona*glow*edge;
      // The chromosphere is a hairline that the moon all but hides, with a few
      // prominences standing clear of it.
      if(glow>0. && r<1.3){
        float thread=exp(-d*16.)*exp(-max(0.,length(m)-ratio)/max(.006,px*.8));
        float gas=1.-exp(-1.7*prominences(a,r-1.));
        // Fine structure only stirs the brightness, never the outline.
        float grain=mix(1.,.62+.76*fbm(vec3(dir*46.,r*22.+time*.02)),close);
        float red=max(thread,gas);
        col=mix(col,mix(vec3(1.35,.12,.27),vec3(2.5,.5,.66),gas*gas)*grain,red*.9*glow*edge);
      }
      // Moon: unseen by day, a black hole in the sky at totality.
      vec3 dark=mix(vec3(.006,.008,.014),col*mix(1.,.82,disc),smoothstep(0.,.4,day));
      col=mix(dark,col,edge);
      float limb=.72+.28*sqrt(max(0.,1.-r*r));
      col=mix(col,vec3(1.,.95,.82)*(3.1*limb),disc*edge);
      // Diamond ring as the last bead of sunlight goes out.
      vec2 j=q-away*1.005;
      float bead=smoothstep(.00001,.00015,open)*smoothstep(.022,.0008,open)*step(1.,ratio);
      float jl=length(j);
      col+=bead*vec3(1.,.97,.9)*(1.6*exp(-jl*7.)+.09/(jl+.04)*exp(-jl*.9)+.7*exp(-abs(j.y)*26.)*exp(-abs(j.x)*1.3)+.35*exp(-abs(j.x)*34.)*exp(-abs(j.y)*2.));
      // Hills, or the sea off the east coast.
      float line=ground+.085+.05*fbm(vec3(p.x*2.6,1.,2.))+.012*fbm(vec3(p.x*17.,5.,2.));
      float far=ground+.125+.07*fbm(vec3(p.x*1.7+8.,1.,7.));
      vec3 land=mix(vec3(.008,.01,.016),vec3(.09,.12,.11),day);
      if(sea<.5) col=mix(col,mix(land*2.2,air,.45),smoothstep(px*.2,-px*.2,p.y-far));
      else { float w=p.y-(ground+.16); if(w<0.){ float wave=fbm(vec3(p.x*(5.+40.*-w)*3.,w*150.,time*.35));
        if(close>0.) wave=mix(wave,.4*wave+.6*fbm(vec3(p.x*34.,w*520.,time*.5)),close);
        vec3 water=mix(dusk*.5+vec3(.75,.33,.12)*exp(w*26.)*.5,noon*.42,smoothstep(0.,.75,day));
        water*=.55+.8*wave; float beam=exp(-abs(p.x)*(9.+-w*22.));
        water+=mix(vec3(.6,.68,.8)*.34*glow,vec3(1.,.95,.84)*lamp,day)*beam*pow(wave,2.)*1.5; col=water; } }
      col=mix(col,land,smoothstep(px*.2,-px*.2,p.y-line));
      col=1.-exp(-col*1.28);
      gl_FragColor=vec4(col+(h31(vec3(gl_FragCoord.xy,1.))-.5)/190.,alpha);
    }`);
}

export function lunarSky() {
  const map = new T.TextureLoader().load('./media/maps/lroc_color_2k.jpg');
  map.colorSpace = T.NoColorSpace;
  map.anisotropy = 8;
  return layer({ map: { value: map }, umbra: { value: 2.6 }, penumbra: { value: 4.6 }, depth: { value: 0 } }, `
    uniform sampler2D map; uniform float umbra, penumbra, depth;
    void main(){
      vec2 p=sky();
      vec2 q=(p-vec2(0.,lift))/size;
      float r=length(q), px=1.6/(size*zoom*min(screen.x,screen.y));
      float night=smoothstep(.55,1.,depth);
      vec3 col=vec3(.006,.01,.024)*(1.+fbm(vec3(p*1.7,2.)));
      col+=vec3(.86,.92,1.)*stars(p)*(.16+1.1*night);
      col+=mix(vec3(.55,.68,1.)*.34,vec3(.75,.2,.07)*.3,depth)*exp(-max(0.,r-1.)*2.8)*mix(1.,.6,depth);
      if(r<1.+px){
        vec3 n=vec3(q,sqrt(max(0.,1.-r*r)));
        vec2 uv=vec2(.5+atan(n.x,n.z)/6.28318,.5+asin(clamp(n.y,-1.,1.))/3.14159);
        float ground=pow(texture2D(map,uv,-1.).r,1.25)*1.65;
        float d=length(q-offset);
        float lit=smoothstep(umbra-.05,mix(umbra,penumbra,.85),d);
        lit=mix(.32,1.,lit)*smoothstep(umbra-.07,umbra+.09,d);
        float deep=clamp(d/umbra,0.,1.);
        // Sunset light bent into the shadow: brick red inside, turquoise at its rim.
        vec3 blood=mix(vec3(.3,.045,.014),vec3(1.,.36,.13),pow(deep,2.6));
        blood+=vec3(.12,.34,.42)*smoothstep(.86,1.02,deep);
        blood*=mix(.16,1.05,night);
        vec3 face=vec3(1.,.975,.93)*lit*mix(1.1,1.9,night)+blood*(1.-smoothstep(umbra-.07,umbra+.09,d));
        face*=ground*(.8+.2*n.z);
        col=mix(face,col,smoothstep(-px,px,r-1.));
      }
      col=1.-exp(-col*1.35);
      gl_FragColor=vec4(col+(h31(vec3(gl_FragCoord.xy,1.))-.5)/190.,alpha);
    }`);
}
