// Sound and film controls drawn to match the archive.
const icons = {
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15 9a4.2 4.2 0 0 1 0 6M17.6 6.4a8 8 0 0 1 0 11.2',
  muted: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9.5l5 5M20.5 9.5l-5 5',
};
const IDLE_MS = 2200, FADE_IN_MS = 900, FADE_OUT_MS = 260;

function control(label) {
  const button = document.createElement('button');
  button.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path/></svg>';
  const face = (icon, name) => {
    button.dataset.icon = icon;
    button.querySelector('path').setAttribute('d', icons[icon]);
    button.setAttribute('aria-label', name);
  };
  face(...label);
  return { button, face };
}
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

export function mountVideo(stage, item, { fail, onEnd, onPlay }) {
  const video = document.createElement('video');
  video.playsInline = true;
  video.setAttribute('aria-label', item.title);
  video.onerror = fail;
  video.src = './media/' + item.file;

  const bar = document.createElement('div');
  bar.className = 'player';
  const play = control(['play', '재생']), sound = control(['sound', '소리 끄기']);
  const line = document.createElement('input');
  Object.assign(line, { type: 'range', min: 0, max: 1, step: 'any', value: 0 });
  line.setAttribute('aria-label', '영상 위치');
  const time = document.createElement('span');
  bar.append(play.button, line, time, sound.button);
  stage.append(video, bar);

  let timer, dragging = false;
  // The bar steps aside while the film plays untouched.
  function stir() {
    clearTimeout(timer);
    stage.classList.remove('quiet');
    // Focus left behind by a mouse click does not count as using the bar.
    timer = setTimeout(() => stage.classList.toggle('quiet', !video.paused && !bar.querySelector(':focus-visible')), IDLE_MS);
  }
  function tell() {
    const total = video.duration || 0;
    if (!dragging) line.value = total ? video.currentTime / total : 0;
    line.style.setProperty('--at', line.value * 100 + '%');
    line.setAttribute('aria-valuetext', clock(video.currentTime));
    time.textContent = clock(video.currentTime) + ' / ' + clock(total);
  }
  // A blocked autoplay leaves the play button showing, which is the way in.
  const start = () => video.play().catch((error) => {
    if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') console.error('[exoscape] video', error);
  });
  const toggle = () => (video.paused ? start() : video.pause());
  play.button.onclick = video.onclick = toggle;
  sound.button.onclick = () => (video.muted = !video.muted);
  video.onvolumechange = () => sound.face(video.muted ? 'muted' : 'sound', video.muted ? '소리 켜기' : '소리 끄기');
  video.onended = () => {
    stage.classList.add('ended');
    onEnd?.();
  };
  video.onplay = video.onpause = () => {
    if (!video.paused) {
      stage.classList.remove('ended');
      onPlay?.();
    }
    play.face(video.paused ? 'play' : 'pause', video.paused ? '재생' : '일시 정지');
    stir();
  };
  video.ontimeupdate = video.onloadedmetadata = tell;
  line.oninput = () => {
    dragging = true;
    // Whoever goes back to look again is not done with the film.
    stage.classList.remove('ended');
    onPlay?.();
    if (video.duration) video.currentTime = line.value * video.duration;
    tell();
  };
  line.onchange = () => (dragging = false);
  stage.addEventListener('pointermove', stir);
  bar.addEventListener('focusin', stir);
  tell();
  start();
  return {
    toggle,
    unmount() {
      clearTimeout(timer);
      stage.removeEventListener('pointermove', stir);
      stage.classList.remove('quiet', 'ended');
    },
  };
}

/** One round button: the sound of the place, fading in and out. */
export function mountSound(stage, track) {
  const audio = document.createElement('audio');
  audio.preload = 'none';
  audio.src = './media/' + track.file;
  const { button, face } = control(['sound', '화성 현장음 듣기']);
  button.className = 'sound';
  const label = document.createElement('span');
  label.textContent = '화성의 바람 소리 듣기';
  const line = document.createElement('i');
  button.append(label, line);
  let fade = 0, wanted = false;
  function ramp(to, ms, done) {
    cancelAnimationFrame(fade);
    const from = audio.volume, began = performance.now();
    const step = (now) => {
      const k = Math.max(0, Math.min(1, (now - began) / ms));
      audio.volume = from + (to - from) * k;
      if (k < 1) fade = requestAnimationFrame(step);
      else done?.();
    };
    fade = requestAnimationFrame(step);
  }
  function rest() {
    wanted = false;
    face('sound', '화성 현장음 듣기');
    label.textContent = '화성의 바람 소리 듣기';
    button.classList.remove('on');
  }
  function broken() {
    rest();
    button.disabled = true;
    label.textContent = '아래 현장음 원본 링크를 이용해 주세요';
  }
  button.onclick = () => {
    if (wanted) {
      rest();
      return ramp(0, FADE_OUT_MS, () => audio.pause());
    }
    wanted = true;
    face('pause', '화성 현장음 멈추기');
    label.textContent = '화성의 소리';
    button.classList.add('on');
    if (audio.paused) audio.volume = 0;
    ramp(1, FADE_IN_MS);
    audio.play().catch((error) => {
      if (error.name === 'AbortError') return;
      console.error('[exoscape] sound', error);
      broken();
    });
  };
  audio.onerror = broken;
  audio.onended = rest;
  audio.ontimeupdate = () => line.style.setProperty('--at', (audio.currentTime / (audio.duration || 1)) * 100 + '%');
  stage.append(audio, button);
  return () => cancelAnimationFrame(fade);
}
