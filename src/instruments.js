// All controls are scoped to an open trip. Nothing requests a sensor on load.
function sound(type) {
  const audio = new AudioContext(),
    volume = audio.createGain(),
    pan = audio.createStereoPanner();
  volume.gain.value = 0;
  volume.connect(pan).connect(audio.destination);
  const breathing = type === 'eva',
    engine = type === 'land';
  let filter;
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
    const base = type === 'hole' ? 46 : 73;
    for (const f of [base, base * 1.5, base * 2.004]) {
      const tone = audio.createOscillator();
      tone.frequency.value = f;
      tone.connect(volume);
      tone.start();
    }
  }
  return {
    stop: () => audio.close(),
    update({ yaw, p, hush = 0, thrust = 0 }, paused) {
      const t = audio.currentTime;
      if (engine) {
        filter.frequency.setTargetAtTime(110 + thrust * 420, t, 0.08);
        volume.gain.setTargetAtTime(paused ? 0 : thrust * 0.5, t, 0.08);
        return;
      }
      const value = breathing
        ? 0.03 + 0.34 * Math.abs(Math.sin(t * 1.12)) ** 3
        : 0.03 * (1 + 0.24 * Math.sin(t * 0.45));
      volume.gain.setTargetAtTime(paused ? 0 : value * (1 - hush), t, 0.12);
      pan.pan.setTargetAtTime(0.72 * Math.sin(yaw + t * 0.21), t, 0.1);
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
  function take(shareFile) {
    capture((blob) => {
      if (signal.aborted) return;
      if (!blob) return status('촬영하지 못했습니다.');
      const file = new File([blob], 'Exoscape-' + item.type + '.png', { type: 'image/png' });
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
      root.closest('main').querySelector('.station').dataset.body,
      item.type,
      mark(),
    ].join('/');
    try {
      await navigator.clipboard.writeText(url.href);
      status('진행 지점 링크를 복사했습니다. 위치 정보는 포함되지 않습니다.');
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
      } else track = sound(item.type);
      state.sound = !!track; // trips add their own short sounds to it
      audio.textContent = track ? '효과음 끄기' : '효과음 켜기';
      audio.setAttribute('aria-pressed', String(!!track));
      status(track ? '합성 효과음이 재생됩니다.' : '');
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
  root.addEventListener('pointerdown', () => (box.open = false), { signal });
  // Escape closes this menu, not the trip under it. The key is caught as well as
  // the cancel, which a browser may refuse to hold off the second time.
  const shut = (e) => {
    if (!box.open || document.querySelector('.viewer[open]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    box.open = false;
    box.querySelector('summary').focus();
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
