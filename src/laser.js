// The rover's laser: aiming at a boulder, the pulses, and the light it gives off.
import * as T from 'three';
import { BOULDER_CELL, hash } from './ground-shape.js';
import { lines } from './errands.js';
import { halo } from './errand-view.js';
import { turn } from './physics.js';

export const BEAM = 14; // metres from which it can start
const HOLD = 19, LASTS = 1.5, PULSE = 0.13; // metres it can stretch to; seconds in all and for each pulse

function createBeam(scene) {
  const map = halo();
  const beam = new T.Group(), spots = [], flat = { map, transparent: true, depthWrite: false, polygonOffset: true };
  for (const [r, c, opacity] of [[0.009, new T.Color(5, 2.6, 2.2), 1], [0.035, new T.Color(1.6, 0.25, 0.12), 0.45]]) {
    const geo = new T.CylinderGeometry(r, r, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    beam.add(new T.Mesh(geo, new T.MeshBasicMaterial({ color: c, opacity, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false })));
  }
  const flash = new T.Sprite(new T.SpriteMaterial({ map, color: new T.Color(4, 2.2, 1.3), blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
  beam.visible = flash.visible = false;
  beam.children.forEach((o) => (o.frustumCulled = false));
  scene.add(beam, flash);
  const soot = new T.MeshBasicMaterial({ ...flat, color: 0x080605, polygonOffsetFactor: -5, polygonOffsetUnits: -12 }), cleaned = new Map(), dustless = new T.MeshStandardMaterial({ ...flat, roughness: 1, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const disc = new T.CircleGeometry(1, 20);
  // Never seen, but it lets the shaders of the marks be ready before the first shot.
  const first = new T.Group();
  first.add(new T.Mesh(disc, soot), new T.Mesh(disc, dustless));
  first.visible = false;
  scene.add(first);
  return {
    show(from, to, power) {
      beam.visible = flash.visible = power > 0;
      if (!beam.visible) return;
      beam.position.copy(from);
      beam.lookAt(to);
      beam.scale.set(power, power, from.distanceTo(to));
      flash.position.copy(to).lerp(from, 0.012);
      flash.scale.setScalar(0.3 + 0.5 * power * Math.random());
    },
    /** The pulses blow the dust away: the rock's own colour shows, with a dark mark in the middle. */
    scorch(at, normal, color) {
      if (!cleaned.has(color)) cleaned.set(color, Object.assign(dustless.clone(), { color: new T.Color(color) }));
      if (spots.length > 23) scene.remove(spots.shift());
      const mark = new T.Group(), bare = new T.Mesh(disc, cleaned.get(color)), dark = new T.Mesh(disc, soot);
      bare.scale.setScalar(0.42);
      dark.scale.setScalar(0.13);
      dark.position.z = 0.006;
      mark.add(bare, dark);
      spots.push(mark);
      mark.position.copy(at).addScaledVector(normal, 0.02);
      mark.lookAt(at.clone().addScaledVector(normal, 5));
      scene.add(mark);
    },
  };
}

/** The topmost part of a model's front half, in its own space: where the laser sits. */
function crown(root) {
  const v = new T.Vector3(), spots = [], back = new T.Matrix4();
  root.updateWorldMatrix(true, true);
  back.copy(root.matrixWorld).invert();
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const at = mesh.geometry.attributes.position;
    for (let i = 0; i < at.count; i += 3) spots.push(v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(back).clone());
  });
  const front = spots.filter((p) => p.z > 0.3), top = front.reduce((y, p) => Math.max(y, p.y), -Infinity), high = front.filter((p) => p.y > top - 0.12);
  return high.reduce((sum, p) => sum.add(p), new T.Vector3()).divideScalar(high.length);
}

const [FROM, TO] = [380, 800]; // nanometres on the chart
const STRONG = 0.55;
/** Draws the light of a rock, line by line, as the laser works. What it is rich in stands out. */
function drawSpectrum(canvas, seed, glow, done) {
  const { width: w, height: h } = canvas, ctx = canvas.getContext('2d'), base = h - 24;
  ctx.fillStyle = '#070b13';
  ctx.fillRect(0, 0, w, h);
  const bright = lines.map(([nm, name], i) => ({ x: ((nm - FROM) / (TO - FROM)) * w, name, tall: glow[i] * (0.9 + 0.2 * hash(Math.round(seed * 1e4), i, 5)) * done, strong: glow[i] >= STRONG }));
  const rainbow = ctx.createLinearGradient(0, 0, w, 0);
  [[0, '#7a5cff'], [0.16, '#4f7dff'], [0.27, '#36d3e8'], [0.38, '#53e07a'], [0.48, '#ffe15a'], [0.58, '#ff9d48'], [0.7, '#ff5a48'], [1, '#8f2a30']].forEach(([at, c]) => rainbow.addColorStop(at, c));
  ctx.beginPath();
  ctx.moveTo(0, base);
  for (let x = 0; x <= w; x++) {
    let y = 0.035 + 0.03 * Math.random();
    for (const b of bright) y += b.tall * Math.exp(-(((x - b.x) / 2.6) ** 2));
    ctx.lineTo(x, base - y * (h - 58));
  }
  ctx.lineTo(w, base);
  ctx.fillStyle = rainbow;
  ctx.fill();
  ctx.textAlign = 'center';
  for (const b of bright) {
    if (done < 0.55) break;
    ctx.font = b.strong ? '700 21px system-ui' : '500 13px system-ui';
    ctx.fillStyle = b.strong ? '#ffe0a0' : '#8fa3c0';
    ctx.fillText(b.name, Math.max(17, b.x), base - b.tall * (h - 58) - 8);
  }
  ctx.fillStyle = '#9fb3cf';
  ctx.font = '13px system-ui';
  ctx.fillText('빛의 파장 380–800 nm', w / 2, h - 7);
}

/** Analyses one boulder at a time. `burst` throws sparks and dust; `made` tells what a rock is made of. */
export function createSurvey(scene, shape, rover, burst, made) {
  const beam = createBeam(scene), ray = new T.Raycaster(), from = new T.Vector3(), at = new T.Vector3(), out = new T.Vector3(), pose = new T.Matrix4();
  let mast = null;
  let job = null;
  const eye = () => {
    const { root } = rover.model;
    root.updateMatrixWorld();
    return from.copy(mast).applyMatrix4(root.matrixWorld);
  };
  /** The boulder, if the rover is near and faces it. */
  function aimed(rock) {
    const b = rover.body, dir = turn(b.q, [0, 0, 1]), dx = rock.x - b.at[0], dz = rock.z - b.at[2], d = Math.hypot(dx, dz) || 0.01;
    return d < BEAM && (dx * dir[0] + dz * dir[2]) / d > 0.5 ? { rock, d } : null;
  }
  function nearest() {
    const b = rover.body, ci = Math.floor(b.at[0] / BOULDER_CELL), cj = Math.floor(b.at[2] / BOULDER_CELL);
    let best = null;
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const rock = shape.rock(ci + i, cj + j), hit = rock && aimed(rock);
        if (hit && (!best || hit.d < best.d)) best = hit;
      }
    return best;
  }
  /** Finds where a line from the mast meets the stone as it is drawn. */
  function strike(rock) {
    at.set(rock.x, rock.y + rock.r * rock.flat * 0.4, rock.z);
    out.copy(eye()).sub(at).normalize();
    ray.set(from, out.clone().negate());
    // The stones are laid out anew as the visitor moves, so old bounds are stale.
    const stones = scene.children.filter((o) => o.isInstancedMesh && o.castShadow);
    stones.forEach((o) => (o.boundingSphere = null));
    const [hit] = ray.intersectObjects(stones, false);
    if (!hit) return void at.addScaledVector(out, rock.r * 0.6);
    at.copy(hit.point);
    hit.object.getMatrixAt(hit.instanceId, pose);
    out.copy(hit.face.normal).transformDirection(pose);
  }
  return {
    aimed,
    /** The rover has arrived: finds where its laser sits. */
    fit: () => (mast = crown(rover.model.root)),
    get busy() { return !!job; },
    /** Starts on the offered boulder, or on the nearest one ahead. */
    start(offer) {
      const found = offer ?? nearest();
      if (!found) return null;
      strike(found.rock);
      job = { rock: found.rock, kind: made(found.rock), t: 0, next: 0 };
      return found.rock;
    },
    stop() {
      job = null;
      beam.show(from, at, 0);
    },
    /** Returns news once: `{ rock, kind, d }` when done, `{ lost }` when out of reach. */
    update(dt, canvas) {
      if (!job) return null;
      const d = eye().distanceTo(at), { rock, kind } = job;
      job.t += dt;
      if (d > HOLD || rover.body.tilt > 1.3) return this.stop(), { lost: true };
      beam.show(from, at, 0.55 + 0.45 * Math.cos((job.t / PULSE) * Math.PI * 2));
      if (job.t < job.next) return null;
      job.next += PULSE;
      burst(at.toArray(), 9, 1.5, true);
      drawSpectrum(canvas, rock.kind, kind.glow, Math.min(1, job.t / LASTS));
      if (job.t < LASTS) return null;
      this.stop();
      beam.scorch(at, out, kind.fresh);
      burst(at.toArray(), 5, 0.3, false);
      return { rock, kind, d };
    },
  };
}
