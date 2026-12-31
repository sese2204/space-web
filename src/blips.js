// Short sounds made on the spot, only while the visitor has sound switched on.
export function createBlips(state, signal) {
  let audio, noise;
  signal.addEventListener('abort', () => audio?.close(), { once: true });
  const ready = () => {
    if (!state.sound) return false;
    audio ??= new AudioContext();
    return true;
  };
  // Phones only let a sound start from a press, so the switch itself opens it.
  state.wake = () => ready() && audio.resume();
  return {
    /** Bells, one after another. */
    chime(notes, loud = 0.09) {
      if (!ready()) return;
      notes.forEach((f, i) => {
        const tone = audio.createOscillator(), volume = audio.createGain(), t = audio.currentTime + i * 0.09;
        tone.frequency.value = f;
        volume.gain.setValueAtTime(0, t);
        volume.gain.linearRampToValueAtTime(loud, t + 0.012);
        volume.gain.exponentialRampToValueAtTime(0.0004, t + 1.1);
        tone.connect(volume).connect(audio.destination);
        tone.start(t);
        tone.stop(t + 1.2);
      });
    },
    /** A dull blow; `hard` runs from 0 to 1. `metal` rings a little. */
    thud(hard, metal = false) {
      if (!ready()) return;
      if (!noise) {
        noise = audio.createBuffer(1, audio.sampleRate * 0.4, audio.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp((-7 * i) / data.length);
      }
      const t = audio.currentTime, source = audio.createBufferSource(), filter = audio.createBiquadFilter(), volume = audio.createGain();
      source.buffer = noise;
      filter.type = 'lowpass';
      filter.frequency.value = (metal ? 900 : 240) + hard * 500;
      volume.gain.value = 0.15 + 0.5 * hard;
      source.connect(filter).connect(volume).connect(audio.destination);
      source.start(t);
      const body = audio.createOscillator(), low = audio.createGain();
      body.frequency.setValueAtTime(metal ? 150 : 84, t);
      body.frequency.exponentialRampToValueAtTime(metal ? 110 : 38, t + 0.2);
      low.gain.setValueAtTime(0.25 + 0.35 * hard, t);
      low.gain.exponentialRampToValueAtTime(0.0005, t + (metal ? 0.5 : 0.26));
      body.connect(low).connect(audio.destination);
      body.start(t);
      body.stop(t + 0.55);
    },
  };
}
