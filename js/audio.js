// Procedural WebAudio sound engine: no audio files needed.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.musicOn = true;
    this.tension = 0;
    this._amb = [];
  }

  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.volume;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.gain.value = 0.32; this.musicBus.connect(this.master);
    this.ambBus = c.createGain(); this.ambBus.gain.value = 0.5; this.ambBus.connect(this.master);

    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // the mosquito's own buzz
    this.buzzGain = c.createGain(); this.buzzGain.gain.value = 0;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.9;
    this.buzzFilter = bp;
    this.buzzOsc = c.createOscillator(); this.buzzOsc.type = 'sawtooth'; this.buzzOsc.frequency.value = 560;
    this.buzzOsc2 = c.createOscillator(); this.buzzOsc2.type = 'sawtooth'; this.buzzOsc2.frequency.value = 566;
    const vib = c.createOscillator(); vib.frequency.value = 7;
    const vibG = c.createGain(); vibG.gain.value = 9;
    vib.connect(vibG); vibG.connect(this.buzzOsc.frequency); vibG.connect(this.buzzOsc2.frequency);
    const g2 = c.createGain(); g2.gain.value = 0.6;
    this.buzzOsc.connect(bp); this.buzzOsc2.connect(g2).connect(bp);
    bp.connect(this.buzzGain).connect(this.sfxBus);
    this.buzzOsc.start(); this.buzzOsc2.start(); vib.start();

    // heartbeat scheduler
    this.heartRate = 0; this._nextBeat = 0;
    this._music = { step: 0, next: 0 };
    this._tick = setInterval(() => this._schedule(), 50);
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  setBuzz(intensity, pitch = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.buzzGain.gain.setTargetAtTime(Math.max(0, intensity) * 0.16, t, 0.05);
    const f = 520 * pitch;
    this.buzzOsc.frequency.setTargetAtTime(f, t, 0.08);
    this.buzzOsc2.frequency.setTargetAtTime(f * 1.012, t, 0.08);
    this.buzzFilter.frequency.setTargetAtTime(700 + intensity * 900, t, 0.1);
  }

  _noise(dur, { type = 'bandpass', f0 = 1000, f1 = null, q = 1, gain = 0.5, attack = 0.005, bus = null, when = 0 } = {}) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const src = c.createBufferSource(); src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus || this.sfxBus);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  _tone(f, dur, { type = 'sine', f1 = null, gain = 0.3, attack = 0.005, bus = null, when = 0 } = {}) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  sfx(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'ui': this._tone(880, 0.08, { type: 'triangle', gain: 0.15 }); break;
      case 'ui2': this._tone(660, 0.06, { type: 'triangle', gain: 0.15 }); this._tone(990, 0.1, { type: 'triangle', gain: 0.12, when: 0.05 }); break;
      case 'swoosh': this._noise(0.35, { f0: 400, f1: 2500, q: 2, gain: 0.5, attack: 0.15 }); break;
      case 'slap': this._noise(0.12, { type: 'lowpass', f0: 3000, gain: 0.9 }); this._tone(140, 0.12, { gain: 0.5, f1: 60 }); break;
      case 'clap': this._noise(0.1, { type: 'highpass', f0: 1200, gain: 0.9 }); this._noise(0.08, { type: 'highpass', f0: 1500, gain: 0.6, when: 0.02 }); break;
      case 'zap':
        for (let i = 0; i < 5; i++) this._noise(0.05, { type: 'highpass', f0: 2500, gain: 0.7, when: i * 0.035 });
        this._tone(1800, 0.25, { type: 'square', gain: 0.12, f1: 300 }); break;
      case 'crackle': this._noise(0.04, { type: 'highpass', f0: 4000, gain: 0.25 }); break;
      case 'spray': this._noise(1.3, { type: 'highpass', f0: 3500, gain: 0.35, attack: 0.05 }); break;
      case 'hit': this._tone(220, 0.3, { type: 'square', gain: 0.25, f1: 70 }); this._noise(0.2, { type: 'lowpass', f0: 900, gain: 0.6 }); break;
      case 'bite': this._tone(1200, 0.06, { type: 'triangle', gain: 0.12, f1: 600 }); break;
      case 'slurp': this._noise(0.18, { f0: 300, f1: 700, q: 6, gain: 0.25 }); break;
      case 'dodge': this._noise(0.2, { f0: 1500, f1: 5000, q: 3, gain: 0.35 }); break;
      case 'near': this._tone(1320, 0.12, { type: 'triangle', gain: 0.18 }); this._tone(1760, 0.18, { type: 'triangle', gain: 0.16, when: 0.08 }); break;
      case 'warn': this._tone(520, 0.12, { type: 'square', gain: 0.14 }); this._tone(520, 0.12, { type: 'square', gain: 0.14, when: 0.16 }); break;
      case 'level': [523, 659, 784, 1046].forEach((f, i) => this._tone(f, 0.25, { type: 'triangle', gain: 0.2, when: i * 0.08 })); break;
      case 'skill': this._tone(400, 0.4, { type: 'sawtooth', gain: 0.12, f1: 1600 }); break;
      case 'roar': this._tone(330, 0.55, { type: 'sawtooth', gain: 0.22, f1: 180 }); this._tone(415, 0.5, { type: 'square', gain: 0.1, f1: 220, when: 0.04 }); this._noise(0.45, { f0: 1200, f1: 400, q: 1.2, gain: 0.3 }); break;
      case 'death': this._tone(600, 0.9, { type: 'sawtooth', gain: 0.2, f1: 60 }); break;
      case 'stuck': this._noise(0.3, { f0: 300, q: 8, gain: 0.3 }); break;
      case 'tongue': this._noise(0.1, { f0: 600, f1: 200, q: 4, gain: 0.5 }); this._tone(300, 0.1, { gain: 0.3, f1: 120 }); break;
      case 'whoosh-big': this._noise(0.5, { f0: 200, f1: 1200, q: 1.5, gain: 0.7, attack: 0.2 }); break;
      case 'clear': [392, 523, 659, 784, 1046, 1318].forEach((f, i) => this._tone(f, 0.4, { type: 'triangle', gain: 0.2, when: i * 0.09 })); break;
      case 'stamp': this._tone(90, 0.5, { gain: 0.6, f1: 40 }); this._noise(0.3, { type: 'lowpass', f0: 600, gain: 0.7 }); break;
      case 'tick': this._tone(1500, 0.03, { type: 'square', gain: 0.06 }); break;
      case 'dew': [1318, 1760, 2637].forEach((f, i) => this._tone(f, 0.25, { type: 'sine', gain: 0.18, when: i * 0.07 })); break;
      case 'screech': this._tone(3200, 0.18, { type: 'sawtooth', gain: 0.12, f1: 1800 }); this._tone(3800, 0.12, { type: 'square', gain: 0.06, f1: 2400, when: 0.08 }); break;
      case 'whir': this._noise(0.35, { f0: 150, f1: 400, q: 6, gain: 0.5, attack: 0.05 }); this._tone(90, 0.3, { type: 'sawtooth', gain: 0.12 }); break;
      case 'croak': this._tone(160, 0.12, { type: 'sawtooth', gain: 0.25, f1: 110 }); this._tone(150, 0.1, { type: 'sawtooth', gain: 0.2, f1: 100, when: 0.14 }); break;
      case 'boss': this._tone(55, 1.2, { type: 'sawtooth', gain: 0.35, attack: 0.05 }); this._tone(82, 1.2, { type: 'sawtooth', gain: 0.2, attack: 0.05 }); this._noise(0.8, { type: 'lowpass', f0: 300, gain: 0.5 }); break;
      case 'scratch': this._noise(0.09, { f0: 2200, f1: 1200, q: 2, gain: 0.22 }); break;
      case 'click': this._noise(0.02, { type: 'highpass', f0: 3000, gain: 0.08, bus: this.ambBus }); break;
    }
  }

  setHeart(rate) { this.heartRate = rate; }
  setTension(x) { this.tension = x; }

  _schedule() {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    if (this.heartRate > 0) {
      if (this._nextBeat < now) this._nextBeat = now + 0.05;
      while (this._nextBeat < now + 0.15) {
        const w = this._nextBeat - now;
        this._tone(60, 0.15, { gain: 0.5, f1: 40, when: w });
        this._tone(55, 0.12, { gain: 0.35, f1: 38, when: w + 0.18 });
        this._nextBeat += 60 / this.heartRate;
      }
    }
    // music sequencer
    if (this.musicOn && this.playingMusic) {
      const m = this._music;
      const bpm = 92 + this.tension * 50;
      const stepDur = 60 / bpm / 4;
      if (m.next < now) m.next = now + 0.05;
      while (m.next < now + 0.2) {
        this._musicStep(m.step, m.next - now, stepDur);
        m.step++; m.next += stepDur;
      }
    }
    // ambient
    for (const a of this._amb) a(now);
  }

  _musicStep(s, w, sd) {
    const prog = [[45, 52, 57], [41, 48, 53], [43, 50, 55], [40, 47, 52]];
    const bar = Math.floor(s / 16) % 4;
    const ch = prog[bar];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const T = this.tension;
    if (s % 4 === 0) this._tone(mtof(ch[0] - 12), sd * 3, { type: 'triangle', gain: 0.35, bus: this.musicBus, when: w });
    if (T > 0.35 && s % 2 === 1) this._tone(mtof(ch[0] - 12), sd, { type: 'square', gain: 0.06, bus: this.musicBus, when: w });
    const arp = [0, 1, 2, 1, 2, 0, 2, 1];
    if (s % 2 === 0 || T > 0.6) {
      const n = ch[arp[s % 8]] + 12 + (s % 16 > 11 ? 12 : 0);
      this._tone(mtof(n), sd * 1.6, { type: 'sine', gain: 0.08 + T * 0.05, bus: this.musicBus, when: w });
    }
    if (s % 8 === 4) this._noise(0.08, { type: 'highpass', f0: 6000, gain: 0.08 + T * 0.1, bus: this.musicBus, when: w });
    if (T > 0.5 && s % 4 === 0) this._noise(0.1, { type: 'lowpass', f0: 200, gain: 0.5, bus: this.musicBus, when: w });
  }

  startMusic() { this.playingMusic = true; }
  stopMusic() { this.playingMusic = false; }

  ambient(type) {
    this._amb = [];
    if (!this.ctx) return;
    if (this._ambNode) { try { this._ambNode.stop(); } catch {} this._ambNode = null; }
    const c = this.ctx;
    const hum = (freq, gain, filt) => {
      const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filt;
      const g = c.createGain(); g.gain.value = gain;
      src.connect(f).connect(g).connect(this.ambBus); src.start();
      this._ambNode = src;
    };
    if (type === 'night') {
      hum(0, 0.05, 300);
      let next = 0;
      this._amb.push((now) => {
        if (now > next) {
          const f = 4200 + Math.random() * 600;
          for (let i = 0; i < 3; i++) this._tone(f, 0.04, { type: 'sine', gain: 0.03, bus: this.ambBus, when: i * 0.07 });
          next = now + 0.6 + Math.random() * 1.2;
        }
      });
    } else if (type === 'tv') {
      hum(0, 0.08, 900);
      let next = 0;
      this._amb.push((now) => {
        if (now > next) {
          const n = 2 + Math.floor(Math.random() * 5);
          for (let i = 0; i < n; i++) this._noise(0.12, { f0: 500 + Math.random() * 600, q: 5, gain: 0.12, bus: this.ambBus, when: i * 0.13 });
          next = now + 0.8 + Math.random() * 1.5;
        }
      });
    } else if (type === 'pc') {
      hum(0, 0.1, 500);
      let next = 0;
      this._amb.push((now) => {
        if (now > next) {
          for (let i = 0; i < 4; i++) this._noise(0.02, { type: 'highpass', f0: 3000, gain: 0.1, bus: this.ambBus, when: i * 0.06 + Math.random() * 0.03 });
          next = now + 0.3 + Math.random() * 0.8;
        }
      });
    }
  }
}
