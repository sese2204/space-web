// The five pictures behind the birthday cards. Each is taken from the trip's own
// scene, and the date seeds every choice, so one birthday always looks the same.
import * as T from 'three';
import { clamp, random } from './voyage.js';
import { NOISE_GLSL } from './shaders.js';
import { direction, flare, starColor } from './lightride.js';
import { skyFrame } from './starlight.js';
import { CARD } from './birth-card.js';

const [W, H] = CARD;
const TAU = Math.PI * 2;
const mix = T.MathUtils.lerp;
const HORIZON = -0.16; // where the ground starts, from -1 at the bottom to 1
const LABEL = '600 36px "Space Grotesk", system-ui, sans-serif';
const GLOW = { Venus: ['#fff4d6', 1], Jupiter: ['#ffe3bd', 0.86], Saturn: ['#f6d48f', 0.66], Mars: ['#ff8f56', 0.7], Mercury: ['#e2d2c4', 0.55] };

const vector = ([x, y, z]) => new T.Vector3(x, y, z);

/** A soft light painted on a 2D canvas. */
function glow(ctx, x, y, radius, color, strength = 1) {
  const paint = ctx.createRadialGradient(x, y, 0, x, y, radius);
  for (const [at, alpha] of [[0, 1], [0.08, 0.72], [0.2, 0.26], [0.5, 0.06], [1, 0]])
    paint.addColorStop(at, 'rgba(' + color.map((c) => Math.round(c * 255)).join() + ',' + alpha * strength + ')');
  ctx.fillStyle = paint;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function dot(ctx, x, y, radius, color, strength) {
  ctx.fillStyle = 'rgba(' + color.map((c) => Math.round(c * 255)).join() + ',' + strength + ')';
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

/** Four thin rays, as a bright star shows in a telescope. */
function rays(ctx, x, y, length, color) {
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const paint = ctx.createLinearGradient(x - dx * length, y - dy * length, x + dx * length, y + dy * length);
    paint.addColorStop(0, color + '00');
    paint.addColorStop(0.5, color + 'e0');
    paint.addColorStop(1, color + '00');
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.ellipse(x, y, dx ? length : 2.2, dy ? length : 2.2, 0, 0, TAU);
    ctx.fill();
  }
}

function label(ctx, text, x, y, align = 'center') {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.font = LABEL;
  ctx.textAlign = align;
  ctx.shadowColor = '#02040a';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#fff';
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Aims a very wide lens so that everything named stands above the horizon. */
export function aimSky(places) {
  const turns = places.map((s) => s.azimuth).sort((a, b) => a - b);
  // Look at the middle of the smallest arc that holds them all; south when empty.
  let from = 180, arc = 0;
  if (turns.length) {
    const gaps = turns.map((a, i) => (i ? a - turns[i - 1] : a + 360 - turns.at(-1)));
    const widest = gaps.indexOf(Math.max(...gaps));
    from = turns[widest];
    arc = 360 - gaps[widest];
  }
  const azimuth = T.MathUtils.degToRad(from + (turns.length ? arc / 2 : 0));
  for (let reach = 0.62; ; reach *= 1.05) {
    const altitude = 2 * Math.atan((-HORIZON * reach * (H / W)) / 2);
    const ahead = vector([Math.cos(altitude) * Math.sin(azimuth), Math.sin(altitude), -Math.cos(altitude) * Math.cos(azimuth)]),
      right = vector([Math.cos(azimuth), 0, Math.sin(azimuth)]),
      up = new T.Vector3().crossVectors(right, ahead);
    // Stereographic: a whole evening sky fits without stretched edges.
    const project = (at) => {
      const k = 2 / (1 + at.dot(ahead)) / reach;
      return [at.dot(right) * k, (at.dot(up) * k * W) / H];
    };
    const fits = places.every((s) => {
      const [x, y] = project(vector(s.at));
      return Math.abs(x) < 0.8 && y < 0.66;
    });
    if (fits || reach > 6) return { ahead, right, up, reach, project };
  }
}

export function createPortraits({ renderer, scene, camera, light, ambient, sun, unit, heavens, goal, catalogue, moon, jupiter, saturn, lightMoon, restore }) {
  const lens = new T.PerspectiveCamera(40, W / H, 0.1, 2000),
    halo = flare('#e2e6f2', 0.9);
  halo.mesh.material.depthTest = true; // so the moon covers its bright middle
  halo.mesh.material.fragmentShader = `uniform vec3 tint; uniform float power; varying vec2 p;
    void main(){ float r=length(p); if(r>1.) discard; gl_FragColor=vec4(tint*power*pow(1.-r,3.),1.); }`;
  const [dome] = heavens.group.children;
  // The night over Seoul, seen through the lens above.
  const night = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        sky: dome.material.uniforms.sky, frame: { value: new T.Matrix3() }, reach: { value: 1 }, seed: { value: 0 },
        ahead: { value: new T.Vector3() }, right: { value: new T.Vector3() }, up: { value: new T.Vector3() },
      },
      vertexShader: 'varying vec2 at; void main(){ at=position.xy; gl_Position=vec4(at,0.,1.); }',
      fragmentShader: `precision highp float; varying vec2 at; uniform samplerCube sky; uniform mat3 frame;
        uniform float reach, seed; uniform vec3 ahead, right, up;` + NOISE_GLSL + `
        void main(){ vec2 q=at*reach*vec2(1.,${(H / W).toFixed(3)}); float r=dot(q,q);
          vec3 p=(4.*(q.x*right+q.y*up)+(4.-r)*ahead)/(4.+r);
          float high=asin(clamp(p.y,-1.,1.));
          vec2 way=normalize(p.xz);
          vec3 c=pow(textureCube(sky,p*frame).rgb,vec3(.8))*1.25*smoothstep(-.02,.5,high);
          c+=mix(vec3(.10,.17,.30),vec3(.012,.025,.075),smoothstep(0.,.75,high));
          c+=vec3(.42,.25,.13)*exp(-max(0.,high)*11.)*(.55+.6*fbm(vec3(way*1.6,seed)));
          // Two ridges stand below 2 degrees, so they never hide a planet.
          float far=.032*fbm(vec3(way*7.,seed+3.)), near=.03*fbm(vec3(way*13.,seed+9.))-.022;
          float edge=.0016*reach;
          c=mix(vec3(.045,.06,.10),c,smoothstep(far-edge,far+edge,high));
          c=mix(vec3(.010,.015,.03),c,smoothstep(near-edge,near+edge,high));
          c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;
          gl_FragColor=vec4(c,1.); }`,
    }),
  );
  night.frustumCulled = false;
  night.visible = halo.mesh.visible = false;
  scene.add(night, halo.mesh);

  function shine(x, y, z) {
    sun.set(x, y, z).normalize();
    light.position.copy(sun).multiplyScalar(100);
  }
  /** Lights the moon as it was lit that night, wherever it stands in the picture. */
  function phaseLight(phase) {
    const { x, z } = moon.group.position,
      bearing = Math.atan2(x, -z) + T.MathUtils.degToRad(phase.angle);
    shine(Math.sin(bearing), 0.1, -Math.cos(bearing));
    // A full moon has no shadows to give it shape, so it is allowed to shine.
    const full = clamp((phase.lit - 0.8) / 0.2);
    lightMoon(phase, 1, 0.12, 1 + 0.9 * full);
    halo.mesh.position.copy(moon.group.position);
    halo.uniforms.power.value = 0.25 * phase.lit + 0.65 * full;
  }

  const setUp = {
    moon({ phase, star }, rng) {
      heavens.face(direction(star.ra, star.dec).negate());
      moon.group.visible = halo.mesh.visible = true;
      moon.group.position.set(mix(-0.14, 0.14, rng()), 0.46, -3.95);
      halo.uniforms.size.value = 1.75;
      phaseLight(phase);
    },
    star({ phase, star }, rng) {
      heavens.face(direction(star.ra, star.dec));
      goal.group.visible = moon.group.visible = halo.mesh.visible = true;
      halo.uniforms.size.value = 0.55;
      const side = rng() < 0.5 ? -1 : 1;
      goal.tint.copy(tintOf(star));
      goal.group.position.set(side * mix(0.4, 0.8, rng()), mix(0.95, 1.3, rng()), -6.2);
      goal.group.scale.setScalar(mix(0.95, 1.35, rng()));
      goal.time.value = rng() * 900; // its own spots and streamers
      moon.group.position.set(-side * mix(0.42, 0.56, rng()), mix(0.02, 0.14, rng()), -4.1);
      moon.group.scale.setScalar(0.34);
      phaseLight(phase);
    },
    sky({ ms, nightSky }, rng) {
      heavens.group.visible = false;
      night.visible = true;
      const aim = aimSky(nightSky),
        u = night.material.uniforms;
      for (const key of ['ahead', 'right', 'up']) u[key].value.copy(aim[key]);
      u.reach.value = aim.reach;
      u.seed.value = rng() * 50;
      const axes = skyFrame(ms).map(vector);
      u.frame.value.setFromMatrix4(new T.Matrix4().makeBasis(...axes));
      return aim;
    },
    giant({ star }, rng, { planet }) {
      heavens.face(direction(star.ra, star.dec).negate());
      const side = rng() < 0.5 ? -1 : 1;
      ambient.intensity = 0.05;
      if (planet === 'jupiter') {
        jupiter.group.visible = true;
        jupiter.group.position.set(side * mix(0.3, 0.55, rng()), mix(0.5, 0.62, rng()), -3.5);
        jupiter.mesh.rotation.y = rng() * TAU;
        shine(-side * 0.9, 0.35, 0.75);
      } else {
        saturn.group.visible = true;
        saturn.group.position.set(side * 0.12, 0.62, -5.9);
        saturn.group.rotation.set(mix(0.24, 0.42, rng()), 0, -side * mix(0.2, 0.42, rng()));
        shine(-side * 0.8, 0.4, 0.8);
      }
    },
    next({ star }) {
      // Seen from the next star, looking back along the way the light is coming.
      const { ra, dec } = star.next ?? star;
      heavens.face(direction(ra, dec).negate());
    },
  };

  const rgb = (color) => color.toArray();
  function tintOf({ ra, dec }) {
    const same = catalogue.find((c) => Math.abs(c[0] - ra) < 0.02 && Math.abs(c[1] - dec) < 0.2);
    return starColor(same?.[3] ?? 0.6);
  }

  const finish = {
    sky(ctx, day, rng, aim) {
      const put = (at) => {
        const [x, y] = aim.project(at);
        return [((x + 1) / 2) * W, ((1 - y) / 2) * H];
      };
      const axes = skyFrame(day.ms).map(vector);
      ctx.globalCompositeOperation = 'lighter';
      for (const [ra, dec, mag, index] of catalogue) {
        const d = direction(ra, dec),
          at = axes[0].clone().multiplyScalar(d.x).addScaledVector(axes[1], d.y).addScaledVector(axes[2], d.z);
        if (at.y < 0.05) continue;
        const [x, y] = put(at);
        if (x < 0 || x > W || y < 0 || y > H) continue;
        const bright = clamp((6.2 - mag) / 6.5, 0.05, 1.1),
          tint = rgb(starColor(index)),
          haze = clamp(at.y * 3, 0.2, 1);
        const strength = Math.min(1, (0.35 + bright) * haze);
        // Thousands of faint stars: a plain dot looks the same and costs far less.
        if (bright < 0.3) dot(ctx, x, y, 0.9 + 2.2 * bright, tint, strength);
        else glow(ctx, x, y, 3.5 + 20 * bright ** 1.7, tint, strength);
      }
      for (const s of day.nightSky) {
        const [x, y] = put(vector(s.at));
        if (s.id === 'Moon') drawMoon(ctx, x, y, day.phase);
        else {
          const [hex, power] = GLOW[s.id];
          glow(ctx, x, y, 150 * power, rgb(new T.Color().setStyle(hex, T.LinearSRGBColorSpace)));
          glow(ctx, x, y, 34 * power, [1, 1, 1]);
          rays(ctx, x, y, 92 * power, hex);
        }
        label(ctx, s.label, clamp(x, 80, W - 80), y > 170 ? y - 46 : y + 72);
      }
    },
    next(ctx, day, rng) {
      const { next } = day.star;
      const side = rng() < 0.5 ? -1 : 1,
        x = (u) => W / 2 + side * u * W;
      const start = [x(-0.33), 645],
        bend = [x(mix(-0.12, 0.02, rng())), mix(300, 380, rng())],
        end = [x(0.23), mix(270, 330, rng())];
      const along = (t) => start.map((s, i) => (1 - t) ** 2 * s + 2 * t * (1 - t) * bend[i] + t * t * end[i]);
      // Nearby light years look longer, so the last few before the star open up.
      const total = next ? next.distance : day.age * 1.2,
        near = total * 0.16;
      const place = (ly) => 1 - ((total - ly) / (total - ly + near)) * (1 + near / total);
      const now = clamp(place(day.age), 0, 1),
        tint = rgb(tintOf(next ?? day.star)).map((c) => c ** 1.8);
      ctx.globalCompositeOperation = 'lighter';
      const STEPS = 160;
      for (let i = 0; i < STEPS; i++) {
        const t = i / STEPS,
          [ax, ay] = along(t),
          [bx, by] = along((i + 1) / STEPS);
        const done = t < now;
        ctx.lineCap = 'round';
        for (const [width, alpha] of done ? [[26, 0.035], [10, 0.09], [2.6, 0.85]] : [[1.6, 0.3]]) {
          ctx.lineWidth = width * (0.45 + 1.1 * t);
          ctx.strokeStyle = 'rgba(' + (done ? '255,222,170,' : '170,200,245,') + alpha * (done ? 0.35 + 0.65 * (t / Math.max(now, 0.01)) : 1) + ')';
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
      }
      for (let ly = 1; ly < total; ly++) {
        const t = place(ly),
          [px, py] = along(t),
          r = 1.6 + 5.4 * t * t;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, TAU);
        ctx.lineWidth = 2;
        ctx.fillStyle = ctx.strokeStyle = ly <= day.age ? '#ffe6b8' : '#b9d2f8b0';
        if (ly <= day.age) ctx.fill();
        else ctx.stroke();
      }
      glow(ctx, ...start, 70, [1, 0.88, 0.66]);
      label(ctx, '태양 · 지구', start[0], start[1] + 58);
      if (next) {
        glow(ctx, ...end, 420, tint, 0.9);
        glow(ctx, ...end, 150, tint);
        glow(ctx, ...end, 60, [1, 1, 1]);
        rays(ctx, ...end, 300, '#ffffff');
        label(ctx, next.name, clamp(end[0], 190, W - 190), end[1] - 104);
      }
      const head = along(now);
      if (day.age >= 0.1) {
        glow(ctx, ...head, 90, [1, 0.86, 0.6]);
        glow(ctx, ...head, 26, [1, 1, 1]);
        label(ctx, '지금', head[0] + side * 26, head[1] + 66);
      }
    },
  };

  /** Takes one picture. The scene is put back before the browser can show it. */
  function shoot(card, day) {
    const ratio = renderer.getPixelRatio(),
      size = renderer.getSize(new T.Vector2()),
      facing = heavens.group.quaternion.clone(),
      tint = goal.tint.clone();
    const kept = [moon, jupiter, saturn].map(({ group }) => [group, group.rotation.clone()]);
    const ours = [heavens.group, light, ambient];
    for (const object of scene.children) object.visible = ours.includes(object);
    const rng = random((Math.abs(Math.floor(day.ms / 86400000)) % 99991) + 17 + card.id.length * 7);
    rng();
    const aim = setUp[card.id](day, rng, card);
    unit.value = H / 900;
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.render(scene, lens);
    const view = document.createElement('canvas');
    [view.width, view.height] = CARD;
    const ctx = view.getContext('2d');
    ctx.drawImage(renderer.domElement, 0, 0); // only readable right after drawing
    finish[card.id]?.(ctx, day, rng, aim);

    for (const object of scene.children) object.visible = true;
    night.visible = halo.mesh.visible = false;
    for (const [group, rotation] of kept) group.rotation.copy(rotation);
    moon.group.scale.setScalar(1);
    goal.group.scale.setScalar(1);
    goal.tint.copy(tint);
    heavens.group.quaternion.copy(facing);
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.x, size.y, false);
    restore();
    renderer.render(scene, camera);
    return view;
  }
  return { shoot };
}

/** A small moon with that night's phase, lit from the side where the sun set or will rise. */
function drawMoon(ctx, x, y, phase) {
  const R = 30,
    waxing = phase.angle < 180;
  glow(ctx, x, y, 190, [0.86, 0.9, 1], 0.25 + 0.6 * phase.lit);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.translate(x, y);
  ctx.rotate(waxing ? 0.6 : Math.PI - 0.6);
  ctx.fillStyle = '#1b2436';
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fffaf0';
  ctx.beginPath();
  ctx.arc(0, 0, R, -Math.PI / 2, Math.PI / 2);
  ctx.ellipse(0, 0, R * Math.abs(1 - 2 * phase.lit), R, 0, Math.PI / 2, -Math.PI / 2, phase.lit < 0.5);
  ctx.fill();
  ctx.restore();
}
