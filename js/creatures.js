import * as THREE from 'three';
import { Tex } from './textures.js';
import { clamp, rand, damp } from './util.js';
import { Faces, buildFaceMask, buildHair, ellipsoidHead } from './faces.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _v = V(), _v2 = V();
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
const shadow = (g) => { g.traverse((m) => { if (m.isMesh) { m.castShadow = true; } }); return g; };
const heat = (g, h) => { g.traverse((m) => { if (m.isMesh) m.userData.heat = h; }); return g; };

// ------------------------------------------------------------------ models
function wingMesh(len, width, color, opacity = 0.55) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.bezierCurveTo(width * 0.6, len * 0.15, width * 0.6, len * 0.85, width * 0.15, len);
  sh.bezierCurveTo(-width * 0.25, len * 1.02, -width * 0.45, len * 0.6, -width * 0.35, len * 0.3);
  sh.lineTo(0, 0);
  const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, map: Tex.wing() }));
  return m;
}

function buildDragonfly(scale = 1, colors = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const S = 0.001 * scale;
  const c1 = colors.body ?? 0x2a7a5a, c2 = colors.tail ?? 0x2f9fd0, eye = colors.eye ?? 0x3ad0ff;
  const bm = std(c1, { metalness: 0.5, roughness: 0.3 });
  const tm = std(c2, { metalness: 0.6, roughness: 0.25 });
  const sph = new THREE.SphereGeometry(1, 16, 12);
  const th = new THREE.Mesh(sph, bm); th.scale.set(5 * S, 5.5 * S, 8 * S); body.add(th);
  const head = new THREE.Mesh(sph, bm); head.scale.set(5 * S, 4.5 * S, 4 * S); head.position.z = -9 * S; body.add(head);
  const em = new THREE.MeshPhysicalMaterial({ color: eye, metalness: 0.4, roughness: 0.1, clearcoat: 1, iridescence: 0.8, emissive: eye, emissiveIntensity: 0.25 });
  const eyes = [];
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(sph, em); e.scale.set(3.8 * S, 4 * S, 3.6 * S); e.position.set(sx * 3.2 * S, 1.2 * S, -10 * S); body.add(e); eyes.push(e); }
  if (colors.face) {
    // 全家出動: mom's look-alike face on the queen, bug eyes perched on her hair like a crown
    head.material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: Tex.skin(colors.face.skin), roughness: 0.6 });
    head.scale.set(6 * S, 6.6 * S, 5 * S); head.position.set(0, 1 * S, -11 * S);
    eyes.forEach((e, i) => { e.scale.multiplyScalar(0.75); e.position.set((i ? 1 : -1) * 4.6 * S, 7.6 * S, -8.5 * S); });
    body.add(buildFaceMask(colors.face.tex, ellipsoidHead([0, 1 * S, -11 * S], [6 * S, 6.6 * S, 5 * S], -1)));
    body.add(buildHair(colors.face, [0, 1 * S, -11 * S], [6 * S, 6.6 * S, 5 * S], -1));
  }
  for (let i = 0; i < 10; i++) {
    const s = new THREE.Mesh(sph, i % 2 ? tm : bm);
    s.scale.set(1.9 * S, 1.9 * S, 3.4 * S); s.position.z = (9 + i * 5) * S; s.position.y = -i * 0.25 * S; body.add(s);
  }
  const wings = [];
  for (const [z, len] of [[-2, 40], [3, 37]]) {
    for (const sx of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(sx * 3 * S, 4 * S, z * S); body.add(piv);
      const w = wingMesh(len * S, 9 * S, colors.wing ?? 0xe8f4ff, 0.5);
      w.rotation.set(-Math.PI / 2, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
      piv.add(w); wings.push({ piv, sx, ph: z > 0 ? Math.PI * 0.5 : 0 });
    }
  }
  const legM = std(0x1a1a1a);
  for (let i = 0; i < 6; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.4 * S, 0.4 * S, 9 * S, 4), legM);
    l.position.set((i % 2 ? 1 : -1) * 3 * S, -5 * S, (-5 + Math.floor(i / 2) * 4) * S); l.rotation.set(0.6, 0, (i % 2 ? 1 : -1) * 0.5); body.add(l);
  }
  shadow(root); heat(root, 0.3);
  let t = rand(0, 10);
  return {
    root, body, em,
    update(dt, k = 1) {
      t += dt;
      for (const w of wings) w.piv.rotation.z = w.sx * Math.sin(t * 55 * k + w.ph) * 0.6;
    },
  };
}

