// All controls are scoped to an open trip. Nothing requests a sensor on load.
const RAIN = 9; // seconds before the rain repeats
// Where there is no air there is nothing to hear: these places get a low chord,
// each at its own pitch.
const CHORDS = { hole: 46, sun: 55, io: 62, earth: 82, moon: 98, uranus: 110, pluto: 123, enceladus: 147 };
// Wind in a thick atmosphere: [how bright, how strong].
const WINDS = { jupiter: [170, 0.5], saturn: [240, 0.42], neptune: [420, 0.42], titan: [210, 0.3] };

/** Slow, heavy drops on a lake, `seconds` long and joined end to start. */
export function rainfall(rate, seconds, random = Math.random) {
  const data = new Float32Array(Math.round(rate * seconds));
  for (let n = 0; n < seconds * 46; n++) {
    const near = random() ** 4, start = Math.floor(random() * data.length), pitch = 260 + 620 * random() ** 2, length = 0.035 + 0.07 * near + 0.03 * random();
    const loud = 0.05 + 0.6 * near, size = Math.floor(length * 5 * rate);
    for (let i = 0; i < size; i++) {
      const t = i / rate;
      // A drop closes over the air it caught, so its note climbs as it dies.
      const note = Math.sin(6.283 * pitch * t * (1 + 2.4 * t)) * Math.exp(-t / length), splash = (random() * 2 - 1) * Math.exp(-t / 0.006) * 0.5;
      data[(start + i) % data.length] += loud * Math.min(1, t * 900) * (note + splash) * 0.5;
    }
  }
  return data;
}

/** Folds the last `overlap` samples over the first, so that a loop has no seam. */
export function seamless(data, overlap) {
  const size = data.length - overlap, out = data.slice(0, size);
  for (let i = 0; i < overlap; i++) {
    const k = i / overlap;
    out[i] = data[i] * Math.sqrt(k) + data[size + i] * Math.sqrt(1 - k);
  }
  return out;
}

/** Builds the sound of a place into `out`; returns its level and what to call it. */
export function compose(audio, out, type, site) {
  const place = type === 'weather' || type === 'flyby' ? site : type;
  const loop = (data) => {
    const buffer = audio.createBuffer(1, data.length, audio.sampleRate), source = audio.createBufferSource();
    buffer.getChannelData(0).set(data);
    source.buffer = buffer;
    source.loop = true;
    source.start();
    return source;
  };
  const hiss = () => loop(seamless(Float32Array.from({ length: audio.sampleRate * 5 }, () => Math.random() * 2 - 1), audio.sampleRate));
  if (place === 'mars') {
    // The rover's own recording; it starts once it has arrived.
    const ready = fetch('./media/sol1.mp3').then((answer) => {
      if (!answer.ok) throw Error('sol1.mp3 ' + answer.status);
      return answer.arrayBuffer();
    }).then((bytes) => audio.decodeAudioData(bytes)).then((buffer) => {
      loop(seamless(buffer.getChannelData(0), audio.sampleRate)).connect(out);
    });
    return { level: 1.3, real: true, ready, name: '퍼서비어런스가 녹음한 화성의 소리입니다.' };
  }
  if (WINDS[place]) {
    const [tone, strength] = WINDS[place], low = audio.createBiquadFilter(), gust = audio.createGain(), sway = audio.createOscillator(), depth = audio.createGain();
    low.frequency.value = tone; // a biquad starts as a low-pass filter
    gust.gain.value = strength;
    sway.frequency.value = 0.13;
    depth.gain.value = strength * 0.45;
    sway.connect(depth).connect(gust.gain);
    sway.start();
    hiss().connect(low).connect(gust).connect(out);
    if (place !== 'titan') return { level: 0.5, name: '바람 소리는 합성한 것입니다.' };
    const rain = audio.createGain();
    rain.gain.value = 0;
    loop(rainfall(audio.sampleRate, RAIN)).connect(rain).connect(out);
    return {
      level: 0.5,
      name: '빗소리와 바람은 합성한 것입니다.',
      // Rain is heard where it is seen: below the clouds.
      follow: (p, t) => rain.gain.setTargetAtTime(0.9 * Math.min(1, Math.max(0, (p - 0.56) / 0.3)), t, 0.3),
    };
  }
  const base = CHORDS[place] || 73;
  for (const f of [base, base * 1.5, base * 2.004]) {
    const tone = audio.createOscillator();
    tone.frequency.value = f;
    tone.connect(out);
    tone.start();
  }
  return { level: 0.03, name: '합성 효과음이 재생됩니다.' };
}

