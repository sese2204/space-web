// Thrown dust, sparks and the marks left in the ground.
import * as T from 'three';

export function createDust(planet, count = 1400) {
  const at = new Float32Array(count * 3), look = new Float32Array(count * 4), hue = new Float32Array(count * 3);
  const alphas = new Float32Array(count), rise = new Float32Array(count); // upward pull on smoke
  const v = new Float32Array(count * 3), born = new Float32Array(count * 4); // age, life, size, growth
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(at, 3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('look', new T.BufferAttribute(look, 4).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('hue', new T.BufferAttribute(hue, 3).setUsage(T.DynamicDrawUsage));
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tall: { value: 900 } },
    vertexShader: `attribute vec4 look; attribute vec3 hue; varying vec4 l; varying vec3 c; uniform float tall;
      void main(){ l=look; c=hue; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=min(420.,look.x*tall/max(.4,-p.z)); }`,
    fragmentShader: `varying vec4 l; varying vec3 c; float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){ vec2 p=gl_PointCoord*2.-1.; float r=dot(p,p); if(r>1.) discard;
        float puff=mix(1.,.35+1.1*n(p*2.4+l.z*40.),l.w); gl_FragColor=vec4(c*(1.+.25*-p.y*l.w),l.y*pow(1.-r,1.4)*puff);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  const soil = new T.Color(planet.dust).multiplyScalar(planet.drag > 1 ? 0.95 : planet.drag ? 1.15 : 0.85), hot = new T.Color(4, 1.7, 0.5), soot = new T.Color(0.035, 0.032, 0.03), rubble = soil.clone().multiplyScalar(0.3);
  let next = 0;
  return {
    points,
    throw(x, y, z, vx, vy, vz, { life = 2, size = 0.5, grow = 1.5, alpha = 0.35, spark = false, smoke = false, chip = false } = {}) {
      // Splinters of stone fly like sparks, but dark.
      const i = next, solid = spark || chip;
      next = (next + 1) % count;
      at.set([x, y, z], i * 3);
      v.set([vx, vy, vz], i * 3);
      look.set([size, alpha, Math.random(), solid ? 0 : 1], i * 4);
      (spark ? hot : smoke ? soot : chip ? rubble : soil).toArray(hue, i * 3);
      born.set([0, life, size, solid ? -1 : grow], i * 4);
      alphas[i] = alpha;
      rise[i] = smoke ? 1.6 : 0;
    },
    update(dt, height, screen) {
      mat.uniforms.tall.value = screen;
      // Without air, grains fly on clean arcs; with air they hang and drift.
      const air = planet.drag ? Math.exp(-dt * (planet.drag > 1 ? 3.2 : 1.5)) : 1;
      for (let i = 0; i < count; i++) {
        const b = i * 4, k = i * 3;
        if (born[b] >= born[b + 1]) { look[b + 1] = 0; continue; }
        born[b] += dt;
        const spark = born[b + 3] < 0, age = Math.min(1, born[b] / born[b + 1]);
        v[k + 1] -= planet.gravity * dt * (planet.drag && !spark ? 0.12 : 1);
        v[k + 1] += rise[i] * dt;
        if (!spark) for (let j = 0; j < 3; j++) v[k + j] *= air;
        for (let j = 0; j < 3; j++) at[k + j] += v[k + j] * dt;
        if (v[k + 1] < 0 && at[k + 1] < height(at[k], at[k + 2])) { v[k] = v[k + 1] = v[k + 2] = 0; if (!planet.drag) born[b] = born[b + 1]; }
        look[b] = born[b + 2] + (spark ? 0 : born[b + 3] * age * (planet.drag ? 1 : 0.35));
        look[b + 1] = alphas[i] * (1 - age) * Math.min(1, age * 14 + 0.2);
      }
      for (const a of Object.values(geo.attributes)) a.needsUpdate = true;
    },
  };
}

/** Pressed marks: wheel ruts with tread bars, or boot prints. */
export function createTracks(count = 5200) {
  const geo = new T.BufferGeometry(), spots = new Float32Array(count * 12), uv = new Float32Array(count * 8), index = [];
  for (let i = 0; i < count; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  geo.setAttribute('position', new T.BufferAttribute(spots, 3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2).setUsage(T.DynamicDrawUsage));
  geo.setIndex(index);
  const mesh = new T.Mesh(geo, new T.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: T.DoubleSide,
    vertexShader: 'varying vec2 u; varying float far; void main(){ u=uv; vec4 p=modelViewMatrix*vec4(position,1.); far=-p.z; gl_Position=projectionMatrix*p; }',
    fragmentShader: `varying vec2 u; varying float far; void main(){ float x=abs(u.x*2.-1.); float edge=smoothstep(1.,.82,x);
      // Loose soil slumps back into the marks of the treads, here more than there.
      float slump=.5+.5*sin(u.y*2.3+sin(u.y*5.1+x*2.)*1.4), bars=smoothstep(.1,.9,abs(fract(u.y*13.+x*x*.35)-.5)*2.); bars=mix(bars,.5,max(.35+.5*slump,smoothstep(4.,14.,far)));
      gl_FragColor=vec4(vec3(.02,.012,.008),edge*(.15+.13*bars)*(1.-smoothstep(60.,130.,far))); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  let next = 0;
  return {
    mesh,
    /** One quad: from a to b, `half` metres to each side. */
    press(a, b, half, height, along) {
      const dx = b[0] - a[0], dz = b[1] - a[1], n = Math.hypot(dx, dz) || 1, sx = (-dz / n) * half, sz = (dx / n) * half;
      [[a, -1], [a, 1], [b, -1], [b, 1]].forEach(([p, s], k) => {
        const x = p[0] + sx * s, z = p[1] + sz * s;
        spots.set([x, height(x, z) + 0.012, z], (next * 4 + k) * 3);
        uv.set([s * 0.5 + 0.5, along + (k > 1 ? n : 0)], (next * 4 + k) * 2);
      });
      next = (next + 1) % count;
      geo.attributes.position.needsUpdate = geo.attributes.uv.needsUpdate = true;
    },
  };
}

/** Exhaust and rotor wash blow the ground away below a flyer. */
export function scour(dust, height, planet, b, craft, rotor, dt) {
  const gap = b.at[1] - height(b.at[0], b.at[2]), reach = rotor ? 3.5 : 24, wash = rotor ? (b.landed ? 0 : 0.5) : b.thrust;
  if (gap >= reach || wash <= 0.05) return;
  const n = (1 - gap / reach) * wash * dt * (rotor ? 90 : 420);
  for (let i = 0; i < n + Math.random() - 0.5; i++) {
    const a = Math.random() * 6.283, r = craft.stand * (0.3 + Math.random() * 0.7), v = (rotor ? 2 : 7) * (0.5 + Math.random());
    const x = b.at[0] + Math.cos(a) * r, z = b.at[2] + Math.sin(a) * r;
    dust.throw(x, height(x, z) + 0.06, z, Math.cos(a) * v, Math.random() * v * 0.22, Math.sin(a) * v, { life: 1 + Math.random() * 1.6, size: 0.25 * craft.stand ** 0.5, grow: planet.drag ? 2 : 0.8, alpha: planet.drag ? 0.3 : 0.2 });
  }
}
