// Star streaks around the camera while it travels between planets.
export function createStreaks(T, count = 460) {
  const position = [],
    end = [];
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2,
      radius = 9 + Math.random() ** 0.6 * 75,
      z = Math.random() * 260;
    for (const tail of [0, 1]) {
      position.push(Math.cos(angle) * radius, Math.sin(angle) * radius, z);
      end.push(tail);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geo.setAttribute('tail', new T.Float32BufferAttribute(end, 1));
  const uniforms = { warp: { value: 0 }, travel: { value: 0 } };
  const lines = new T.LineSegments(
    geo,
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `attribute float tail; uniform float warp, travel; varying float light;
        void main(){
          vec3 p=position;
          p.z=mod(p.z+travel,260.)-220.;
          light=(1.-tail)*warp*smoothstep(-220.,-120.,p.z);
          p.z-=tail*(2.+58.*warp*warp);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `varying float light;
        void main(){ gl_FragColor=vec4(.68,.84,1.,light*.62); }`,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  lines.frustumCulled = false;
  lines.visible = false;
  const forward = new T.Vector3(0, 0, -1);
  return {
    object: lines,
    update(camera, heading, warp, frames) {
      lines.visible = warp > 0.02;
      if (!lines.visible) return;
      uniforms.warp.value = warp;
      uniforms.travel.value += frames * warp * 5;
      lines.position.copy(camera.position);
      lines.quaternion.setFromUnitVectors(forward, heading);
    },
  };
}