function sound(type, site, failed) {
  const audio = new AudioContext(),
    volume = audio.createGain(),
    pan = audio.createStereoPanner();
  volume.gain.value = 0;
  volume.connect(pan).connect(audio.destination);
  const breathing = type === 'eva',
    engine = type === 'land';
  let filter, scene;
  if (breathing || engine) {
    const noise = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    filter = audio.createBiquadFilter();
    filter.type = engine ? 'lowpass' : 'bandpass';
    filter.frequency.value = engine ? 160 : 800;
    source.buffer = noise;
    source.loop = true;
    source.connect(filter).connect(volume);
    source.start();
  } else {
    scene = compose(audio, volume, type, site);
    scene.ready?.catch((cause) => audio.state !== 'closed' && failed(cause));
  }
  return {
    name: scene?.name || '합성 효과음이 재생됩니다.',
    stop: () => audio.close(),
    update({ yaw, p, hush = 0, thrust = 0 }, paused) {
      const t = audio.currentTime;
      if (engine) {
        filter.frequency.setTargetAtTime(110 + thrust * 420, t, 0.08);
        volume.gain.setTargetAtTime(paused ? 0 : thrust * 0.5, t, 0.08);
        return;
      }
      scene?.follow?.(p, t);
      const value = breathing
        ? 0.03 + 0.34 * Math.abs(Math.sin(t * 1.12)) ** 3
        : scene.level * (scene.real ? 1 : 1 + 0.24 * Math.sin(t * 0.45));
      volume.gain.setTargetAtTime(paused ? 0 : value * (1 - hush), t, 0.12);
      // A recording stays where it was made; an invented sound may drift.
      pan.pan.setTargetAtTime(scene?.real ? 0 : 0.72 * Math.sin(yaw + t * 0.21), t, 0.1);
    },
  };
}