function buildBat() {
  const root = new THREE.Group();
  const fur = std(0x2a2020, { roughness: 0.9 });
  const mem = new THREE.MeshStandardMaterial({ color: 0x3a2a2a, roughness: 0.8, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
  const sph = new THREE.SphereGeometry(1, 14, 10);
  const b = new THREE.Mesh(sph, fur); b.scale.set(0.022, 0.02, 0.04); root.add(b);
  const h = new THREE.Mesh(sph, fur); h.scale.set(0.018, 0.017, 0.018); h.position.set(0, 0.008, -0.04); root.add(h);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.025, 6), fur); ear.position.set(sx * 0.01, 0.03, -0.042); ear.rotation.z = -sx * 0.3; root.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.003, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff4020 })); eye.position.set(sx * 0.007, 0.012, -0.056); root.add(eye);
  }
  const wings = [];
  for (const sx of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(sx * 0.015, 0.005, -0.01); root.add(piv);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.03); sh.lineTo(0.06, 0.04); sh.lineTo(0.14, 0.01); sh.quadraticCurveTo(0.11, -0.01, 0.1, -0.04);
    sh.quadraticCurveTo(0.07, -0.02, 0.05, -0.05); sh.quadraticCurveTo(0.03, -0.02, 0, -0.04); sh.lineTo(0, 0.03);
    const w = new THREE.Mesh(new THREE.ShapeGeometry(sh, 6), mem);
    w.rotation.x = -Math.PI / 2; w.scale.x = sx;
    piv.add(w); wings.push({ piv, sx });
  }
  shadow(root); heat(root, 0.85);
  let t = rand(0, 10);
  return {
    root,
    update(dt, k = 1) { t += dt; for (const w of wings) w.piv.rotation.z = w.sx * Math.sin(t * 16 * k) * 0.9; },
  };
}

