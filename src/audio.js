// Synthesized Web Audio SFX — muted cleanly until first user tap, toggleable.

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.unlocked = false;
    this._lastPlay = {};
  }

  unlock() {
    if (this.unlocked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === "suspended") this.ctx.resume();
      this.unlocked = true;
    } catch {
      // ignore audio context failures in headless environments
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    return this.enabled;
  }

  _canPlay(key, minGapMs) {
    if (!this.enabled || !this.ctx) return false;
    const now = performance.now();
    if (this._lastPlay[key] && now - this._lastPlay[key] < minGapMs) return false;
    this._lastPlay[key] = now;
    return true;
  }

  playTone(freq, endFreq, duration, type = "triangle", gain = 0.09) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }

  playNoise(duration, filterFreq = 800, gain = 0.1) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const sampleCount = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(filterFreq, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(t);
  }

  clash() {
    if (!this._canPlay("clash", 85)) return;
    this.playTone(320 + Math.random() * 140, 140, 0.08, "sawtooth", 0.045);
  }

  arrow() {
    if (!this._canPlay("arrow", 70)) return;
    this.playTone(760 + Math.random() * 180, 320, 0.07, "triangle", 0.035);
  }

  explosion() {
    if (!this._canPlay("explosion", 120)) return;
    this.playNoise(0.28, 520, 0.14);
    this.playTone(130, 38, 0.25, "sine", 0.12);
  }

  build() {
    if (!this._canPlay("build", 80)) return;
    this.playTone(330, 520, 0.11, "triangle", 0.09);
    setTimeout(() => this.playTone(520, 660, 0.12, "triangle", 0.08), 75);
  }

  upgrade() {
    if (!this._canPlay("upgrade", 100)) return;
    this.playTone(440, 554, 0.1, "triangle", 0.09);
    setTimeout(() => this.playTone(554, 659, 0.1, "triangle", 0.09), 75);
    setTimeout(() => this.playTone(659, 880, 0.16, "triangle", 0.1), 150);
  }

  coin() {
    if (!this._canPlay("coin", 90)) return;
    this.playTone(980, 1320, 0.09, "sine", 0.06);
  }

  horn() {
    if (!this._canPlay("horn", 400)) return;
    this.playTone(175, 220, 0.32, "sawtooth", 0.08);
    setTimeout(() => this.playTone(220, 260, 0.38, "sawtooth", 0.07), 180);
  }

  fireVolley() {
    if (!this._canPlay("volley", 300)) return;
    this.playNoise(0.45, 950, 0.16);
    this.playTone(240, 70, 0.38, "sawtooth", 0.1);
  }
}
