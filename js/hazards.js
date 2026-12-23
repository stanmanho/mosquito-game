import * as THREE from 'three';
import { Tex } from './textures.js';
import { clamp, rand } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _v = V(), _v2 = V();
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
const shadow = (g) => { g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return g; };

export class Hazards {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.clouds = [];
    this._sprayAcc = 0;
    this._wind = V();
  }
  add(h) { this.list.push(h); if (h.group) this.game.scene.add(h.group); return h; }
  windAt(p, out = this._wind) {
    out.set(0, 0, 0);
    for (const h of this.list) if (h.wind) h.wind(p, out);
    return out;
  }
  emitSpray(noz, dir, dt) {
    this._sprayAcc += dt;
    for (let i = 0; i < 4; i++) this.game.fx.spray(noz, dir);
    while (this._sprayAcc > 0.07) {
      this._sprayAcc -= 0.07;
      this.clouds.push({ pos: noz.clone().addScaledVector(dir, 0.1), vel: dir.clone().multiplyScalar(rand(1.5, 1.9)), r: 0.06, life: 4.5, age: 0 });
    }
  }
  update(dt) {
    this.clock = (this.clock || 0) + dt;
    const g = this.game, p = g.player;
    for (const h of this.list) h.update(dt, g, p);
    // spray clouds
    const res = 1 - p.mods.resist;
    let inSpray = 0;
    this.clouds = this.clouds.filter((c) => {
      c.age += dt;
      c.vel.multiplyScalar(Math.exp(-1.6 * dt));
      c.vel.addScaledVector(this.windAt(c.pos, _v2), dt * 0.5);
      c.pos.addScaledVector(c.vel, dt);
      c.r = Math.min(0.34, c.r + dt * 0.35);
      if (!p.dead && p.pos.distanceTo(c.pos) < c.r) inSpray = Math.max(inSpray, 1 - c.age / c.life);
      return c.age < c.life;
    });
    if (inSpray > 0 && !p.dead && !p.invuln) {
      g.hurt(18 * res * dt * (0.4 + inSpray * 0.6), 'spray');
      p.slowMul = Math.min(p.slowMul, 0.65);
      g.tint.spray = Math.max(g.tint.spray, inSpray);
    }
  }
  clear() {
    for (const h of this.list) if (h.group) h.group.parent?.remove(h.group);
    this.list = []; this.clouds = [];
  }
}

// ---------------------------------------------------------------- Fan
export class Fan {
  constructor(pos, rotY = 0, { height = 1.0, period = 9, sweep = 0.9 } = {}) {
    this.name = '電風扇';
    this.group = new THREE.Group();
    this.group.position.copy(pos);
    this.group.rotation.y = rotY;
    this.baseRot = rotY;
    this.period = period; this.sweep = sweep;
    const white = std(0xeeeeee), blue = std(0x5aa8d8, { roughness: 0.3 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.05, 32), white); base.position.y = 0.025;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, height, 12), white); pole.position.y = height / 2;
    this.group.add(base, pole);
    this.head = new THREE.Group(); this.head.position.y = height; this.group.add(this.head);
    const motor = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.08, 6, 16), white); motor.rotation.x = Math.PI / 2; motor.position.z = -0.07;
    this.head.add(motor);
    const cage = new THREE.Group(); cage.position.z = 0.05; this.head.add(cage);
    const wire = std(0xcfd6dc, { metalness: 0.7, roughness: 0.3 });
    for (const z of [-0.03, 0.04]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.004, 6, 48), wire); r.position.z = z; cage.add(r); }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.2, 3), wire);
      s.position.set(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.045); s.rotation.z = a - Math.PI / 2; cage.add(s);
    }
    this.blades = new THREE.Group(); this.blades.position.z = 0.0; cage.add(this.blades);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ color: 0x7ec4ee, transparent: true, opacity: 0.85, roughness: 0.2 }));
      b.scale.set(0.06, 0.16, 0.008); b.position.y = 0.09;
      const piv = new THREE.Group(); piv.rotation.z = (i / 3) * Math.PI * 2; piv.add(b); this.blades.add(piv);
    }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), blue); hub.position.z = 0.02; cage.add(hub);
    shadow(this.group);
    this.t = rand(0, 10);
    this.hitCd = 0;
    this.axis = V(); this.center = V();
  }
  update(dt, g, p) {
    this.t += dt;
    this.head.rotation.y = Math.sin((this.t / this.period) * Math.PI * 2) * this.sweep;
    this.blades.rotation.z -= dt * 40;
    this.head.updateWorldMatrix(true, false);
    this.center.setFromMatrixPosition(this.head.matrixWorld);
    this.axis.set(0, 0, 1).transformDirection(this.head.matrixWorld);
    this.hitCd -= dt;
    if (!p.dead && this.hitCd <= 0) {
      const d = p.pos.distanceTo(this.center);
      if (d < 0.22 + p.radius) {
        const along = _v.subVectors(p.pos, this.center).dot(this.axis);
        if (along > -0.05 && along < 0.12) {
          this.hitCd = 1.0;
          g.hitPlayer(30, 'blade', this.center);
          p.ext.addScaledVector(this.axis, 2.0);
          g.audio.sfx('slap');
        }
      }
    }
  }
  wind(p, out) {
    const to = _v.subVectors(p, this.center);
    const d = to.length();
    if (d > 3 || d < 0.01) return;
    const along = to.dot(this.axis);
    if (along <= 0) return;
    const ang = Math.acos(clamp(along / d, -1, 1));
    if (ang > 0.42) return;
    const s = 1.7 * (1 - d / 3) * (1 - ang / 0.42);
    out.addScaledVector(this.axis, s);
  }
}