// ------------------------------------------------------------------ flying predators
// kind: 'dragonfly' | 'bat' | 'queen'
export class Flyer {
  constructor(kind, home, o = {}) {
    this.kind = kind;
    this.name = { dragonfly: '蜻蜓', bat: '蝙蝠', queen: '蜻蜓女王' }[kind];
    this.home = home.clone();
    this.o = {
      speed: kind === 'bat' ? 1.1 : kind === 'queen' ? 1.15 : 1.05,
      turn: kind === 'bat' ? 2.4 : kind === 'queen' ? 3.2 : 3.6,
      detect: kind === 'bat' ? 3.2 : kind === 'queen' ? 30 : 2.0,
      lungeR: kind === 'queen' ? 0.7 : 0.38,
      lungeSpeed: kind === 'queen' ? 3.6 : 3.0,
      windup: kind === 'queen' ? 0.45 : kind === 'bat' ? 0.4 : 0.36,
      dmg: kind === 'queen' ? 55 : kind === 'bat' ? 34 : 32,
      hitR: kind === 'queen' ? 0.13 : 0.06,
      wander: 1.2, chaseTime: kind === 'queen' ? 99 : kind === 'bat' ? 5 : 6, rest: kind === 'queen' ? 1.4 : 4,
      ...o,
    };
    if (kind === 'bat') this.model = buildBat();
    else if (kind === 'queen') this.model = buildDragonfly(5.5, { body: 0x7a1a10, tail: 0xd8a020, eye: 0xff3020, wing: 0xffe0b0, face: Faces.get('queen') });
    else this.model = buildDragonfly(1, o.colors || {});
    this.group = this.model.root;
    this.pos = home.clone().add(V(rand(-0.5, 0.5), rand(-0.2, 0.2), rand(-0.5, 0.5)));
    this.vel = V(rand(-1, 1), 0, rand(-1, 1)).setLength(0.4);
    this.state = 'patrol'; this.t = rand(0, 10); this.st = 0; this.cd = rand(1, 3); this.chaseT = 0;
    this.speedMul = 1;
    this.group.position.copy(this.pos);
  }
  steer(desired, speed, dt) {
    const cur = this.vel.clone();
    const cl = cur.length() || 0.01;
    const want = desired.clone().normalize();
    const curDir = cur.divideScalar(cl);
    const ang = Math.acos(clamp(curDir.dot(want), -1, 1));
    const maxA = this.o.turn * dt;
    let dir;
    if (ang <= maxA || ang < 1e-4) dir = want;
    else {
      const axis = V().crossVectors(curDir, want);
      if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0);
      dir = curDir.applyAxisAngle(axis.normalize(), maxA);
    }
    const sp = damp(cl, speed, 3, dt);
    this.vel.copy(dir).multiplyScalar(sp);
  }
  update(dt, g, p) {
    this.t += dt; this.cd -= dt;
    if (g._flyTok && g._flyTok.state !== 'windup' && g._flyTok.state !== 'lunge') g._flyTok = null;
    const o = this.o;
    const alive = p && !p.dead && p.pos.y > -10;
    const to = alive ? _v.subVectors(p.pos, this.pos) : V(0, 0, 1);
    const d = to.length();
    const sm = this.speedMul;
    if (this.state === 'patrol') {
      const wp = this.home.clone().add(V(Math.sin(this.t * 0.5) * o.wander, Math.sin(this.t * 0.9) * 0.3, Math.cos(this.t * 0.37) * o.wander));
      this.steer(wp.sub(this.pos), 0.6 * sm, dt);
      let notice = alive && d < o.detect && !p.cloaked;
      if (this.kind === 'bat') notice = notice && (p.noise > 0.2 || d < 1.0);
      if (notice && this.cd <= 0) { this.state = 'chase'; this.chaseT = 0; if (this.kind !== 'queen') g.ui.toast(`${this.name}盯上你了！`); }
    } else if (this.state === 'chase') {
      this.chaseT += dt;
      const pred = p.pos.clone().addScaledVector(p.vel, 0.35);
      this.steer(pred.sub(this.pos), o.speed * sm, dt);
      if (!alive || p.cloaked || this.chaseT > o.chaseTime || d > o.detect * 1.6) { this.state = 'rest'; this.st = 0; }
      else if (d < o.lungeR && this.cd <= 0 && (!g._flyTok || g._flyTok === this) && (g.hazards.clock || 0) > (g._flyGapUntil || 0)) {
        g._flyTok = this;
        this.state = 'windup'; this.st = 0;
        this.threat = { type: this.kind, windup: o.windup * g.assist, phase: 'windup', target: p.pos.clone(), owner: this };
        g.onThreat(this.threat);
        g.audio.sfx(this.kind === 'bat' ? 'screech' : 'whir');
      }
    } else if (this.state === 'windup') {
      this.st += dt;
      this.vel.multiplyScalar(Math.exp(-6 * dt));
      if (alive) this.threat.target.copy(p.pos);
      this.vel.addScaledVector(to.clone().normalize(), -0.4 * dt);
      if (this.st > o.windup * g.assist) {
        this.state = 'lunge'; this.st = 0;
        this.threat.phase = 'strike';
        const aim = alive ? p.pos.clone().addScaledVector(p.vel, 0.12).sub(this.pos).normalize() : V(0, 0, 1);
        this.vel.copy(aim).multiplyScalar(o.lungeSpeed * Math.max(1, sm * 0.9));
        g.audio.sfx('whoosh-big');
      }
    } else if (this.state === 'lunge') {
      this.st += dt;
      if (alive && d < o.hitR + p.radius && !this.hit) { this.hit = true; g.hitPlayer(o.dmg, this.kind, this.pos.clone()); }
      if (this.st > 0.28) {
        if (!this.hit && alive && d < 0.3) g.nearMiss(this.pos.clone());
        this.hit = false; this.state = 'recover'; this.st = 0; this.cd = (this.kind === 'queen' ? 1.3 : 1.7) / Math.max(0.6, sm);
        g.onThreatEnd?.(this.threat);
        if (g._flyTok === this) { g._flyTok = null; g._flyGapUntil = (g.hazards.clock || 0) + (this.kind === 'queen' ? 0.9 : 1.5); }
      }
    } else if (this.state === 'recover') {
      this.st += dt;
      this.vel.multiplyScalar(Math.exp(-2.5 * dt));
      if (this.st > 0.6) this.state = alive && d < o.detect ? 'chase' : 'patrol';
    } else if (this.state === 'rest') {
      this.st += dt;
      this.steer(this.home.clone().sub(this.pos), 0.7 * sm, dt);
      if (this.st > o.rest) { this.state = 'patrol'; this.cd = 0.5; }
    }
    this.pos.addScaledVector(this.vel, dt);
    // bounds
    const B = g.stage.bounds;
    for (const ax of ['x', 'y', 'z']) {
      const lo = B.min[ax] + (ax === 'y' ? 0.15 : 0.2), hi = B.max[ax] - 0.15;
      if (this.pos[ax] < lo) { this.pos[ax] = lo; this.vel[ax] = Math.abs(this.vel[ax]); }
      if (this.pos[ax] > hi) { this.pos[ax] = hi; this.vel[ax] = -Math.abs(this.vel[ax]); }
    }
    this.group.position.copy(this.pos);
    if (this.vel.lengthSq() > 1e-4) {
      const look = this.pos.clone().sub(this.vel);
      this.group.lookAt(look);
    }
    this.model.update(dt, this.state === 'lunge' ? 1.6 : 1);
    if (this.model.em) this.model.em.emissiveIntensity = this.state === 'windup' ? 1.5 + Math.sin(this.t * 40) : 0.25;
    if (this.kind === 'bat' && this.state === 'chase' && Math.random() < dt * 2) g.fx.glow(this.pos, 0x6688ff, 0.12, 0.4);
  }
}

