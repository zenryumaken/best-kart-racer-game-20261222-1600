// audio.js — WebAudio synth SFX, no audio files. Engine hum tracks player
// speed; short blips cover countdown, items, bombs, spins and the finish.
// Created lazily on the first user gesture (browser autoplay rules), M mutes.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
  }

  ensure() {
    if (this.ctx || typeof window === 'undefined' || !window.AudioContext) return;
    try {
      this.ctx = new window.AudioContext();
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth'; osc.frequency.value = 60;
      gain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 520;
      osc.connect(filter).connect(gain).connect(this.ctx.destination);
      osc.start();
      this.engine = { osc, gain };
    } catch { this.ctx = null; }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.engine) this.engine.gain.gain.value = 0;
    return this.muted;
  }

  // Call every frame with 0..1 speed ratio; silent when muted or not racing.
  setEngine(ratio, racing) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    this.engine.osc.frequency.setTargetAtTime(55 + ratio * 165, t, 0.06);
    this.engine.gain.gain.setTargetAtTime(this.muted || !racing ? 0 : 0.028 + ratio * 0.03, t, 0.09);
  }

  blip(freq, dur = 0.14, type = 'square', vol = 0.12, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  play(event) {
    if (!this.ctx || this.muted) return;
    if (event === 'count') this.blip(440, 0.16);
    else if (event === 'go') { this.blip(880, 0.4, 'square', 0.16); this.blip(1320, 0.4, 'triangle', 0.1); }
    else if (event === 'item') { this.blip(660, 0.1, 'triangle', 0.14); setTimeout(() => this.blip(990, 0.14, 'triangle', 0.14), 80); }
    else if (event === 'use:bomb') this.blip(160, 0.5, 'sawtooth', 0.2, 40);
    else if (event.startsWith('use:')) this.blip(520, 0.2, 'triangle', 0.14, 1040);
    else if (event === 'boost') this.blip(300, 0.35, 'sawtooth', 0.1, 900);
    else if (event === 'spin') this.blip(700, 0.45, 'square', 0.12, 140);
    else if (event === 'finallap') { this.blip(784, 0.16); setTimeout(() => this.blip(1046, 0.24), 140); }
    else if (event === 'finish') [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.blip(f, 0.3, 'triangle', 0.15), i * 150));
  }
}
