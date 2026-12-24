// Procedural WebAudio sound engine: no audio files needed.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.musicOn = true;
    this.tension = 0;
    this._amb = [];
    this.musicVol = 0.7;
    this.song = null;       // song wanted right now (kept even before the context exists)
    this.songOpts = {};
  }

  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // iPad: play through the speaker even when the silent switch is on (Safari 16.4+)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    try { this.ctx = new AC(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.volume;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
    this.musicOut = c.createGain(); this.musicOut.gain.value = this.musicVol; this.musicOut.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.gain.value = 0; this.musicBus.connect(this.musicOut);
    // echo send for the lead voice
    this.echo = c.createDelay(1); this.echo.delayTime.value = 0.32;
    const fb = c.createGain(); fb.gain.value = 0.28;
    const ef = c.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 2600;
    this.echoIn = c.createGain(); this.echoIn.gain.value = 0.35;
    this.echoIn.connect(this.echo); this.echo.connect(ef).connect(fb).connect(this.echo); ef.connect(this.musicBus);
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
    // unlock iOS output with a silent buffer inside the user gesture
    try { const b = c.createBufferSource(); b.buffer = c.createBuffer(1, 1, 22050); b.connect(c.destination); b.start(0); } catch {}
    if (this.song) this.playMusic(this.song, this.songOpts);
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  setMusicVolume(v) { this.musicVol = v; if (this.musicOut) this.musicOut.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  suspend(on) { if (!this.ctx) return; if (on) this.ctx.suspend().catch(() => {}); else this.ctx.resume().catch(() => {}); }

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
      case 'tick': this._tone(1500, 0.05, { type: 'square', gain: 0.09 }); break;
      case 'tick2': this._tone(1900, 0.09, { type: 'square', gain: 0.14 }); this._tone(950, 0.12, { type: 'triangle', gain: 0.12 }); break;
      case 'overtime': [659, 784, 988, 1318].forEach((f, i) => this._tone(f, 0.18, { type: 'square', gain: 0.1, when: i * 0.07 })); this._noise(0.5, { f0: 500, f1: 4000, q: 1, gain: 0.3, attack: 0.3 }); break;
      case 'perk': [784, 988, 1175, 1568].forEach((f, i) => this._tone(f, 0.3, { type: 'triangle', gain: 0.16, when: i * 0.05 })); this._tone(392, 0.5, { type: 'sine', gain: 0.2 }); break;
      case 'combo': this._tone(1046, 0.08, { type: 'triangle', gain: 0.12 }); this._tone(1568, 0.12, { type: 'triangle', gain: 0.1, when: 0.05 }); break;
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
  setTension(x) { this.tension += (x - this.tension) * 0.02; } // smoothed: music swells, doesn't jump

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
    // music sequencer (16th-note steps)
    if (this.musicOn && this.playingMusic && this._song) {
      const m = this._music, S = this._song;
      const bpm = S.bpm + (S.tempoUp || 0) * this.tension;
      const stepDur = 60 / bpm / 4;
      if (m.next < now) m.next = now + 0.05;
      while (m.next < now + 0.25) {
        this._musicStep(S, m.step, m.next - now, stepDur);
        m.step++; m.next += stepDur;
      }
    }
    // ambient
    for (const a of this._amb) a(now);
  }

  // ---------------------------------------------------------------- music
  // Songs are written as 8th-note strings: note names (A4, C#5, Bb3), '-' = hold, '.' = rest.
  // One string per bar; the sequencer runs in 16ths, so token i lands on step 2i.
  static parseBar(str, shift = 0) {
    const out = [];
    const tok = str.trim().split(/\s+/);
    const N = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    tok.forEach((t, i) => {
      if (t === '.' || t === '-') return;
      const m = /^([A-G])(#|b)?(-?\d)$/.exec(t);
      if (!m) return;
      let midi = 12 * (+m[3] + 1) + N[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + shift;
      let len = 1;
      while (tok[i + len] === '-') len++;
      out.push({ step: i * 2, midi, len: len * 2 });
    });
    return out;
  }

  static SONGS = {
    // playful title theme — 蚊子小夜曲
    menu: {
      bpm: 112, swing: 0.08,
      chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]],
      lead: [
        'A4 . C5 E5 D5 C5 A4 .', 'C5 - A4 . F4 A4 C5 .', 'E5 . G5 E5 D5 C5 D5 E5', 'D5 - - . B4 . G4 .',
        'A4 . C5 E5 A5 - G5 E5', 'F5 - E5 D5 C5 . A4 C5', 'B4 . D5 G5 F5 E5 D5 B4', 'G#4 - B4 - E5 - . .',
      ],
      bass: ['A2 . A3 . A2 . E3 .', 'F2 . F3 . F2 . C3 .', 'C3 . C4 . C3 . G3 .', 'G2 . G3 . G2 . D3 .',
        'A2 . A3 . A2 . E3 .', 'F2 . F3 . F2 . C3 .', 'G2 . G3 . G2 . B2 .', 'E2 . E3 . E2 . G#2 .'],
      leadType: 'triangle', leadGain: 0.16, bassType: 'triangle', bassCut: 900, padGain: 0.035,
      drums: 'bounce',
    },
    // sneaky night groove; layers come in as the danger rises
    stage: {
      bpm: 96, tempoUp: 26, swing: 0.1, layered: true,
      chords: [[50, 53, 57], [50, 53, 57], [46, 50, 53], [45, 49, 52], [50, 53, 57], [48, 52, 55], [46, 50, 53], [45, 49, 52]],
      lead: [
        'D5 . . F5 . E5 D5 .', 'A4 . . C5 . D5 . .', 'F5 . . D5 . Bb4 . C5', 'C#5 . E5 . A5 . G5 E5',
        'D5 . F5 . A5 . G5 F5', 'E5 . . G5 . E5 C5 .', 'D5 . Bb4 . F5 . D5 .', 'E5 - - . C#5 . A4 .',
      ],
      bass: ['D2 . D2 F2 . D2 G2 F2', 'D2 . D2 F2 . D2 A2 F2', 'Bb1 . Bb1 D2 . Bb1 C2 D2', 'A1 . A1 C#2 . E2 G2 C#2',
        'D2 . D2 F2 . D2 G2 F2', 'C2 . C2 E2 . C2 G2 E2', 'Bb1 . Bb1 D2 . Bb1 C2 D2', 'A1 . A1 C#2 . E2 G2 C#2'],
      leadType: 'square', leadGain: 0.07, bassType: 'sawtooth', bassCut: 520, padGain: 0.03,
      drums: 'groove',
    },
    // boss: driving riff
    boss: {
      bpm: 138, tempoUp: 10,
      chords: [[52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 51, 54]],
      lead: ['E5 . E5 G5 . E5 B5 A5', 'G5 . E5 . C5 . E5 G5', 'F#5 . D5 . A5 . F#5 D5', 'D#5 . F#5 . B5 - A5 F#5'],
      bass: ['E2 E3 E2 E3 E2 E3 D3 E3', 'C2 C3 C2 C3 C2 C3 B2 C3', 'D2 D3 D2 D3 D2 D3 C#3 D3', 'B1 B2 B1 B2 B1 B2 A2 B2'],
      leadType: 'sawtooth', leadGain: 0.065, bassType: 'sawtooth', bassCut: 700, padGain: 0.03,
      drums: 'drive',
    },
    // final boss: bigger, darker, with a choir pad
    final: {
      bpm: 148, tempoUp: 8,
      chords: [[48, 51, 55], [44, 48, 51], [51, 55, 58], [46, 50, 53]],
      lead: ['C5 . Eb5 G5 C6 . Bb5 G5', 'Ab5 . G5 Eb5 C5 . Eb5 .', 'G5 . Bb5 . Eb6 . D6 Bb5', 'D6 - C6 Bb5 - . F5 Bb5'],
      bass: ['C2 C3 C2 C3 C2 C3 Bb2 C3', 'Ab1 Ab2 Ab1 Ab2 Ab1 Ab2 G2 Ab2', 'Eb2 Eb3 Eb2 Eb3 Eb2 Eb3 D3 Eb3', 'Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 A2 Bb2'],
      leadType: 'square', leadGain: 0.075, bassType: 'sawtooth', bassCut: 650, padGain: 0.055, choir: true,
      drums: 'drive',
    },
  };

  // Start (or switch to) a song. Keeps the wish if the context is not ready yet.
  playMusic(name, opts = {}) {
    this.song = name; this.songOpts = opts;
    this.playingMusic = true;
    if (!this.ctx) return;
    const def = AudioEngine.SONGS[name];
    if (!def) return;
    const sh = opts.shift || 0;
    const prev = this._song;
    const t = this.ctx.currentTime;
    const build = () => ({
      ...def,
      lead: def.lead.map((b) => AudioEngine.parseBar(b, sh)),
      bass: def.bass.map((b) => AudioEngine.parseBar(b, sh)),
      chords: def.chords.map((c) => c.map((m) => m + sh)),
      name, shift: sh,
    });
    if (prev && prev.name === name && prev.shift === sh) { this.musicBus.gain.setTargetAtTime(1, t, 0.3); return; }
    const delay = opts.delay || 0;
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setTargetAtTime(0, t, 0.12);
    clearTimeout(this._swap);
    this._swap = setTimeout(() => {
      this._song = build();
      this._music = { step: 0, next: 0 };
      const t2 = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(t2);
      this.musicBus.gain.setValueAtTime(0, t2);
      this.musicBus.gain.linearRampToValueAtTime(1, t2 + 0.6);
    }, prev ? 350 + delay * 1000 : delay * 1000);
  }
  startMusic(name = 'stage', opts) { this.playMusic(name, opts); }
  stopMusic() {
    this.playingMusic = false; this.song = null;
    clearTimeout(this._swap);
    if (this.ctx) this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    this._song = null;
  }

  // short fanfares for the results screen
  jingle(kind) {
    if (!this.ctx) return;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const T = (m, w, d, o = {}) => this._tone(mtof(m), d, { bus: this.musicOut, ...o, when: w });
    if (kind === 'win') {
      [[60, 0], [64, 0.12], [67, 0.24], [72, 0.36], [67, 0.6], [72, 0.72]].forEach(([m, w]) => T(m, w, 0.22, { type: 'square', gain: 0.09 }));
      [72, 76, 79, 84].forEach((m) => T(m, 0.9, 1.4, { type: 'triangle', gain: 0.1, attack: 0.02 }));
      [48, 55].forEach((m) => T(m, 0.9, 1.4, { type: 'sawtooth', gain: 0.07, attack: 0.02 }));
      this._noise(1.2, { type: 'highpass', f0: 5000, gain: 0.12, attack: 0.02, bus: this.musicOut, when: 0.9 });
    } else {
      [[67, 0], [66, 0.32], [65, 0.64]].forEach(([m, w]) => T(m, w, 0.3, { type: 'square', gain: 0.08 }));
      T(64, 0.96, 1.2, { type: 'square', gain: 0.08, f1: mtof(58) });
      T(40, 0.96, 1.2, { type: 'triangle', gain: 0.15 });
    }
  }

  // ------- instruments (all write to musicBus)
  _kick(w, g = 0.6) {
    const c = this.ctx, t = c.currentTime + w;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    const gg = c.createGain(); gg.gain.setValueAtTime(g, t); gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(gg).connect(this.musicBus); o.start(t); o.stop(t + 0.3);
  }
  _snare(w, g = 0.3) {
    this._noise(0.16, { type: 'highpass', f0: 1400, gain: g, bus: this.musicBus, when: w });
    this._tone(190, 0.09, { type: 'triangle', gain: g * 0.7, f1: 120, bus: this.musicBus, when: w });
  }
  _hat(w, g = 0.07, open = false) {
    this._noise(open ? 0.14 : 0.035, { type: 'highpass', f0: 7500, gain: g, bus: this.musicBus, when: w });
  }
  _bass(w, midi, dur, type, cut, g = 0.22) {
    const c = this.ctx, t = c.currentTime + w;
    const o = c.createOscillator(); o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(cut * 2.4, t); f.frequency.exponentialRampToValueAtTime(cut * 0.6, t + Math.min(dur, 0.25));
    const gg = c.createGain();
    gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(g, t + 0.008);
    gg.gain.setValueAtTime(g, t + dur * 0.7); gg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(gg).connect(this.musicBus); o.start(t); o.stop(t + dur + 0.05);
  }
  _lead(w, midi, dur, type, g) {
    const c = this.ctx, t = c.currentTime + w;
    const fr = 440 * Math.pow(2, (midi - 69) / 12);
    const gg = c.createGain();
    gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(g, t + 0.012);
    gg.gain.setTargetAtTime(g * 0.6, t + 0.05, 0.12);
    gg.gain.setValueAtTime(g * 0.6, t + dur * 0.85); gg.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = type === 'triangle' ? 6000 : 3200;
    const vib = c.createOscillator(); vib.frequency.value = 5.5;
    const vg = c.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(fr * 0.008, t + Math.min(0.3, dur));
    vib.connect(vg);
    for (const det of [-5, 5]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = fr; o.detune.value = det;
      vg.connect(o.frequency); o.connect(f); o.start(t); o.stop(t + dur + 0.1);
    }
    f.connect(gg); gg.connect(this.musicBus); gg.connect(this.echoIn);
    vib.start(t); vib.stop(t + dur + 0.1);
  }
  _pad(w, notes, dur, g, choir) {
    const c = this.ctx, t = c.currentTime + w;
    const gg = c.createGain();
    gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(g, t + dur * 0.3);
    gg.gain.setValueAtTime(g, t + dur * 0.75); gg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = c.createBiquadFilter(); f.type = choir ? 'bandpass' : 'lowpass'; f.frequency.value = choir ? 900 : 1400; f.Q.value = choir ? 1.2 : 0.7;
    f.connect(gg).connect(this.musicBus);
    for (const m of notes) for (const det of [-7, 7]) {
      const o = c.createOscillator(); o.type = choir ? 'sawtooth' : 'triangle';
      o.frequency.value = 440 * Math.pow(2, (m + 12 - 69) / 12); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    }
  }
  _pluck(w, midi, g) {
    this._tone(440 * Math.pow(2, (midi - 69) / 12), 0.22, { type: 'triangle', gain: g, bus: this.musicBus, when: w });
  }

  _musicStep(S, s, w, sd) {
    const bars = S.chords.length;
    const bar = Math.floor(s / 16) % bars;
    const st = s % 16;
    const T = this.tension;
    // swing on off-8ths
    if (S.swing && st % 4 === 2) w += sd * S.swing * 2;
    const ch = S.chords[bar];
    const layered = S.layered;
    const sneak = layered ? T < 0.3 : false;     // quiet layer only
    const full = !layered || T > 0.3;
    const hot = !layered || T > 0.55;

    // pad on bar start
    if (st === 0) this._pad(w, ch, sd * 16, S.padGain * (layered ? 0.8 + T * 0.6 : 1), S.choir);
    // bass
    for (const n of S.bass[bar]) if (n.step === st) this._bass(w, n.midi, n.len * sd * 0.9, S.bassType, S.bassCut * (1 + T * 0.5), layered ? 0.16 + T * 0.08 : 0.2);
    // lead
    if (hot) for (const n of S.lead[bar]) if (n.step === st) this._lead(w, n.midi, n.len * sd, S.leadType, S.leadGain * (layered ? 0.6 + T * 0.6 : 1));
    // sneaky plucked arpeggio when calm
    if (layered && sneak && st % 4 === 0) this._pluck(w, ch[(st / 4) % 3] + 12, 0.05);
    if (layered && !hot && st % 4 === 2 && full) this._pluck(w, ch[(st / 2) % 3] + 24, 0.04);
    // drums
    switch (S.drums) {
      case 'bounce':
        if (st % 8 === 0) this._kick(w, 0.45);
        if (st === 4 || st === 12) this._snare(w, 0.12);
        if (st % 4 === 2) this._hat(w, 0.06);
        break;
      case 'groove':
        if (sneak) { if (st % 4 === 2) this._hat(w, 0.035); if (st === 0) this._kick(w, 0.25); break; }
        if (st === 0 || st === 10 || (hot && st === 7)) this._kick(w, 0.5);
        if (st === 4 || st === 12) this._snare(w, 0.16 + T * 0.1);
        if (st % 2 === 0 || T > 0.7) this._hat(w, 0.04 + T * 0.03, st === 14);
        break;
      case 'drive':
        if (st % 4 === 0) this._kick(w, 0.6);
        if (st === 4 || st === 12) this._snare(w, 0.24);
        if (bar === bars - 1 && st >= 12) this._snare(w, 0.14);
        this._hat(w, st % 4 === 2 ? 0.09 : 0.045, st % 8 === 6);
        break;
    }
  }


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