// ------------------------------------------------------------------ frog
export class Frog {
  constructor(pos, area) {
    this.name = '青蛙';
    this.area = area; // [x0,x1,z0,z1] it may hop within
    this.group = new THREE.Group();
    const skin = std(0x4f8a3a, { roughness: 0.4 }), belly = std(0xd8d890, { roughness: 0.6 });
    const sph = new THREE.SphereGeometry(1, 16, 12);
    const b = new THREE.Mesh(sph, skin); b.scale.set(0.045, 0.032, 0.055); b.position.y = 0.032; this.group.add(b);
    const bl = new THREE.Mesh(sph, belly); bl.scale.set(0.04, 0.02, 0.045); bl.position.set(0, 0.018, -0.008); this.group.add(bl);
    this.throat = new THREE.Mesh(sph, belly); this.throat.scale.set(0.025, 0.015, 0.02); this.throat.position.set(0, 0.022, -0.045); this.group.add(this.throat);
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(sph, skin); e.scale.setScalar(0.013); e.position.set(sx * 0.024, 0.06, -0.035); this.group.add(e);
      const pu = new THREE.Mesh(sph, std(0x111111, { roughness: 0.1 })); pu.scale.setScalar(0.008); pu.position.set(sx * 0.027, 0.065, -0.044); this.group.add(pu);
      const leg = new THREE.Mesh(sph, skin); leg.scale.set(0.018, 0.014, 0.04); leg.position.set(sx * 0.045, 0.015, 0.03); this.group.add(leg);
    }
    this.tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 6), std(0xe06070));
    this.tongue.visible = false;
    this.tongueRoot = new THREE.Group(); this.tongueRoot.add(this.tongue);
    this.group.add(this.tongueRoot);
    shadow(this.group); heat(this.group, 0.25);
    this.pos = pos.clone(); this.y0 = pos.y;
    this.group.position.copy(this.pos);
    this.state = 'idle'; this.t = rand(0, 5); this.cd = 1; this.hopCd = rand(1, 3);
  }
  update(dt, g, p) {
    this.t += dt; this.cd -= dt; this.hopCd -= dt;
    const alive = p && !p.dead && p.pos.y > -10;
    const mouth = this.group.localToWorld(V(0, 0.03, -0.055));
    const d = alive ? mouth.distanceTo(p.pos) : 99;
    this.throat.scale.y = 0.015 + Math.max(0, Math.sin(this.t * 3)) * 0.008;
    if (alive && this.state !== 'hop') this.group.rotation.y = damp(this.group.rotation.y, Math.atan2(-(p.pos.x - this.pos.x), -(p.pos.z - this.pos.z)), 4, dt);
    if (this.state === 'idle') {
      if (alive && d < 0.75 && this.cd <= 0) {
        this.state = 'windup'; this.st = 0;
        this.threat = { type: 'frog', windup: 0.35 * g.assist, phase: 'windup', target: p.pos.clone(), owner: this };
        g.onThreat(this.threat); g.audio.sfx('croak');
      } else if (alive && d < 2.4 && this.hopCd <= 0) {
        // hop toward the player
        const dir = V(p.pos.x - this.pos.x, 0, p.pos.z - this.pos.z);
        const L = Math.min(dir.length() - 0.35, 0.6);
        if (L > 0.1) {
          dir.setLength(L);
          this.hopFrom = this.pos.clone(); this.hopTo = this.pos.clone().add(dir);
          const A = this.area; this.hopTo.x = clamp(this.hopTo.x, A[0], A[1]); this.hopTo.z = clamp(this.hopTo.z, A[2], A[3]);
          this.state = 'hop'; this.st = 0; g.audio.sfx('croak');
        }
        this.hopCd = rand(1.4, 2.6);
      }
    } else if (this.state === 'hop') {
      this.st += dt;
      const k = Math.min(1, this.st / 0.45);
      this.pos.lerpVectors(this.hopFrom, this.hopTo, k);
      this.pos.y = this.y0 + Math.sin(k * Math.PI) * 0.25;
      if (k >= 1) { this.state = 'idle'; this.pos.y = this.y0; }
    } else if (this.state === 'windup') {
      this.st += dt;
      this.throat.scale.y = 0.03;
      if (alive) this.threat.target.copy(p.pos);
      if (this.st > 0.35 * g.assist) { this.state = 'strike'; this.st = 0; this.aim = alive ? p.pos.clone() : mouth.clone(); g.audio.sfx('tongue'); this.threat.phase = 'strike'; }
    } else if (this.state === 'strike') {
      this.st += dt;
      const k = Math.min(1, this.st / 0.08);
      const aim = this.aim.clone();
      if (mouth.distanceTo(aim) > 0.85) aim.sub(mouth).setLength(0.85).add(mouth);
      const tip = mouth.clone().lerp(aim, k);
      this.showTongue(mouth, tip);
      if (k >= 1 && !this.resolved) {
        this.resolved = true;
        if (alive && tip.distanceTo(p.pos) < 0.05 + p.radius) g.hitPlayer(60, 'frog', tip);
        else if (alive && tip.distanceTo(p.pos) < 0.25) g.nearMiss(tip);
      }
      if (this.st > 0.25) { this.state = 'idle'; this.tongue.visible = false; this.resolved = false; this.cd = 1.3; g.onThreatEnd?.(this.threat); }
    }
    this.group.position.copy(this.pos);
  }
  showTongue(a, b) {
    const inv = this.group.matrixWorld.clone().invert();
    const la = a.clone().applyMatrix4(inv), lb = b.clone().applyMatrix4(inv);
    this.tongue.visible = true;
    this.tongue.position.copy(la).add(lb).multiplyScalar(0.5);
    this.tongue.scale.set(1, Math.max(0.001, la.distanceTo(lb)), 1);
    this.tongue.quaternion.setFromUnitVectors(V(0, 1, 0), lb.clone().sub(la).normalize());
  }
}