export function instruments(root, signal, state, item, mark, capture) {
  const header = root.parentNode.querySelector('header');
  const box = document.createElement('details');
  box.className = 'instruments';
  box.innerHTML = `<summary>도구</summary><div>
    <button>사진 저장</button><button>사진 공유</button><button>체험 링크 복사</button>
    <button aria-pressed="false">효과음 켜기</button>
    <button aria-pressed="false">기울기로 보기</button>
    <span role="status"></span>
  </div>`;
  header.insertBefore(box, header.querySelector('.leave'));
  const [save, share, copy, audio, gyro] = box.querySelectorAll('button');
  const note = box.querySelector('span');
  const status = (text) => (note.textContent = text);
  const body = () => root.dataset.at;
  function take(shareFile) {
    capture((blob) => {
      if (signal.aborted) return;
      if (!blob) return status('촬영하지 못했습니다.');
      const file = new File([blob], ['Exoscape', body(), item.type, mark()].join('-') + '.png', { type: 'image/png' });
      if (shareFile && navigator.canShare?.({ files: [file] })) {
        navigator.share({ files: [file], title: item.title }).catch((err) => {
          if (err.name !== 'AbortError') status('공유할 수 없습니다. 사진 저장을 이용해 주세요.');
        });
      } else {
        const a = document.createElement('a');
        a.download = file.name;
        a.href = URL.createObjectURL(file);
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        status('사진을 저장했습니다.');
      }
    });
  }
  save.onclick = () => take(false);
  share.hidden = !navigator.canShare;
  share.onclick = () => take(true);
  copy.onclick = async () => {
    const url = new URL(location.href);
    url.hash = [
      'trip',
      body(),
      item.type,
      mark(),
    ].join('/');
    try {
      await navigator.clipboard.writeText(url.href);
      status(item.type === 'birthday'
        ? '체험 링크를 복사했습니다. 생일은 포함되지 않습니다.'
        : '진행 지점 링크를 복사했습니다. 위치 정보는 포함되지 않습니다.');
    } catch {
      status(url.href);
    }
  };
  let track,
    previous,
    enabled = false;
  audio.hidden = !window.AudioContext;
  audio.onclick = () => {
    try {
      if (track) {
        track.stop();
        track = null;
      } else track = sound(item.type, item.site, (cause) => {
        console.error('Sound failed to load', cause);
        status('소리를 불러오지 못했습니다.');
      });
      state.sound = !!track; // trips add their own short sounds to it
      state.wake?.();
      audio.textContent = track ? '효과음 끄기' : '효과음 켜기';
      audio.setAttribute('aria-pressed', String(!!track));
      status(track ? track.name : '');
    } catch {
      status('오디오를 사용할 수 없습니다.');
    }
  };
  const sensor = window.DeviceOrientationEvent;
  gyro.hidden = !sensor || !navigator.maxTouchPoints;
  function orient(e) {
    if (e.alpha == null || e.beta == null || document.querySelector('.viewer[open]')) {
      previous = null;
      return;
    }
    if (previous) {
      const rad = Math.PI / 180;
      state.yaw += (((e.alpha - previous.alpha + 540) % 360) - 180) * rad;
      state.pitch = Math.max(-1.48, Math.min(1.48, state.pitch + (e.beta - previous.beta) * rad));
    }
    previous = { alpha: e.alpha, beta: e.beta };
  }
  gyro.onclick = async () => {
    try {
      if (!enabled && sensor.requestPermission && (await sensor.requestPermission()) !== 'granted')
        throw Error();
      if (signal.aborted) return;
      enabled = !enabled;
      previous = null;
      if (enabled) window.addEventListener('deviceorientation', orient, { signal });
      else window.removeEventListener('deviceorientation', orient);
      gyro.textContent = enabled ? '기울기 끄기' : '기울기로 보기';
      gyro.setAttribute('aria-pressed', String(enabled));
      status('');
    } catch {
      status('센서 접근이 제한되어 있습니다. 드래그로 둘러보세요.');
    }
  };
  // Opened by hand, the menu gives the keyboard back to the scene, where Space
  // plays; opened from the keyboard, it keeps its place in the order.
  let byHand = false;
  box.querySelector('summary').addEventListener('click', (e) => (byHand = e.detail > 0));
  root.addEventListener('pointerdown', () => (box.open = false), { signal });
  // Escape closes this menu, not the trip under it. The key is caught as well as
  // the cancel, which a browser may refuse to hold off the second time.
  let shutAt = -Infinity;
  const shut = (e) => {
    // Some browsers send the cancel of the same key press even so.
    if (e.type === 'cancel' && performance.now() - shutAt < 250) {
      e.preventDefault();
      return e.stopImmediatePropagation();
    }
    if (!box.open || document.querySelector('.viewer[open]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    shutAt = performance.now();
    box.open = false;
    (byHand ? root.querySelector('canvas') : box.querySelector('summary')).focus({ preventScroll: true });
  };
  root.closest('dialog').addEventListener('cancel', (e) => e.target === e.currentTarget && shut(e), { signal, capture: true });
  window.addEventListener('keydown', (e) => e.key === 'Escape' && !e.isComposing && shut(e), { signal, capture: true });
  signal.addEventListener(
    'abort',
    () => {
      box.remove();
      track?.stop();
    },
    { once: true },
  );
  return (paused) => track?.update(state, paused);
}