// ---------------------------------------------------------------- Bug zapper
export class Zapper {
  constructor(pos, { hanging = false } = {}) {
    this.name = '捕蚊燈';
    this.group = new THREE.Group();
    this.group.position.copy(pos);
    const dark = std(0x202428, { roughness: 0.4 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 24), dark); top.position.y = 0.3;
    const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.06, 24), dark); bot.position.y = 0.0;
    this.group.add(top, bot);
    const uv = new THREE.MeshStandardMaterial({ color: 0xb59cff, emissive: 0x8a5cff, emissiveIntensity: 5, roughness: 0.2 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 10), uv);
      t.position.set(Math.cos(a) * 0.04, 0.15, Math.sin(a) * 0.04); t.userData.heat = 0.6; this.group.add(t);
    }
    const gridTex = Tex.grid().clone(); gridTex.needsUpdate = true; gridTex.repeat.set(6, 3);
    this.gridMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, map: gridTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.8, roughness: 0.3 });
    const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.26, 32, 1, true), this.gridMat);
    cage.position.y = 0.15; this.group.add(cage);
    if (hanging) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.6, 4), dark); chain.position.y = 0.62; this.group.add(chain);
    } else {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.03, 24), dark); stand.position.y = -0.04; this.group.add(stand);
    }
    this.light = new THREE.PointLight(0x9a6bff, 1.2, 2.5, 2);
    this.light.position.y = 0.15; this.group.add(this.light);
    shadow(this.group);
    this.center = pos.clone().add(V(0, 0.15, 0));
    this.t = 0; this.hitCd = 0;
    this.lightSrc = { pos: this.center, radius: 1.6, intensity: 0.7 };
  }
  update(dt, g, p) {
    this.t += dt; this.hitCd -= dt;
    this.light.intensity = 1.2 + Math.sin(this.t * 50) * 0.05;
    if (Math.random() < dt * 0.5) g.fx.sparks(this.center.clone().add(V(rand(-0.1, 0.1), rand(-0.1, 0.1), rand(-0.1, 0.1))), 4, 0xc8b0ff);
    if (p.dead) return;
    const to = _v.subVectors(this.center, p.pos);
    const d = to.length();
    const R = 1.6;
    if (d < R) {
      const pull = 1.0 * Math.pow(1 - d / R, 1.3) * (1 - p.mods.insul * 1.25);
      p.ext.addScaledVector(to.normalize(), pull * dt * 4);
      g.tint.uv = Math.max(g.tint.uv, 1 - d / R);
    }
    if (d < 0.14 + p.radius && this.hitCd <= 0) {
      this.hitCd = 1.0;
      g.hitPlayer(55, 'electric', this.center);
      g.fx.sparks(p.pos, 40, 0xc8b0ff);
      g.audio.sfx('zap');
      p.ext.addScaledVector(_v.subVectors(p.pos, this.center).normalize(), 2.2);
    }
  }
}

