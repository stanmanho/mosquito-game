import { clamp } from './util.js';

// Unified input: device tilt (gyro), device shake (accelerometer), microphone blow,
// on-screen joystick + buttons, keyboard and mouse.
export class Input {
  constructor() {
    this.steer = { x: 0, y: 0 };
    this.act = false;      // hold: boost while flying / suck when landed
    this.brake = false;    // hold: hover
    this.events = new Set();
    this.mode = 'touch';   // 'tilt' | 'touch'
    this.sens = 1;
    this.invert = false;
    this.tiltOK = false;
    this.motionOK = false;
    this.micOK = false;
    this.raw = { s: 0, p: 0 };
    this.calib = { s: 0, p: 0 };
    this.shake = 0;        // accumulated shake energy (decays)
    this._lastShake = 0;
    this.keys = new Set();
    this.joy = { id: null, cx: 0, cy: 0, x: 0, y: 0 };
    this.holds = { act: new Set(), brake: new Set() };
    this.mouseAct = false;
    this.enabled = false;
    this._bind();
  }

  _bind() {
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      const map = { KeyE: 'dodge', KeyJ: 'dodge', KeyQ: 'skill', KeyK: 'skill', KeyT: 'thermal', Escape: 'pause', KeyP: 'pause', KeyC: 'calibrate' };
      if (map[e.code]) this.events.add(map[e.code]);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.holds.act.clear(); this.holds.brake.clear(); });

    const zone = document.getElementById('joyZone');
    const base = document.getElementById('joyBase');
    const knob = document.getElementById('joyKnob');
    const R = 60;
    zone.addEventListener('pointerdown', (e) => {
      if (this.joy.id !== null) return;
      e.preventDefault();
      zone.setPointerCapture?.(e.pointerId);
      this.joy.id = e.pointerId; this.joy.cx = e.clientX; this.joy.cy = e.clientY; this.joy.x = this.joy.y = 0;
      if (this.mode === 'tilt') { this.holds.brake.add('zone'); return; }
      base.style.display = 'block';
      base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px';
      knob.style.transform = 'translate(-50%,-50%)';
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joy.id || this.mode === 'tilt') return;
      let dx = e.clientX - this.joy.cx, dy = e.clientY - this.joy.cy;
      const l = Math.hypot(dx, dy);
      if (l > R) { dx *= R / l; dy *= R / l; }
      this.joy.x = dx / R; this.joy.y = dy / R;
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    });
    const end = (e) => {
      if (e.pointerId !== this.joy.id) return;
      this.joy.id = null; this.joy.x = this.joy.y = 0;
      base.style.display = 'none';
      this.holds.brake.delete('zone');
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

    const hold = (id, key) => {
      const el = document.getElementById(id);
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); this.holds[key].add(e.pointerId); el.classList.add('on'); });
      const up = (e) => { this.holds[key].delete(e.pointerId); if (!this.holds[key].size) el.classList.remove('on'); };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    };
    hold('bAct', 'act');
    hold('bBrake', 'brake');
    const tap = (id, ev) => document.getElementById(id).addEventListener('pointerdown', (e) => { e.preventDefault(); this.events.add(ev); });
    tap('bDodge', 'dodge');
    tap('bSkill', 'skill');
    tap('bThermal', 'thermal');
    tap('bPause', 'pause');

    const canvas = document.getElementById('c');
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0) this.mouseAct = true; });
    addEventListener('mouseup', () => (this.mouseAct = false));
    // prevent iOS gestures
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { if (e.target.closest?.('.scrollable, input, select, label')) return; e.preventDefault(); }, { passive: false });
  }

  // Must be called from a user gesture (iOS permission prompt).
  async enableSensors() {
    const ask = async (Ev) => {
      if (Ev && typeof Ev.requestPermission === 'function') {
        try { return (await Ev.requestPermission()) === 'granted'; } catch { return false; }
      }
      return !!Ev;
    };
    const okO = await ask(window.DeviceOrientationEvent);
    const okM = await ask(window.DeviceMotionEvent);
    if (okO && !this._oBound) {
      this._oBound = true;
      addEventListener('deviceorientation', (e) => this._onOrient(e));
    }
    if (okM && !this._mBound) {
      this._mBound = true;
      addEventListener('devicemotion', (e) => this._onMotion(e));
    }
    // wait briefly to see if real data arrives (desktop browsers expose the API without data)
    await new Promise((r) => setTimeout(r, 600));
    return this.tiltOK;
  }

  _screenAngle() {
    const a = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
    return ((a % 360) + 360) % 360;
  }

  _onOrient(e) {
    if (e.beta == null || e.gamma == null) return;
    this.tiltOK = true;
    const b = e.beta, g = e.gamma;
    let s, p;
    switch (this._screenAngle()) {
      case 90: s = b; p = -g; break;
      case 270: s = -b; p = g; break;
      case 180: s = -g; p = -b; break;
      default: s = g; p = b;
    }
    this.raw.s = s; this.raw.p = p;
    if (!this._calibrated) { this.calibrate(); this._calibrated = true; }
  }

  _onMotion(e) {
    const a = e.acceleration;
    let mag = 0;
    if (a && a.x != null) mag = Math.hypot(a.x, a.y, a.z);
    else if (e.accelerationIncludingGravity && e.accelerationIncludingGravity.x != null) {
      const g = e.accelerationIncludingGravity;
      mag = Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81);
    }
    if (mag > 0) this.motionOK = true;
    this.shake = Math.min(100, this.shake + Math.max(0, mag - 6) * 0.6);
    const now = performance.now();
    if (mag > 17 && now - this._lastShake > 450) {
      this._lastShake = now;
      this.events.add('shake');
    }
  }

  async enableMic() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser(); an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      this._mic = () => {
        an.getByteTimeDomainData(buf);
        let s = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; s += v * v; }
        return Math.sqrt(s / buf.length);
      };
      this.micOK = true;
      return true;
    } catch { return false; }
  }

  calibrate() { this.calib.s = this.raw.s; this.calib.p = this.raw.p; }

  update(dt) {
    let x = 0, y = 0;
    if (this.mode === 'tilt' && this.tiltOK) {
      const range = 22 / this.sens;
      const dz = (v) => (Math.abs(v) < 2 ? 0 : v - Math.sign(v) * 2);
      x = clamp(dz(this.raw.s - this.calib.s) / range, -1, 1);
      y = clamp(-dz(this.raw.p - this.calib.p) / range, -1, 1);
    } else {
      x = this.joy.x * Math.min(1.4, this.sens);
      y = -this.joy.y * Math.min(1.4, this.sens);
    }
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x = -1;
    if (k.has('KeyD') || k.has('ArrowRight')) x = 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y = 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y = -1;
    if (this.invert) y = -y;
    this.steer.x = clamp(x, -1, 1);
    this.steer.y = clamp(y, -1, 1);
    this.act = this.holds.act.size > 0 || k.has('Space') || this.mouseAct;
    this.brake = this.holds.brake.size > 0 || k.has('ShiftLeft') || k.has('ShiftRight');
    this.shake = Math.max(0, this.shake - dt * 30);
    if (this.micOK && this._mic) {
      const lvl = this._mic();
      if (lvl > 0.25) this.events.add('blow');
    }
  }

  pop(name) {
    if (this.events.has(name)) { this.events.delete(name); return true; }
    return false;
  }
  clear() { this.events.clear(); }
}
