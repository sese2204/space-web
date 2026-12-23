import * as T from 'three';

// Earth's pixel in the 1800 x 1782 PIA23645 reprocessing.
const size = [1800, 1782];
const dot = [1070.5 / size[0], 1 - 926.5 / size[1]];

// A full-screen reveal of the real 1990 photograph. It opens on a single point
// of light, then pulls back until the whole frame surrounds it.
export function paleDot() {
  const map = new T.TextureLoader().load('./media/PIA23645.webp');
  const uniforms = {
    map: { value: map },
    screen: { value: new T.Vector2(1, 1) },
    center: { value: new T.Vector2(...dot) },
    span: { value: new T.Vector2(1, 1) },
    dark: { value: 0 },
    spark: { value: 0 },
    photo: { value: 0 },
    ring: { value: 0 },
  };
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
        uniform sampler2D map;
        uniform vec2 screen, center, span;
        uniform float dark, spark, photo, ring;
        void main(){
          vec2 uv=center+(gl_FragCoord.xy/screen-.5)*span;
          vec3 col=texture2D(map,uv).rgb*photo;
          vec2 earth=(vec2(${dot[0].toFixed(5)},${dot[1].toFixed(5)})-uv)/span*screen;
          float px=length(earth)/min(screen.x,screen.y);
          col+=vec3(.66,.84,1.)*spark*(exp(-px*px*260000.)+.16*exp(-px*160.));
          float line=1.-smoothstep(0.,.0016,abs(px-.034));
          col=mix(col,vec3(.72,.89,1.),line*ring);
          gl_FragColor=vec4(col,dark);
        }`,
    }),
  );
  quad.frustumCulled = false;
  quad.renderOrder = 10;
  return {
    quad,
    /** k runs 0..1 from the last look at the probe to the complete photograph. */
    update(k, fade, canvas) {
      quad.visible = k > 0 && fade > 0;
      if (!quad.visible) return;
      const { width: w, height: h } = canvas;
      const s = T.MathUtils.smoothstep;
      const back = s(k, 0.4, 1);
      const zoom = 13 ** (1 - back);
      const cover = Math.max(w / size[0], h / size[1]) * zoom;
      const span = [w / size[0] / cover, h / size[1] / cover];
      const clamp = (v, half) => Math.min(1 - half, Math.max(half, v));
      uniforms.screen.value.set(w, h);
      uniforms.span.value.fromArray(span);
      uniforms.center.value.set(clamp(dot[0], span[0] / 2), clamp(dot[1], span[1] / 2));
      uniforms.dark.value = s(k, 0, 0.16) * fade;
      uniforms.spark.value = s(k, 0.14, 0.3) * (1 - 0.55 * s(k, 0.55, 0.9));
      uniforms.photo.value = s(k, 0.36, 0.68);
      uniforms.ring.value = 0.75 * s(k, 0.86, 1);
    },
  };
}