// ---------------------------------------------------------------- Mosquito coil
export class Coil {
  constructor(pos) {
    this.name = '蚊香';
    this.group = new THREE.Group();
    this.group.position.copy(pos);
    const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.02, 32), std(0x3c6f3a, { metalness: 0.6, roughness: 0.4 }));
    tin.position.y = 0.01; this.group.add(tin);
    const pts = [];
    for (let i = 0; i <= 160; i++) {
      const a = i * 0.13; const r = 0.012 + a * 0.0085;
      pts.push(V(Math.cos(a) * r, 0.03, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const spiral = new THREE.Mesh(new THREE.TubeGeometry(curve, 300, 0.0045, 6, false), std(0x2f5d2a, { roughness: 0.9 }));
    this.group.add(spiral);
    const tipP = pts[pts.length - 1];
    this.ember = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff6a10 }));
    this.ember.position.copy(tipP); this.ember.userData.heat = 1; this.group.add(this.ember);
    this.light = new THREE.PointLight(0xff6a20, 0.25, 0.8, 2); this.light.position.copy(tipP).add(V(0, 0.02, 0)); this.group.add(this.light);
    shadow(this.group);
    this.src = pos.clone().add(tipP);
    this.acc = 0; this.t = 0;
    this.lightSrc = { pos: this.src, radius: 0.4, intensity: 0.3 };
  }
  update(dt, g, p) {
    this.t += dt; this.acc += dt;
    this.light.intensity = 0.25 + Math.sin(this.t * 7) * 0.05 + Math.random() * 0.03;
    while (this.acc > 0.07) { this.acc -= 0.07; g.fx.smoke(this.src); }
    if (Math.random() < dt * 3) g.fx.ember(this.src);
    if (p.dead) return;
    // smoke column, drifting with the wind at height
    const h = p.pos.y - this.src.y;
    if (h < 0 || h > 2.0) return;
    const w = g.hazards.windAt(V(this.src.x, this.src.y + h * 0.5, this.src.z), _v2);
    const cx = this.src.x + w.x * h * 0.7, cz = this.src.z + w.z * h * 0.7;
    const r = 0.12 + h * 0.18;
    const d = Math.hypot(p.pos.x - cx, p.pos.z - cz);
    if (d < r) {
      const k = 1 - d / r;
      if (!p.invuln) g.hurt(9 * k * (1 - p.mods.resist) * dt, 'smoke');
      p.slowMul = Math.min(p.slowMul, 1 - 0.45 * k);
      g.tint.smoke = Math.max(g.tint.smoke, k);
    }
  }
}

