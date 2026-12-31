// Weightless flight in any direction, and glowing things to find on the way.
import * as T from 'three';
import { createControls, pads } from './controls.js';
import { createSeeker, metres } from './seeker.js';
import { createDeal } from './deal.js';

const FORWARD = new T.Vector3(0, 0, -1);

const TURN = 0.0026; // radians per pixel
const LEVEL = 4; // how briskly the view levels out, per second

/** `ground`: `{ up, pitch }` of the view that counts as level; without it, level is the scene's own. */
export function createDrift({ root, canvas, signal, camera, tool, thrust, top, state, ground }) {
  const stage = root.querySelector('.voyage'), look = { yaw: 0, pitch: 0, zoom: 1, dx: 0, dy: 0, looked: 0, inside: () => true };
  stage.insertAdjacentHTML('beforeend', pads);
  const controls = createControls(root, canvas, signal, look);
  const at = new T.Vector3(), v = new T.Vector3(), turn = new T.Vector3(), push = new T.Vector3(), side = new T.Vector3(), q = new T.Quaternion(), step = new T.Quaternion();
  let free = false, level = 0, touched = false;
  const stop = () => (v.set(0, 0, 0), turn.set(0, 0, 0));
  tool('정지', stop);
  controls.press('KeyX', stop);
  const hold = tool('관성 비행', () => {
    free = !free;
    hold.setAttribute('aria-pressed', String(free));
  });
  hold.setAttribute('aria-pressed', 'false');
  tool('수평 맞추기', () => (level = LEVEL));
  controls.press('KeyR', () => (level = LEVEL));
  const goal = new T.Quaternion(), aim = new T.Matrix4(), ahead = new T.Vector3(), UP = ground?.up || new T.Vector3(0, 1, 0);
  return {
    at, v, q, stop,
    /** Hands off again, as on arrival. */
    rest: () => (stop(), (touched = false)),
    get touched() { return touched; },
    get assisted() { return !free; },
    climbing: false,
    /** What the pilot is doing right now; empty when hands are off. */
    hands: '',
    looking: 0,
    face(x, y, z) {
      q.setFromRotationMatrix(aim.lookAt(at, ahead.set(x, y, z), camera.up));
    },
    /** Levels the view as the button does, but gently. */
    settle: () => (level = LEVEL / 5),
    update(dt) {
      const input = controls.read();
      this.climbing = !!input.up;
      this.hands = input.x || input.y || input.up || input.turn ? [input.x, input.y, input.up, input.turn].map((n) => Math.round(n * 2)).join() : '';
      // Tilting a phone arrives through the shared view angles. So do drags,
      // which this view reads by itself.
      if (performance.now() - look.looked > 1500) {
        look.dx -= state.yaw / TURN;
        look.dy -= state.pitch / TURN;
      }
      state.yaw = state.pitch = 0;
      this.looking = Math.hypot(look.dx, look.dy);
      touched ||= !!(input.x || input.y || input.up);
      // Turning keeps a little momentum, so the view glides instead of snapping.
      const drag = 1 / Math.max(dt, 0.004);
      turn.x += (-look.dy * TURN * drag - turn.x) * (1 - Math.exp(-14 * dt));
      turn.y += (-look.dx * TURN * drag - turn.y) * (1 - Math.exp(-14 * dt));
      turn.z += (input.turn * 1.3 - turn.z) * (1 - Math.exp(-4 * dt));
      if (look.dx || look.dy || input.turn || (level < LEVEL && (input.x || input.y || input.up))) level = 0;
      look.dx = look.dy = 0;
      q.multiply(step.setFromAxisAngle(push.set(1, 0, 0), turn.x * dt)).multiply(step.setFromAxisAngle(push.set(0, 1, 0), turn.y * dt)).multiply(step.setFromAxisAngle(push.set(0, 0, 1), turn.z * dt)).normalize();
      if (level) {
        ahead.copy(FORWARD).applyQuaternion(q);
        if (ground) ahead.addScaledVector(UP, -ahead.dot(UP)).normalize().addScaledVector(UP, Math.tan(ground.pitch()));
        else ahead.y *= 0.4;
        goal.setFromRotationMatrix(aim.lookAt(push.set(0, 0, 0), ahead, UP));
        q.slerp(goal, 1 - Math.exp(-level * dt));
        if (q.angleTo(goal) < 0.01) level = 0;
      }
      push.set(input.x, input.up, -input.y).applyQuaternion(q);
      if (push.lengthSq() > 0) this.steer?.(at, push, dt);
      const boost = input.fast ? 2.4 : 1;
      v.addScaledVector(push, thrust * boost * dt);
      if (!free && touched) {
        // The pack cancels sideways drift, so the pilot goes where they point.
        const on = push.lengthSq() > 0;
        if (on) side.copy(push).normalize().multiplyScalar(Math.max(0, v.dot(push) / push.length()));
        else side.set(0, 0, 0);
        v.lerp(side, 1 - Math.exp(-(on ? 2.6 : 1.3) * dt));
      }
      {
        // Letting go of boost eases back to cruising speed.
        const pace = v.length(), most = top * boost;
        if (pace > most) v.setLength(Math.max(most, pace * Math.exp(-1.6 * dt)));
        const wide = 62 + 12 * Math.min(1, pace / (top * 2.4));
        camera.fov += (wide - camera.fov) * (1 - Math.exp(-4 * dt));
        camera.updateProjectionMatrix();
      }
      at.addScaledVector(v, dt);
      camera.position.copy(at);
      camera.quaternion.copy(q);
      return push.lengthSq() > 0;
    },
  };
}