// ------------------------------------------------------------------ jumping spider (on a horizontal surface)
export class JumpingSpider {
  constructor(surface) {
    // surface: { y, x0, x1, z0, z1 }
    this.name = '跳蛛';
    this.s = surface;
    this.group = new THREE.Group();
    const fur = std(0x1a1614, { roughness: 0.95 });
    const sph = new THREE.SphereGeometry(1, 14, 10);
    const ab = new THREE.Mesh(sph, fur); ab.scale.set(0.014, 0.011, 0.017); ab.position.set(0, 0.012, 0.016); this.group.add(ab);
    const ce = new THREE.Mesh(sph, fur); ce.scale.set(0.012, 0.009, 0.012); ce.position.set(0, 0.011, -0.006); this.group.add(ce);
    const white = std(0xf2f2f2);
    for (const [x, z] of [[-0.006, 0.012], [0.006, 0.012], [0, 0.022]]) { const w = new THREE.Mesh(sph, white); w.scale.setScalar(0.003); w.position.set(x, 0.022, z); this.group.add(w); }
    const em = new THREE.MeshPhysicalMaterial({ color: 0x101010, roughness: 0.05, clearcoat: 1, metalness: 0.3 });
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(sph, em); e.scale.setScalar(0.0045); e.position.set(sx * 0.004, 0.013, -0.017); this.group.add(e); }
    this.legs = [];
    for (let i = 0; i < 8; i++) {
      const sx = i < 4 ? 1 : -1, k = i % 4;
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0014, 0.03, 4), fur);
      l.position.set(sx * 0.016, 0.006, -0.012 + k * 0.007); l.rotation.set(0, (k - 1.5) * 0.4 * sx, sx * 1.2);
      this.group.add(l); this.legs.push(l);
    }
    shadow(this.group); heat(this.group, 0.2);
    this.pos = V((surface.x0 + surface.x1) / 2, surface.y, (surface.z0 + surface.z1) / 2);
    this.vel = V(); this.state = 'idle'; this.t = rand(0, 5); this.cd = 1;
    this.group.position.copy(this.pos);
  }
  update(dt, g, p) {
    this.t += dt; this.cd -= dt;
    const S = this.s;
    const alive = p && !p.dead && p.pos.y > -10;
    const d = alive ? this.pos.distanceTo(p.pos) : 99;
    if (this.state === 'idle' || this.state === 'stalk') {
      if (alive && d < 1.4) {
        this.state = 'stalk';
        const tx = clamp(p.pos.x, S.x0, S.x1), tz = clamp(p.pos.z, S.z0, S.z1);
        const dx = tx - this.pos.x, dz = tz - this.pos.z, l = Math.hypot(dx, dz);
        if (l > 0.02) { const st = Math.min(l, 0.28 * dt); this.pos.x += (dx / l) * st; this.pos.z += (dz / l) * st; for (let i = 0; i < 8; i++) this.legs[i].rotation.x = Math.sin(this.t * 20 + i) * 0.4; }
        this.group.rotation.y = Math.atan2(-(p.pos.x - this.pos.x), -(p.pos.z - this.pos.z));
        if (d < 0.75 && p.pos.y > S.y - 0.05 && this.cd <= 0) {
          this.state = 'windup'; this.st = 0;
          this.threat = { type: 'jumper', windup: 0.4 * g.assist, phase: 'windup', target: p.pos.clone(), owner: this };
          g.onThreat(this.threat);
        }
      } else this.state = 'idle';
    } else if (this.state === 'windup') {
      this.st += dt;
      this.group.scale.y = 0.75;
      if (alive) this.threat.target.copy(p.pos);
      if (this.st > 0.4 * g.assist) {
        this.group.scale.y = 1;
        const aim = alive ? p.pos.clone().addScaledVector(p.vel, 0.2) : this.pos.clone();
        const dir = aim.sub(this.pos);
        const T = 0.32;
        this.vel.set(dir.x / T, dir.y / T + 0.5 * 4 * T, dir.z / T);
        if (this.vel.length() > 3.2) this.vel.setLength(3.2);
        this.state = 'leap'; this.st = 0; this.threat.phase = 'strike'; g.audio.sfx('swoosh');
      }
    } else if (this.state === 'leap') {
      this.st += dt;
      this.vel.y -= 4 * dt;
      this.pos.addScaledVector(this.vel, dt);
      if (alive && d < 0.04 + p.radius && !this.hit) { this.hit = true; g.hitPlayer(55, 'jumper', this.pos.clone()); }
      if (this.pos.y <= S.y && this.vel.y < 0) {
        if (!this.hit && alive && d < 0.3) g.nearMiss(this.pos.clone());
        this.pos.y = S.y; this.pos.x = clamp(this.pos.x, S.x0, S.x1); this.pos.z = clamp(this.pos.z, S.z0, S.z1);
        this.state = 'idle'; this.hit = false; this.cd = 1.6; g.onThreatEnd?.(this.threat);
      }
      if (this.pos.y < S.y - 1.5) { this.pos.set((S.x0 + S.x1) / 2, S.y, (S.z0 + S.z1) / 2); this.state = 'idle'; }
    }
    this.group.position.copy(this.pos);
  }
}