// ---------------------------------------------------------------- Gecko on wall
export class Gecko {
  // wall: { point, normal, u (tangent right), v (tangent up), uMin,uMax,vMin,vMax }
  constructor(wall, startUV) {
    this.name = '壁虎';
    this.wall = wall;
    this.uv = { u: startUV[0], v: startUV[1] };
    this.group = new THREE.Group();
    const skin = std(0xb9a77a, { roughness: 0.7 });
    const spot = std(0x7a6a48, { roughness: 0.7 });
    this.body = new THREE.Group(); this.group.add(this.body);
    const torso = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), skin); torso.scale.set(0.022, 0.012, 0.055);
    const head = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skin); head.scale.set(0.018, 0.01, 0.024); head.position.z = -0.065;
    this.headM = head;
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 6), std(0x111111, { roughness: 0.1 })); eye.position.set(sx * 0.013, 0.006, -0.068); this.body.add(eye);
    }
    const tailPts = []; for (let i = 0; i < 8; i++) tailPts.push(V(Math.sin(i * 0.5) * 0.01, 0, 0.05 + i * 0.012));
    this.tail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tailPts), 20, 0.007, 6), skin);
    this.body.add(torso, head, this.tail);
    for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 4), spot); s.position.set(rand(-0.01, 0.01), 0.011, rand(-0.04, 0.04)); this.body.add(s); }
    this.legs = [];
    for (const [z, sx] of [[-0.035, 1], [-0.035, -1], [0.035, 1], [0.035, -1]]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.03, 4, 6), skin);
      leg.position.set(sx * 0.025, -0.004, z); leg.rotation.z = Math.PI / 2; this.body.add(leg); this.legs.push(leg);
    }
    this.tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 1, 6), std(0xe06070));
    this.tongue.visible = false; this.group.add(this.tongue);
    shadow(this.group);
    this.state = 'idle'; this.t = 0; this.cd = 0;
    this.place();
  }
  worldAt(u, v, out = V()) {
    const w = this.wall;
    return out.copy(w.point).addScaledVector(w.u, u).addScaledVector(w.v, v).addScaledVector(w.normal, 0.012);
  }
  place() {
    const p = this.worldAt(this.uv.u, this.uv.v);
    this.group.position.copy(p);
    const w = this.wall;
    const fwd = V().copy(w.u).multiplyScalar(Math.sin(this.heading || 0)).addScaledVector(w.v, Math.cos(this.heading || 0));
    const m = new THREE.Matrix4().makeBasis(V().crossVectors(w.normal, fwd).normalize().negate(), w.normal, fwd.clone().negate());
    this.group.quaternion.setFromRotationMatrix(m);
  }
  headPos() { return this.headM.getWorldPosition(V()); }
  update(dt, g, p) {
    this.t += dt; this.cd -= dt;
    const w = this.wall;
    const rel = _v.subVectors(p.pos, w.point);
    const pu = rel.dot(w.u), pv = rel.dot(w.v), pn = rel.dot(w.normal);
    const near = !p.dead && pn < 1.0 && pn > -0.05 && pu > w.uMin - 0.4 && pu < w.uMax + 0.4 && pv > w.vMin - 0.4 && pv < w.vMax + 0.4;
    const hp = this.headPos();
    const dist = hp.distanceTo(p.pos);
    if (this.state === 'idle' || this.state === 'stalk') {
      this.state = near ? 'stalk' : 'idle';
      let tu = this.uv.u, tv = this.uv.v;
      if (near) { tu = clamp(pu, w.uMin, w.uMax); tv = clamp(pv, w.vMin, w.vMax); }
      else { tu = this.uv.u + Math.sin(this.t * 0.3) * 0.002; }
      const du = tu - this.uv.u, dv = tv - this.uv.v;
      const l = Math.hypot(du, dv);
      const spd = near ? 0.24 : 0.02;
      if (l > 0.02) {
        const step = Math.min(l, spd * dt);
        this.uv.u += (du / l) * step; this.uv.v += (dv / l) * step;
        this.heading = Math.atan2(du, dv);
        for (let i = 0; i < 4; i++) this.legs[i].rotation.y = Math.sin(this.t * 14 + i * 1.6) * 0.5;
        this.tail.rotation.y = Math.sin(this.t * 8) * 0.25;
      }
      this.place();
      if (near && dist < 0.3 && this.cd <= 0) {
        this.state = 'windup'; this.st = 0;
        g.onThreat({ type: 'gecko', windup: 0.45 * g.assist, phase: 'windup', target: p.pos.clone(), owner: this });
      }
    } else if (this.state === 'windup') {
      this.st += dt;
      this.body.position.y = Math.sin(this.st * 30) * 0.003;
      if (this.st > 0.45 * g.assist) { this.state = 'strike'; this.st = 0; this.strikeTarget = p.pos.clone(); g.audio.sfx('tongue'); }
    } else if (this.state === 'strike') {
      this.st += dt;
      const k = Math.min(1, this.st / 0.08);
      const tip = hp.clone().lerp(this.strikeTarget, k);
      this.showTongue(hp, tip);
      if (k >= 1 && !this.resolved) {
        this.resolved = true;
        if (!p.dead && p.pos.distanceTo(this.strikeTarget) < 0.05 + p.radius && hp.distanceTo(this.strikeTarget) < 0.36) g.hitPlayer(60, 'gecko', hp);
        else if (!p.dead && p.pos.distanceTo(this.strikeTarget) < 0.25) g.nearMiss(this.strikeTarget);
      }
      if (this.st > 0.25) { this.state = 'idle'; this.tongue.visible = false; this.cd = 2.2; this.resolved = false; g.onThreatEnd?.({ owner: this }); }
    }
  }
  showTongue(a, b) {
    const t = this.tongue; t.visible = true;
    const inv = this.group.matrixWorld.clone().invert();
    const la = a.clone().applyMatrix4(inv), lb = b.clone().applyMatrix4(inv);
    t.position.copy(la).add(lb).multiplyScalar(0.5);
    t.scale.set(1, Math.max(0.001, la.distanceTo(lb)), 1);
    t.quaternion.setFromUnitVectors(V(0, 1, 0), lb.clone().sub(la).normalize());
  }
}

