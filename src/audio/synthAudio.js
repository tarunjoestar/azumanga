/**
 * Procedural Web Audio API synthesizer for Chiyo's Dad Dreamscape.
 * Initializes strictly after a user gesture to satisfy browser autoplay policy.
 */
export class SynthAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.droneFilter = null;
    this.droneOsc1 = null;
    this.droneOsc2 = null;
    this.droneGain = null;
    this.chargeOsc = null;
    this.chargeGain = null;
    this.muted = false;
    this.volume = 0.7;
    this.dreamIntensity = 0.35;
    this.initialized = false;
  }

  ensureInitialized() {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    master.connect(ctx.destination);
    this.masterGain = master;

    this.#startAmbientDrone();
    this.#initChargeOsc();
    this.initialized = true;
    return true;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setDreamIntensity(intensity) {
    this.dreamIntensity = Math.max(0, Math.min(1, intensity));
    if (!this.ctx || !this.droneFilter || !this.droneOsc1 || !this.droneOsc2 || !this.droneGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const baseFreq = 110 + this.dreamIntensity * 28;
    this.droneOsc1.frequency.setTargetAtTime(baseFreq, now, 0.12);
    this.droneOsc2.frequency.setTargetAtTime(baseFreq * 1.498, now, 0.12);
    this.droneFilter.frequency.setTargetAtTime(320 + this.dreamIntensity * 950, now, 0.12);
    this.droneGain.gain.setTargetAtTime(0.035 + this.dreamIntensity * 0.045, now, 0.12);
  }

  updateChargeProgress(progress) {
    if (!this.ctx || !this.chargeGain || !this.chargeOsc) return;
    const now = this.ctx.currentTime;
    if (progress > 0.02) {
      this.chargeOsc.frequency.setTargetAtTime(330 + progress * 440, now, 0.04);
      this.chargeGain.gain.setTargetAtTime(0.055 * Math.min(1, progress + 0.2), now, 0.04);
    } else {
      this.chargeGain.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  playTrigger(triggerId) {
    if (!this.ensureInitialized() || !this.ctx || this.muted) return;
    switch (triggerId) {
      case 'hallo_everynyan':
        this.#playHalloArpeggio();
        break;
      case 'oh_my_gah':
        this.#playOhMyGahChord();
        break;
      case 'wish_bird':
        this.#playBirdPad();
        break;
      case 'gremlin_mode':
        this.#playGremlinTrill();
        break;
      case 'mach_10':
        this.#playMach10Whoosh();
        break;
      default:
        this.playUiClick();
    }
  }

  playShutter() {
    if (!this.ensureInitialized() || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.#noiseBurst(now, 0.055, 2200, 0.18);
    this.#tone(now + 0.04, 0.08, 'triangle', 1480, 920, 0.12);
  }

  playUiClick() {
    if (!this.ensureInitialized() || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.#tone(now, 0.045, 'sine', 880, 1120, 0.07);
  }

  #startAmbientDrone() {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.Q.setValueAtTime(1.8, now);

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.045, now);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(110, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(164.81, now);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(0.25, now);
    lfoGain.gain.setValueAtTime(80, now);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(droneGain);
    droneGain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    lfo.start(now);

    this.droneFilter = filter;
    this.droneGain = droneGain;
    this.droneOsc1 = osc1;
    this.droneOsc2 = osc2;
    this.setDreamIntensity(this.dreamIntensity);
  }

  #initChargeOsc() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(330, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    this.chargeOsc = osc;
    this.chargeGain = gain;
  }

  #playHalloArpeggio() {
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    const pitchShift = 1 + (this.dreamIntensity - 0.35) * 0.1;
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      this.#tone(start, 0.38, 'triangle', freq * pitchShift, freq * pitchShift * 1.005, 0.16);
      this.#tone(start + 0.02, 0.25, 'sine', freq * 2 * pitchShift, freq * 2 * pitchShift, 0.06);
    });
  }

  #playOhMyGahChord() {
    const now = this.ctx.currentTime;
    const freqs = [196.0, 277.18, 392.0, 587.33];
    for (const freq of freqs) {
      this.#tone(now, 0.65, 'sawtooth', freq, freq * 0.86, 0.11, 1400);
    }
    this.#tone(now, 0.35, 'sine', 120, 46, 0.24);
  }

  #playBirdPad() {
    const now = this.ctx.currentTime;
    const chord = [349.23, 440.0, 523.25, 659.25];
    for (const freq of chord) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.085, now + 0.55);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 2.65);
    }
  }

  #playGremlinTrill() {
    const now = this.ctx.currentTime;
    const notes = [659.25, 783.99, 659.25, 880.0, 987.77, 1174.66];
    notes.forEach((f, i) => {
      this.#tone(now + i * 0.065, 0.11, 'square', f, f * 1.06, 0.075, 1600);
    });
    this.#noiseBurst(now + 0.12, 0.24, 1500, 0.12);
    this.#noiseBurst(now + 0.42, 0.22, 1800, 0.1);
  }

  #playMach10Whoosh() {
    const now = this.ctx.currentTime;
    const ctx = this.ctx;

    const bufferSize = Math.floor(ctx.sampleRate * 0.65);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.5, now);
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(3200, now + 0.18);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.62);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);

    this.#tone(now, 0.45, 'sawtooth', 880, 160, 0.09, 1800);
  }

  #tone(startTime, duration, type, startFreq, endFreq, peakGain, filterCutoff = null) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    if (filterCutoff) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterCutoff, startTime);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  #noiseBurst(startTime, duration, freq, peakGain) {
    const ctx = this.ctx;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(freq, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime);
  }
}
