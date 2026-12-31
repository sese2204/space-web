// Past Uranus and Pluto the way the only visitors went: in from the sunlit
// side, close by, then a look back at the planet against the Sun.
import * as T from 'three';
import { globe, particles, stars, smooth } from './voyage.js';
import { observations } from './observations.js';
import { warmUp } from './warmup.js';

const SUN = new T.Vector3(0.92, 0.12, 0.38).normalize();
// Ring radii in planet radii, with relative width and brightness.
const RINGS = [[1.637, 0.5, 0.5], [1.652, 0.5, 0.5], [1.666, 0.5, 0.5], [1.75, 1, 0.7], [1.786, 1, 0.7], [1.834, 0.6, 0.5], [1.863, 0.7, 0.7], [1.9, 0.8, 0.7], [1.957, 0.5, 0.35], [2.001, 3.4, 1]];

const trips = {
  pluto: {
    code: '뉴허라이즌스 지도 · 경로와 축척은 연출', haze: [0.32, 0.56, 1], thick: 1.075, thin: 5, ambient: 0.035, turn: -1.05, exposure: 1.25, duration: 36, charon: true,
    steps: [[0, '하트가 보인다', '톰보 영역의 왼쪽 절반은 질소 얼음이 천천히 뒤집히는 스푸트니크 평원입니다.'], [0.34, '최근접', '실제 탐사선은 초속 14 km로 약 12,500 km 위를 지났습니다.'], [0.6, '푸른 안개', '햇빛을 등진 명왕성 둘레에 옅은 대기가 푸르게 빛납니다. 층의 두께는 과장했습니다.'], [0.82, '카론', '명왕성 지름의 절반인 위성입니다. 크기 비율은 실제, 거리는 훨씬 가깝게 그렸고 표면은 연출입니다.']],
    // Lingers over the line between day and night, crosses the shadow, then
    // comes out on the far side where the Sun rises and Charon drifts by.
    path: (p) => [
      0.5 + 0.85 * smooth(p, 0.03, 0.38) + 0.32 * smooth(p, 0.3, 0.6) + 1.33 * smooth(p, 0.54, 0.75) + 1.02 * smooth(p, 0.72, 0.97),
      5.6 - 3.85 * smooth(p, 0, 0.42) + 1.35 * smooth(p, 0.54, 0.76) + 2.3 * smooth(p, 0.74, 1),
      0.95 * smooth(p, 0.1, 0.28) - 1.5 * smooth(p, 0.3, 0.44) + 0.55 * smooth(p, 0.58, 0.72) - 1.25 * smooth(p, 0.76, 0.96),
    ],
  },
  uranus: {
    code: '보이저 2호 접근 · 경로와 축척은 연출', haze: [0.5, 0.86, 0.95], thick: 1.03, thin: 3, ambient: 0.03, turn: 0, tint: [0.4, 1.28, 1.42], exposure: 1.45, duration: 40, rings: true,
    steps: [[0, '옆으로 누운 행성', '1986년 천왕성은 남극을 태양 쪽으로 두고 있었습니다. 고리는 과녁처럼 보였습니다.'], [0.36, '고리 곁으로', '고리는 석탄처럼 어둡고 대부분 폭이 10 km도 되지 않습니다.'], [0.62, '역광 속의 고리', '해를 마주 보면 숨어 있던 먼지 고리들이 드러납니다.']],
    // Gravity hurries the flyby through its closest stretch. The gaze runs
    // ahead to the horizon, lets it sweep past, then looks back.
    path: (p) => [
      0.5 + 2.47 * (0.5 * smooth(p, 0.03, 0.95) + 0.5 * smooth(p, 0.27, 0.63)),
      5.6 - 3.05 * smooth(p, 0, 0.42) + 2.05 * smooth(p, 0.46, 0.96),
      1.12 * smooth(p, 0.1, 0.32) - 2.1 * smooth(p, 0.36, 0.57) + 0.98 * smooth(p, 0.62, 0.84),
    ],
  },
};