// ------------------------------------------------------------------ fly paper (sticky strip)
export class FlyPaper {
  constructor(top, len = 0.65) {
    this.name = '黏蠅紙';
    this.top = top.clone(); this.len = len;
    this.group = new THREE.Group(); this.group.position.copy(top);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.05, len, 1, 8), new THREE.MeshStandardMaterial({ color: 0xe8c840, roughness: 0.2, metalness: 0.1, side: THREE.DoubleSide }));
    strip.position.y = -len / 2; this.group.add(strip);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.04, 10), std(0xb03020)); cap.position.y = 0.0; this.group.add(cap);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.3, 3), std(0xffffff)); str.position.y = 0.17; this.group.add(str);
    for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 4), std(0x111111)); f.position.set(rand(-0.015, 0.015), -rand(0.05, len - 0.05), 0.003); this.group.add(f); }
    shadow(this.group);
    this.t = rand(0, 6); this.immune = 0;
    this.normal = V(1, 0, 0);
  }
  update(dt, g, p) {
    this.t += dt; this.immune -= dt;
    this.group.rotation.z = Math.sin(this.t * 0.8) * 0.06;
    this.group.rotation.y = Math.sin(this.t * 0.5) * 0.5;
    if (p.state === 'stuck' && p.stuckIn === this) { g.hurt(6 * dt, 'paper'); return; }
    if (p.dead || this.immune > 0 || p.state !== 'fly') return;
    const y = p.pos.y;
    if (y > this.top.y || y < this.top.y - this.len) return;
    const dx = p.pos.x - this.top.x, dz = p.pos.z - this.top.z;
    const hd = Math.hypot(dx, dz);
    if (hd < 0.03 + p.radius) {
      this.normal.set(dx, 0, dz).normalize();
      if (this.normal.lengthSq() < 0.5) this.normal.set(1, 0, 0);
      g.stickWeb(this);
    }
  }
}

