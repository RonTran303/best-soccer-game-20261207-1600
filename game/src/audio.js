// Synthesised sound, no audio files: WebAudio whistles, kicks and crowd noise.
// Everything is built from oscillators and filtered noise at first use, so the
// game ships no assets and plays offline.
export function createAudio() {
  let context = null;
  let muted = false;
  let crowdGain = null;
  let crowdSource = null;

  function ensure() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      context = new AudioContext();
      // A low bed of crowd noise that swells with the crowd level.
      const length = context.sampleRate * 2;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      crowdSource = context.createBufferSource();
      crowdSource.buffer = buffer;
      crowdSource.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 700;
      filter.Q.value = 0.6;
      crowdGain = context.createGain();
      crowdGain.gain.value = 0.0;
      crowdSource.connect(filter).connect(crowdGain).connect(context.destination);
      crowdSource.start();
    } catch {
      context = null;
    }
    return context;
  }

  function tone(frequency, duration, type, volume, slideTo) {
    const ctx = ensure();
    if (!ctx || muted) return;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + duration);
  }

  function noise(duration, volume, frequency) {
    const ctx = ensure();
    if (!ctx || muted) return;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
  }

  return {
    unlock() {
      ensure();
    },
    setCrowd(level) {
      const ctx = ensure();
      if (!ctx || !crowdGain || muted) return;
      crowdGain.gain.setTargetAtTime(0.015 + level * 0.05, ctx.currentTime, 0.4);
    },
    kick(power) {
      tone(140, 0.09, 'sine', 0.25 + power * 0.3, 60);
      noise(0.06, 0.12, 900);
    },
    whistle(long) {
      tone(2350, long ? 0.55 : 0.18, 'square', 0.06);
      tone(2480, long ? 0.55 : 0.18, 'square', 0.04);
      if (long) tone(2350, 0.4, 'square', 0.06);
    },
    cheer() {
      noise(1.4, 0.5, 1100);
      tone(523, 0.5, 'sine', 0.05, 784);
    },
    save() {
      noise(0.5, 0.3, 1400);
    },
    click() {
      tone(660, 0.05, 'sine', 0.08);
    },
    toggleMute() {
      muted = !muted;
      if (crowdGain && context) crowdGain.gain.value = muted ? 0 : 0.02;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