const spent = (s) => (s < 59.95 ? s.toFixed(1) + '초' : s < 60 ? '1분 0초' : Math.floor(s / 60) + '분 ' + Math.floor(s % 60) + '초');

/** Short bells, only while the visitor has sound switched on. */
function createChime(state, signal) {
  let audio;
  signal.addEventListener('abort', () => audio?.close(), { once: true });
  return (notes) => {
    if (!state.sound) return;
    audio ??= new AudioContext();
    notes.forEach((f, i) => {
      const tone = audio.createOscillator(), volume = audio.createGain(), t = audio.currentTime + i * 0.09;
      tone.frequency.value = f;
      volume.gain.setValueAtTime(0, t);
      volume.gain.linearRampToValueAtTime(0.09, t + 0.012);
      volume.gain.exponentialRampToValueAtTime(0.0004, t + 1.1);
      tone.connect(volume).connect(audio.destination);
      tone.start(t);
      tone.stop(t + 1.2);
    });
  };
}

/** Sparks that fly from a thing as it is picked up. */
function createSparkle(scene, reach) {
  const n = 46, geo = new T.BufferGeometry(), dirs = Array.from({ length: n }, () => new T.Vector3().randomDirection().multiplyScalar(0.3 + Math.random()));
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
  const points = new T.Points(geo, new T.PointsMaterial({ color: 0xffdf9a, size: reach * 0.075, map: halo(), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  points.visible = points.frustumCulled = false;
  scene.add(points);
  let age = 9;
  return {
    burst(at) {
      points.position.copy(at);
      age = 0;
    },
    update(dt) {
      age += dt;
      points.visible = age < 1.1;
      if (!points.visible) return;
      const out = reach * 0.8 * (1 - Math.exp(-4 * age));
      dirs.forEach((d, i) => geo.attributes.position.setXYZ(i, d.x * out, d.y * out, d.z * out));
      geo.attributes.position.needsUpdate = true;
      points.material.opacity = (1 - age / 1.1) ** 1.5;
    },
  };
}

/** Hides things at a fresh handful of `spots`; an on-screen marker leads to the nearest. */
export function createHunt({ root, state, scene, camera, signal, tool, spots, name, make, reach, title, restart, veiled }) {
  const stage = root.querySelector('.voyage'), seeker = createSeeker(stage, root.querySelector('canvas'), camera);
  const glow = new T.SpriteMaterial({ color: 0xffc860, transparent: true, blending: T.AdditiveBlending, depthWrite: false, map: halo() });
  const chime = createChime(state, signal), sparkle = createSparkle(scene, reach);
  stage.insertAdjacentHTML('beforeend', `<div class="glint" aria-hidden="true"></div><div class="tally" aria-hidden="true"></div>
    <div class="finish" role="status" hidden><h3></h3><p></p><div><button class="again">다시 하기</button><button>계속 둘러보기</button></div></div>`);
  const [glint, tally, card] = ['.glint', '.tally', '.finish'].map((s) => stage.querySelector(s)), [again, stay] = card.querySelectorAll('button');
  const deal = createDeal(spots), items = deal().map((p, i) => {
    const group = new T.Group(), light = new T.Sprite(glow);
    light.scale.setScalar(reach * 0.9);
    group.add(make(i), light);
    group.position.set(...p);
    scene.add(group);
    return group;
  });
  let best = 0, look = 0, hidden = false, shown = 0;
  const hunt = {
    items,
    /** Once all is found: `{ at, text }` of something worth turning to. */
    beacon: null,
    found: 0,
    time: 0,
    get done() { return this.found === items.length; },
    get open() { return !card.hidden; },
    close: () => (card.hidden = true),
    reset() {
      deal().forEach((p, i) => {
        items[i].position.set(...p);
        items[i].visible = true;
      });
      this.beacon = null;
      this.found = this.time = 0;
      card.hidden = retry.hidden = true;
    },
    /** The closing card: how long it took, and another go. */
    finish(note = '') {
      const record = best && this.time < best;
      best = Math.min(best || Infinity, this.time);
      card.querySelector('h3').textContent = title;
      card.querySelector('p').textContent = '걸린 시간 ' + spent(this.time) + (record ? ' · 이번 방문 최고 기록' : best < this.time ? ' · 최고 ' + spent(best) : '') + note;
      card.hidden = retry.hidden = false;
      // Its buttons need a pointer.
      if (document.pointerLockElement) document.exitPointerLock();
      shown = 0;
    },
    /** Returns true on the frame when something is picked up. */
    update(at, t, dt, counting = true) {
      let near = null, picked = false;
      if (counting && !this.done) this.time += dt;
      glow.opacity = 0.45 + 0.35 * Math.sin(t * 4);
      sparkle.update(dt);
      // The card steps aside after a while; the button below stays.
      if ((shown += dt) > 14) card.hidden = true;
      items.forEach((o, i) => {
        if (!o.visible) return;
        o.rotation.x += dt * (0.2 + i * 0.07);
        o.rotation.y += dt * 0.31;
        const d = o.position.distanceTo(at);
        if (d < reach) {
          o.visible = false;
          this.found++;
          picked = true;
          sparkle.burst(o.position);
        } else if (!near || d < near.d) near = { o, d };
      });
      if (picked) {
        chime(this.done ? [523, 659, 784, 1047] : [784, 1175]);
        tally.textContent = name + ' ' + this.found + '/' + items.length;
        glint.animate([{ opacity: this.done ? 1 : 0.75 }, { opacity: 0 }], { duration: this.done ? 1500 : 750, easing: 'ease-out' });
        tally.animate([{ opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1.06, offset: 0.16 }, { opacity: 1, scale: 1, offset: 0.7 }, { opacity: 0, scale: 1 }], { duration: 1500 });
      }
      look -= dt;
      if (near && veiled && look <= 0) (hidden = veiled(at, near.o.position)), (look = 0.2);
      if (near) seeker.point(near.o.position, name + ' ' + metres(near.d) + (hidden ? ' · 구조물 뒤' : ''), hidden);
      // It steps aside as soon as its target is in view.
      else if (!this.beacon || !seeker.point(this.beacon.at, this.beacon.text)) seeker.hide();
      return picked;
    },
  };
  const retry = tool('다시 하기', () => again.click());
  retry.className = 'primary';
  retry.hidden = true;
  again.onclick = () => {
    hunt.reset();
    restart();
  };
  stay.onclick = hunt.close;
  return hunt;
}

function halo() {
  const n = 64, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const r = Math.min(1, Math.hypot((i % n) - 31.5, Math.floor(i / n) - 31.5) / 32);
    data.set([255, 255, 255, 255 * (1 - r) ** 2.5], i * 4);
  }
  const map = new T.DataTexture(data, n, n);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Reflections for metal and ice: a bright side, a dark side and a horizon. */
export function mood(renderer, above, below, share = 0.5) {
  const room = new T.Scene(), ball = (color, start) => new T.Mesh(new T.SphereGeometry(10, 32, 16, 0, Math.PI * 2, start ? Math.PI * share : 0, start ? Math.PI * (1 - share) : Math.PI * share), new T.MeshBasicMaterial({ color, side: T.BackSide }));
  room.add(ball(above, false), ball(below, true));
  const maker = new T.PMREMGenerator(renderer), made = maker.fromScene(room, 0.03);
  maker.dispose();
  room.children.forEach((o) => (o.geometry.dispose(), o.material.dispose()));
  return made;
}