// ------------------------------------------------------------------ range hood (suction)
export class RangeHood {
  constructor(pos, facing = V(0, 0, 1)) {
    this.name = '抽油煙機';
    this.intake = pos.clone().add(V(0, -0.1, 0));
    this.group = new THREE.Group(); this.group.position.copy(pos);
    const steel = std(0xc8ccd0, { metalness: 0.85, roughness: 0.25 });
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.42, 0.22, 4, 1), steel); hood.rotation.y = Math.PI / 4; hood.scale.z = 0.7; this.group.add(hood);
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.8, 0.18), steel); chim.position.y = 0.5; this.group.add(chim);
    const grill = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), new THREE.MeshStandardMaterial({ color: 0x333333, map: Tex.grid(), metalness: 0.6 }));
    grill.rotation.x = Math.PI / 2; grill.position.y = -0.112; this.group.add(grill);
    this.light = new THREE.PointLight(0xfff2d8, 1.0, 1.6, 2); this.light.position.y = -0.14; this.group.add(this.light);
    shadow(this.group);
    this.t = 0; this.hitCd = 0;
    this.lightSrc = { pos: this.intake.clone().add(V(0, -0.3, 0)), radius: 1.0, intensity: 0.6 };
  }
  update(dt, g, p) {
    this.t += dt; this.hitCd -= dt;
    if (Math.random() < dt * 8) g.fx.norm.emit({ pos: this.intake.clone().add(V(rand(-0.3, 0.3), -0.5, rand(-0.2, 0.2))), vel: V(0, 0.5, 0), life: 1, size: 0.02, size1: 0.06, color: new THREE.Color(0xdddddd), alpha: 0.05, fade: 'inout' });
    if (p.dead || p.state !== 'fly') return;
    const to = _v.subVectors(this.intake, p.pos);
    const d = to.length();
    if (d < 1.1) {
      p.ext.addScaledVector(to.normalize(), 1.1 * Math.pow(1 - d / 1.1, 1.2) * dt * 4);
      g.tint.smoke = Math.max(g.tint.smoke, (1 - d / 1.1) * 0.3);
    }
    if (d < 0.16 && this.hitCd <= 0) {
      this.hitCd = 1; g.hitPlayer(40, 'hood', this.intake); g.audio.sfx('slap');
      p.ext.set(0, -2.2, 0).add(V(rand(-0.5, 0.5), 0, 0.6));
    }
  }
}