// ---------------------------------------------------------------- Spider web
export class Web {
  constructor(pos, normal, radius = 0.45) {
    this.name = '蜘蛛網';
    this.center = pos.clone(); this.normal = normal.clone().normalize(); this.radius = radius;
    this.group = new THREE.Group();
    this.group.position.copy(pos);
    this.group.quaternion.setFromUnitVectors(V(0, 0, 1), this.normal);
    const mat = new THREE.MeshBasicMaterial({ map: Tex.web(), transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.8 });
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), mat);
    this.group.add(this.mesh);
    this.spider = new THREE.Group();
    const blk = std(0x161212, { roughness: 0.35 });
    const ab = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), blk); ab.position.y = -0.02;
    const ce = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), blk);
    const mark = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), std(0xc02020)); mark.position.set(0, -0.026, 0.014);
    this.spider.add(ab, ce, mark);
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? 1 : -1, k = i % 4;
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.0013, 0.0013, 0.045, 4), blk);
      l.position.set(side * 0.018, 0.004 - k * 0.006, 0); l.rotation.z = side * (1.0 + k * 0.15); l.rotation.y = (k - 1.5) * 0.35;
      this.spider.add(l);
    }
    this.spiderHome = V(radius * 0.8, radius * 0.4, 0.01);
    this.spider.position.copy(this.spiderHome);
    this.group.add(this.spider);
    shadow(this.spider);
    this.t = 0; this.immune = 0;
  }
  update(dt, g, p) {
    this.t += dt; this.immune -= dt;
    if (p.state === 'stuck' && p.stuckIn === this) {
      const local = this.group.worldToLocal(p.pos.clone());
      this.spider.position.lerp(local.setZ(0.012), 1 - Math.exp(-0.45 * dt));
      this.spider.rotation.z = Math.sin(this.t * 10) * 0.2;
      if (this.spider.position.distanceTo(local) < 0.03) { g.hitPlayer(60, 'spider', p.pos); g.releaseWeb(this); }
      return;
    }
    this.spider.position.lerp(this.spiderHome, 1 - Math.exp(-0.5 * dt));
    if (p.dead || this.immune > 0 || p.state !== 'fly') return;
    const rel = _v.subVectors(p.pos, this.center);
    const n = rel.dot(this.normal);
    if (Math.abs(n) < 0.035 + p.radius) {
      const radial = rel.addScaledVector(this.normal, -n).length();
      if (radial < this.radius * 0.95) g.stickWeb(this);
    }
  }
}

// ---------------------------------------------------------------- Air conditioner
export class AirCon {
  constructor(pos, dir) {
    this.name = '冷氣';
    this.group = new THREE.Group();
    this.group.position.copy(pos);
    this.dir = dir.clone().normalize();
    this.group.lookAt(pos.clone().add(V(this.dir.x, 0, this.dir.z)));
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.28, 0.22), std(0xf4f4f0, { roughness: 0.35 }));
    this.group.add(body);
    this.louver = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.01, 0.06), std(0xdedede));
    this.louver.position.set(0, -0.12, 0.1); this.group.add(this.louver);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: 0x40ff80 })); led.position.set(0.35, -0.06, 0.111); this.group.add(led);
    shadow(this.group);
    this.out = pos.clone().add(V(0, -0.15, 0)).addScaledVector(V(this.dir.x, 0, this.dir.z).normalize(), 0.12);
    this.t = 0;
  }
  update(dt, g) {
    this.t += dt;
    this.louver.rotation.x = 0.5 + Math.sin(this.t * 0.5) * 0.3;
    if (Math.random() < dt * 6) {
      const v = this.dir.clone().multiplyScalar(0.6).add(V(rand(-0.2, 0.2), 0, rand(-0.1, 0.1)));
      g.fx.norm.emit({ pos: this.out.clone().add(V(rand(-0.35, 0.35), 0, 0)), vel: v, life: 2, size: 0.02, size1: 0.12, color: new THREE.Color(0xdff4ff), alpha: 0.06, drag: 0.5, fade: 'inout' });
    }
  }
  wind(p, out) {
    const to = _v.subVectors(p, this.out);
    const d = to.length();
    if (d > 2.4) return;
    const along = to.dot(this.dir);
    if (along < 0) return;
    const perp = Math.sqrt(Math.max(0, d * d - along * along));
    if (perp > 0.45 + along * 0.3) return;
    out.addScaledVector(this.dir, 1.1 * (1 - d / 2.4));
  }
}