function ringSheet() {
  const side = new T.Matrix4().lookAt(new T.Vector3(), SUN, new T.Vector3(0, 1, 0));
  const mat = new T.ShaderMaterial({
    transparent: true, side: T.DoubleSide, depthWrite: false,
    uniforms: { sun: { value: SUN }, back: { value: 0 }, lanes: { value: RINGS.map((r) => new T.Vector3(...r)) } },
    vertexShader: 'varying vec2 at; varying vec3 w; void main(){ at=position.xy; vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `varying vec2 at; varying vec3 w; uniform vec3 sun; uniform float back; uniform vec3 lanes[10];
      float h(float n){ return fract(sin(n*127.1)*43758.5); }
      void main(){
        float r=length(at), px=fwidth(r), a=0.;
        for(int i=0;i<10;i++){
          float wide=.0022*lanes[i].y, edge=max(px,.0006);
          // Lanes thinner than a pixel fade instead of breaking up.
          a+=lanes[i].z*(1.-smoothstep(wide,wide+edge*1.4,abs(r-lanes[i].x)))*min(1.,wide*2./edge+.25);
        }
        float n=floor(r*420.), dust=mix(h(n),h(n+1.),smoothstep(0.,1.,fract(r*420.)));
        dust=mix(dust,.55,smoothstep(.25,.9,px*420.)); // too fine to resolve from here
        dust*=dust*smoothstep(1.55,1.64,r)*(1.-smoothstep(1.97,2.02,r));
        float along=dot(w,sun), off=length(w-sun*along);
        float lit=1.-(1.-smoothstep(.985,1.01,off))*step(along,0.);
        vec3 col=mix(vec3(.5,.53,.56),vec3(.86,.93,1.),back);
        gl_FragColor=vec4(col,(a*mix(.62,.95,back)+dust*(.03+.5*back))*lit);
      }`,
  });
  const mesh = new T.Mesh(new T.RingGeometry(1.5, 2.06, 256, 1), mat);
  mesh.quaternion.setFromRotationMatrix(side);
  return mesh;
}

// Charon is 0.51 of Pluto's width: grey, cratered, with a rust-red north pole.
// No map of it is bundled, so craters and chasms here are drawn, not measured.
const CHARON = 0.51;
function charonGlobe() {
  return new T.Mesh(new T.SphereGeometry(CHARON, 96, 64), new T.ShaderMaterial({
    uniforms: { sun: { value: SUN.clone() } }, // turned into the globe's own frame
    vertexShader: 'varying vec3 n; void main(){ n=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 n; uniform vec3 sun;
      vec3 h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
      float noise(vec3 p){
        vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0.,1.);
        return mix(mix(mix(h3(i).x,h3(i+e.yxx).x,f.x),mix(h3(i+e.xyx).x,h3(i+e.yyx).x,f.x),f.y),
          mix(mix(h3(i+e.xxy).x,h3(i+e.yxy).x,f.x),mix(h3(i+e.xyy).x,h3(i+e.yyy).x,f.x),f.y),f.z);
      }
      float fbm(vec3 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.07+3.1; a*=.5; } return s; }
      void main(){
        vec3 lean=vec3(0.); float s=5., px=max(length(dFdx(n)),length(dFdy(n))), fresh=0.;
        for(int o=0;o<5;o++){
          float keep=1.-smoothstep(.1,.35,px*s);
          if(keep<=0.) break;
          vec3 g=n*s+float(o)*13.7, c=floor(g);
          for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
            vec3 id=c+vec3(i,j,k), r=h3(id);
            if(r.x>.42) continue;
            vec3 d=g-id-h3(id+7.); float size=.1+.32*r.y*r.y, l=length(d)/size;
            if(l>1.7) continue;
            float slope=l<1.?1.5*l*smoothstep(1.,.88,l):-1.1*(1.7-l)*smoothstep(1.,1.1,l);
            lean+=keep*(.35+.65*r.z)*slope*d/max(length(d),1e-4)*.5;
            fresh+=keep*step(.93,r.z)*exp(-l*1.6);
          }
          s*=1.95;
        }
        // A belt of chasms divides the old north from the smoother south.
        float belt=n.y+.12+.16*(noise(n*3.)-.5)*2.+.05*(noise(n*14.)-.5), rift=exp(-pow(belt/.03,2.))*smoothstep(.35,.6,noise(n*2.3+5.));
        lean+=vec3(0.,1.,0.)*belt/.03*rift*.7;
        vec3 m=normalize(n-(lean-n*dot(lean,n))+(vec3(fbm(n*22.),fbm(n*22.+9.),fbm(n*22.+17.))-.48)*.22);
        float tone=.78+.44*fbm(n*4.), pole=smoothstep(.62,.93,n.y+.12*(fbm(n*5.+2.)-.5));
        vec3 base=mix(vec3(.4,.385,.37)*tone,vec3(.23,.125,.085)*tone,pole*.85)*(1.+.3*min(1.,fresh));
        float day=max(0.,dot(m,sun))*smoothstep(-.06,.1,dot(n,sun));
        gl_FragColor=vec4(base*(day*2.1+.012),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

export function build({ scene, camera, light, state, info, tool, seek, item, renderer }) {
  const spec = trips[item.site], planet = globe(1, item.site), sky = stars();
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = spec.exposure;
  light.position.copy(SUN).multiplyScalar(100);
  light.intensity = 4.4;
  light.color.set(0xfff6ea);
  scene.children.find((o) => o.isHemisphereLight).intensity = spec.ambient;
  planet.material.map.anisotropy = 8;
  if (spec.tint) {
    // The map's faint reds and greys wash out under film-like tones, so only
    // its brightness is kept and the colour is matched to Voyager's picture.
    planet.material.onBeforeCompile = (shader) => {
      shader.uniforms.hue = { value: new T.Vector3(...spec.tint) };
      shader.fragmentShader = 'uniform vec3 hue;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=dot(diffuseColor.rgb,vec3(.3,.5,.2))*hue;');
    };
  }
  if (spec.rings) planet.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), SUN);
  else planet.rotation.set(0.42, spec.turn, 0, 'XYZ');
  const uniforms = { sun: { value: SUN }, tint: { value: new T.Vector3(...spec.haze) }, top: { value: spec.thick }, thin: { value: spec.thin } };
  const air = new T.Mesh(new T.SphereGeometry(spec.thick, 160, 120), new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.BackSide, blending: T.AdditiveBlending, uniforms,
    vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `varying vec3 w; uniform vec3 sun, tint; uniform float top, thin;
      void main(){
        vec3 ray=normalize(w-cameraPosition);
        float near=-dot(cameraPosition,ray); vec3 low=cameraPosition+ray*near;
        float r=length(low), k=clamp((r-1.)/(top-1.),0.,1.);
        float layers=.78+.22*sin(k*46.)*exp(-k*2.);
        float depth=exp(-k*thin)*(1.-smoothstep(.75,1.,k))*layers;
        // Fine haze throws sunlight forwards, so it blazes when backlit.
        float ahead=max(0.,dot(ray,sun)), day=smoothstep(-.35,.25,dot(low/r,sun)+ahead*.55);
        gl_FragColor=vec4(tint*depth*day*(.16+2.1*pow(ahead,5.)),1.);
      }`,
  }));
  const glare = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: T.AdditiveBlending,
    vertexShader: 'varying vec2 at; void main(){ at=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 at; void main(){ float r=length(at); gl_FragColor=vec4(vec3(1.,.96,.88)*(6.*smoothstep(.022,.012,r)+.22*exp(-r*16.)+.05*exp(-r*5.))*(1.-smoothstep(.7,1.,r)),1.); }',
  }));
  glare.scale.setScalar(150);
  // A few brighter stars give the dark half of the trip somewhere to be.
  const bright = particles(260, (r) => {
    const a = r() * Math.PI * 2, y = r() * 2 - 1, w = Math.sqrt(1 - y * y), c = new T.Color(r() > 0.3 ? 0xc4d6ff : 0xffe2bd).multiplyScalar(0.5 + 0.9 * r() ** 2);
    return [w * Math.cos(a) * 395, y * 395, w * Math.sin(a) * 395, c];
  }, 2.1, 1);
  sky.add(bright);
  scene.add(sky, planet, air, glare);
  const charon = spec.charon && charonGlobe();
  if (charon) {
    // New Horizons photographed Pluto's night by sunlight reflected off Charon.
    const shine = new T.DirectionalLight(0xb9c4d8, 0.42);
    shine.position.copy(SUN).multiplyScalar(-1).addScaledVector(new T.Vector3(0, 1, 0), 0.5);
    charon.rotation.set(0.5, 2.1, 0.25);
    charon.material.uniforms.sun.value.applyQuaternion(charon.quaternion.clone().invert());
    scene.add(charon, shine);
  }
  const rings = spec.rings && ringSheet();
  if (rings) scene.add(rings);
  // These come into view late in the flight.
  const warm = warmUp({ renderer, scene, camera }, [glare, charon, rings].filter(Boolean));
  spec.steps.forEach(([p, name]) => tool(name, () => {
    seek(p + 0.004);
    state.yaw = state.pitch = 0;
    state.playing = true;
  }));

  // The path turns about the planet from the day side to just past its shadow.
  const side = new T.Vector3().crossVectors(SUN, new T.Vector3(0, 1, 0)).normalize(), at = new T.Vector3(), UP = new T.Vector3(0, 1, 0), turnY = new T.Quaternion(), turnX = new T.Quaternion(), right = new T.Vector3(), aim = new T.Vector3();
  // Where the flight stands at `p`: camera place in `at`, screen-left in `right`.
  const stand = (p) => {
    const [swing, d, lead] = spec.path(p), wide = Math.max(1, 1.05 / camera.aspect);
    at.copy(SUN).multiplyScalar(Math.cos(swing)).addScaledVector(side, Math.sin(swing)).addScaledVector(UP, 0.16 * Math.sin(p * 3.1)).normalize().multiplyScalar(d * wide);
    right.crossVectors(at, UP).normalize();
    // A narrow screen shows less to either side, so there the gaze wanders less.
    return lead * Math.min(1, camera.aspect + 0.15);
  };
  // Charon slides in from the dark edge once Pluto's far crescent opens, and
  // settles beside Pluto on a wide screen, above it on a tall one.
  const slideCharon = (p, lead) => {
    charon.visible = p > 0.76;
    const tall = camera.aspect < 1, late = 1 - smooth(p, 0.68, 0.94);
    aim.copy(right).multiplyScalar(lead).sub(at).normalize();
    charon.position.copy(at).addScaledVector(aim, tall ? 6.2 : 3.1 - 0.7 * late).addScaledVector(right, tall ? -0.6 - 3.4 * late : -1.5 - 2.6 * late).addScaledVector(UP, tall ? 1.4 : 0.3);
  };
  return {
    duration: spec.duration,
    wheel: 4500,
    record: () => observations[item.site][0],
    update(p) {
      warm.next();
      const lead = stand(p);
      if (charon) slideCharon(p, lead);
      // Dragging orbits the planet from wherever the flight has got to.
      turnY.setFromAxisAngle(UP, -state.yaw);
      turnX.setFromAxisAngle(right, Math.max(-1.2, Math.min(1.2, state.pitch)));
      at.applyQuaternion(turnX).applyQuaternion(turnY);
      if (charon?.visible && at.distanceTo(charon.position) < CHARON * 1.6) at.sub(charon.position).setLength(CHARON * 1.6).add(charon.position);
      camera.position.copy(at);
      const bank = 0.3 * smooth(p, 0.16, 0.38) * (1 - smooth(p, 0.5, 0.78));
      right.crossVectors(at, UP).normalize();
      camera.up.copy(UP).addScaledVector(right, bank).normalize();
      camera.lookAt(aim.copy(right).multiplyScalar(lead));
      planet.rotateY(0.0004);
      glare.position.copy(camera.position).addScaledVector(SUN, 900);
      glare.quaternion.copy(camera.quaternion);
      sky.position.copy(camera.position);
      if (rings) rings.material.uniforms.back.value = smooth(-at.dot(SUN) / at.length(), 0.35, 0.95);
      const [, name, text] = spec.steps.findLast((s) => p >= s[0]);
      info(spec.code, name, text, Math.round(p * 100) + '%');
    },
  };
}