// ------------------------------------------------------------------ flame (stove burner / campfire)
export class Flame {
  constructor(pos, size = 1, { smoke = false } = {}) {
    this.name = '火焰';
    this.pos = pos.clone(); this.size = size; this.smoke = smoke;
    this.group = new THREE.Group(); this.group.position.copy(pos);
    this.cones = [];
    const mats = [0xff5a10, 0xffa020, 0xffe080].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
    for (let i = 0; i < 7; i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.03 * size, 0.12 * size, 8, 1, true), mats[i % 3]);
      const a = (i / 7) * Math.PI * 2;
      c.position.set(Math.cos(a) * 0.04 * size, 0.06 * size, Math.sin(a) * 0.04 * size);
      c.userData.heat = 1; this.group.add(c); this.cones.push(c);
    }
    this.light = new THREE.PointLight(0xff8030, 1.6 * size, 3.5 * size, 2); this.light.position.y = 0.15 * size; this.group.add(this.light);
    if (size > 1.5) { this.light.castShadow = true; this.light.shadow.mapSize.set(512, 512); this.light.shadow.bias = -0.003; }
    this.t = 0; this.acc = 0;
    this.lightSrc = { pos: this.pos.clone().add(V(0, 0.2, 0)), radius: 1.2 * size, intensity: 0.9 };
  }
  update(dt, g, p) {
    this.t += dt; this.acc += dt;
    this.cones.forEach((c, i) => { const k = 0.7 + Math.sin(this.t * 13 + i * 2.1) * 0.25 + Math.random() * 0.1; c.scale.set(1, k * 1.3, 1); c.position.y = 0.06 * this.size * k; });
    this.light.intensity = (1.4 + Math.sin(this.t * 17) * 0.2 + Math.random() * 0.2) * this.size;
    if (Math.random() < dt * 10 * this.size) g.fx.ember(this.pos.clone().add(V(rand(-0.05, 0.05) * this.size, 0.12 * this.size, rand(-0.05, 0.05) * this.size)));
    if (this.smoke) while (this.acc > 0.09) { this.acc -= 0.09; g.fx.smoke(this.pos.clone().add(V(0, 0.25 * this.size, 0))); }
    if (p.dead) return;
    const hd = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    const h = p.pos.y - this.pos.y;
    const R = 0.1 * this.size;
    if (h > -0.02 && h < 0.25 * this.size && hd < R + p.radius && !p.invuln) { g.hurt(45 * dt, 'flame'); g.tint.dmg = Math.max(g.tint.dmg, 0.5); }
    if (this.smoke && h > 0.2 && h < 2.2) {
      const r = 0.15 + h * 0.15;
      if (hd < r) { const k = 1 - hd / r; if (!p.invuln) g.hurt(7 * k * (1 - p.mods.resist) * dt, 'smoke'); p.slowMul = Math.min(p.slowMul, 1 - 0.4 * k); g.tint.smoke = Math.max(g.tint.smoke, k); }
    }
  }
  wind(q, out) {
    const hd = Math.hypot(q.x - this.pos.x, q.z - this.pos.z);
    const h = q.y - this.pos.y;
    if (h < 0 || h > 1.2 * this.size || hd > 0.35 * this.size) return;
    out.y += 0.9 * (1 - hd / (0.35 * this.size)) * (1 - h / (1.2 * this.size));
  }
}

// ------------------------------------------------------------------ insecticide fogger (boss phase 3)
export class Fogger {
  constructor(pos, bounds, maxH = 1.0) {
    this.name = '殺蟲煙霧';
    this.pos = pos.clone(); this.maxH = maxH; this.level = 0; this.active = false;
    this.group = new THREE.Group();
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 16), std(0xd02020, { metalness: 0.5 }));
    can.position.copy(pos).add(V(0, 0.09, 0)); this.group.add(can);
    const w = bounds.max.x - bounds.min.x, d = bounds.max.z - bounds.min.z;
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0xb8e8a8, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.sheet.rotation.x = -Math.PI / 2; this.sheet.position.set((bounds.min.x + bounds.max.x) / 2, 0, (bounds.min.z + bounds.max.z) / 2);
    this.group.add(this.sheet);
    this.bounds = bounds; this.t = 0;
  }
  start() { this.active = true; }
  update(dt, g, p) {
    this.t += dt;
    if (!this.active) return;
    this.level = Math.min(this.maxH, this.level + dt * 0.03);
    this.sheet.position.y = this.level;
    this.sheet.material.opacity = 0.25 + Math.sin(this.t * 2) * 0.05;
    const B = this.bounds;
    for (let i = 0; i < 2; i++) {
      const q = V(rand(B.min.x, B.max.x), rand(0, this.level), rand(B.min.z, B.max.z));
      g.fx.norm.emit({ pos: q, vel: V(rand(-0.05, 0.05), 0.02, rand(-0.05, 0.05)), life: 3, size: 0.1, size1: 0.4, color: new THREE.Color(0xc8f0b8), alpha: 0.18, fade: 'inout' });
    }
    if (Math.random() < dt * 5) g.fx.spray(this.pos.clone().add(V(0, 0.2, 0)), V(rand(-0.3, 0.3), 1, rand(-0.3, 0.3)).normalize());
    if (!p.dead && p.pos.y < this.level) {
      if (!p.invuln) g.hurt(14 * (1 - p.mods.resist) * dt, 'fog');
      p.slowMul = Math.min(p.slowMul, 0.6);
      g.tint.spray = Math.max(g.tint.spray, 0.8);
    }
  }
}
