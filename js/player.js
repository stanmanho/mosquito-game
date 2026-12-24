import * as THREE from 'three';
import { buildMosquito } from './mosquito.js';
import { clamp, closestOnSegment, damp, angleDamp } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _v = V(), _q = V(), _n = V(), _m = new THREE.Matrix4();

export class Player {
  constructor(game, sp) {
    this.game = game;
    this.sp = sp;
    this.model = buildMosquito(sp);
    game.scene.add(this.model.root);
    this.pos = V(); this.vel = V(); this.ext = V();
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.speed = 0.6;
    this.mods = { speed: 1, stealth: 1, numb: 1, suck: 1, dodgeCd: 1, dodgeDist: 1, skillCd: 1, regen: 0, resist: 0, insul: 0, stamina: 1, sense: 0 };
    this.baseHp = sp.stats.hp;
    this.maxHp = this.baseHp; this.hp = this.maxHp;
    this.stamina = 1;
    this.dodgeCd = 0; this.skillCd = 0; this.skillT = 0;
    this.invuln = 0; this.shield = false;
    this.state = 'fly';
    this.landed = null; this.landCd = 0;
    this.sucking = false;
    this.blood = 0;
    this.noise = 0; this.visibility = 0.5;
    this.slowMul = 1;
    this.dead = false;
    this.clothMsgT = 0;
    this.stuckIn = null; this.escape = 0;
    this.t = 0;
  }

  get target() { return this.game.target || this.game.stageDef.target; }
  get growth() { return this.blood / this.target; }
  get size() { return this.sp.stats.size * (1 + 0.45 * Math.min(1.5, this.growth)); }
  get radius() { return 0.011 * this.size; }
  get dir() {
    const cp = Math.cos(this.pitch);
    return _v.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }
  get skillOn() { return this.skillT > 0; }
  get cloaked() { return this.skillOn && this.sp.skill.id === 'cloak'; }

  reset(spawn) {
    this.pos.copy(spawn.pos); this.vel.set(0, 0, 0); this.ext.set(0, 0, 0);
    this.yaw = spawn.yaw; this.pitch = -0.1; this.roll = 0; this.speed = 0.6;
    this.state = 'fly'; this.landed = null; this.sucking = false; this.dead = false;
    this.hp = this.maxHp; this.invuln = 2.0; this.stamina = 1; this.stuckIn = null;
    this.model.root.visible = true;
  }

  takeoff(boost = 1.0) {
    if (this.state !== 'landed') return;
    const L = this.landed;
    const n = L.normalW.clone();
    const f = L.fwdW.clone();
    const d = f.multiplyScalar(0.5).addScaledVector(n, 0.85).normalize();
    this.pos.addScaledVector(n, 0.015);
    this.yaw = Math.atan2(-d.x, -d.z);
    this.pitch = Math.asin(clamp(d.y, -1, 1));
    this.speed = 0.8 * boost;
    this.ext.addScaledVector(n, 0.9 * boost);
    if (L.itchy && !this.dead) L.human.itch(L.col, L.localPos, L.localN);
    this.state = 'fly';
    this.landed = null;
    this.sucking = false;
    this.landCd = 0.7;
    this.game.onTakeoff();
  }

  land(human, col, q, n) {
    const surf = q.clone().addScaledVector(n, col.r + 0.012 * this.size);
    const fwd = this.dir.clone().addScaledVector(n, -this.dir.dot(n));
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1).addScaledVector(n, -n.z);
    fwd.normalize();
    col.bone.updateMatrixWorld(true);
    const inv = _m.copy(col.bone.matrixWorld).invert();
    this.landed = {
      human, col,
      localPos: surf.clone().applyMatrix4(inv),
      localN: n.clone().transformDirection(inv),
      localF: fwd.clone().transformDirection(inv),
      normalW: n.clone(), fwdW: fwd.clone(),
      hot: null, suckedHere: 0,
    };
    this.state = 'landed';
    this.speed = 0;
    this.vel.set(0, 0, 0); this.ext.set(0, 0, 0);
    this.game.onLand(this.landed);
  }

  update(dt, input) {
    const g = this.game;
    this.t += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.skillCd = Math.max(0, this.skillCd - dt);
    this.landCd = Math.max(0, this.landCd - dt);
    this.clothMsgT = Math.max(0, this.clothMsgT - dt);
    if (this.skillT > 0) { this.skillT -= dt; if (this.skillT <= 0) { this.shield = false; g.ui.toast(this.sp.skill.name + ' 結束'); } }
    const st = this.sp.stats, m = this.mods;

    if (this.dead) { this.deathUpdate(dt); return; }

    // ---- actions
    if (input.pop('skill')) this.useSkill();
    const dodge = input.pop('dodge') || input.pop('shake');
    if (input.pop('blow')) { this.ext.addScaledVector(this.dir, 1.6); g.ui.toast('吹氣加速！'); }

    if (this.state === 'stuck') {
      this.escape += (dodge ? 22 : 0) + input.shake * dt * 2.2;
      if (input.act) this.escape += dt * 8;
      g.ui.setStuck(this.escape / 100);
      if (this.escape >= 100) g.releaseWeb(this.stuckIn);
      this.sucking = false;
      this.updateNoise(0);
      this.applyModel(dt);
      return;
    }

    if (this.state === 'landed') {
      const L = this.landed;
      const bone = L.col.bone;
      bone.updateMatrixWorld(true);
      this.pos.copy(L.localPos).applyMatrix4(bone.matrixWorld);
      L.normalW.copy(L.localN).transformDirection(bone.matrixWorld);
      L.fwdW.copy(L.localF).transformDirection(bone.matrixWorld);
      if (dodge) { this.takeoff(1.6); this.invuln = 0.35; this.dodgeCd = 0.6; g.audio.sfx('dodge'); return; }
      const strongSteer = Math.abs(input.steer.x) > 0.95 || Math.abs(input.steer.y) > 0.95;
      L.steerHold = strongSteer && !input.act ? (L.steerHold || 0) + dt : 0;
      if (L.steerHold > 0.35) { this.takeoff(1.0); return; }
      this.sucking = input.act;
      if (this.sucking) {
        const frenzy = this.skillOn && this.sp.skill.id === 'frenzy' ? 3 : 1;
        const hot = g.hotspotMul(this.pos);
        // suck power: lean forward = greedy (fast, painful), lean back = gentle (slow, quiet)
        const sy = -Math.max(-1, Math.min(1, input.steer.y));
        const tgtPow = sy > 0.15 ? 1 + 0.9 * (sy - 0.15) / 0.85 : sy < -0.15 ? 1 - 0.45 * (-sy - 0.15) / 0.85 : 1;
        this.suckPow = (this.suckPow ?? 1) + (tgtPow - (this.suckPow ?? 1)) * Math.min(1, dt * 8);
        const rate = 4.2 * st.suck * m.suck * L.col.info.rich * frenzy * hot * this.suckPow;
        const gained = rate * dt;
        this.blood += gained;
        L.suckedHere += gained;
        const painless = this.skillOn && this.sp.skill.id === 'numb';
        const painMul = painless ? 0 : m.numb / Math.sqrt(st.stealth) * (hot > 1 ? 1.2 : 1) * Math.pow(this.suckPow, 1.8);
        if (this.suckPow > 1.3) g.greedyGain(gained);
        L.human.onBite(L.col, dt, painMul);
        if (this.skillOn && this.sp.skill.id === 'itch' && !L.itchy) { L.itchy = true; g.ui.toast('注入奇癢毒液…離開後他就會開始抓癢', 'skill'); }
        if (m.regen) this.hp = Math.min(this.maxHp, this.hp + m.regen * dt);
        g.onSuck(gained, L);
      }
      this.updateNoise(0);
      this.applyModel(dt);
      return;
    }

    // ---- flight
    const agi = st.agility;
    const turn = 2.3 * agi;
    this.yaw -= input.steer.x * turn * dt;
    const maxPitch = 1.05;
    const hover = input.brake;
    const tgtPitch = input.steer.y * maxPitch;
    this.pitch = damp(this.pitch, tgtPitch, 4 * agi, dt);
    const heavy = 1 - Math.min(0.2, Math.max(0, this.growth - 0.5) * 0.15);
    const cruise = 0.75 * st.speed * m.speed * heavy;
    let tgtSpeed = cruise;
    const wantBoost = input.act && !hover;
    if (wantBoost && this.stamina > 0.02) {
      tgtSpeed = cruise * 1.9;
      this.stamina = Math.max(0, this.stamina - dt * 0.33 / m.stamina);
      this.boosting = true;
    } else {
      this.boosting = false;
      this.stamina = Math.min(1, this.stamina + dt * 0.2 * (0.5 + m.stamina * 0.5));
    }
    if (hover) tgtSpeed = 0.05;
    tgtSpeed *= this.slowMul;
    this.speed = damp(this.speed, tgtSpeed, hover ? 5 : 3, dt);
    const d = this.dir;
    this.vel.copy(d).multiplyScalar(this.speed);
    if (hover) this.vel.y += input.steer.y * 0.35;
    // dodge
    if (dodge && this.dodgeCd <= 0) {
      const right = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const side = input.steer.x !== 0 ? Math.sign(input.steer.x) : (Math.random() < 0.5 ? -1 : 1);
      this.ext.addScaledVector(right, side * 2.3 * m.dodgeDist).add(V(0, 0.4, 0));
      this.invuln = 0.42; this.dodgeCd = 1.0 * m.dodgeCd;
      this.roll += side * 3;
      g.audio.sfx('dodge');
      g.onDodge();
    }
    // wind & external
    const wind = g.hazards.windAt(this.pos);
    this.vel.addScaledVector(wind, this.sp.tiny ? 1.4 : 0.8);
    this.vel.add(this.ext);
    this.ext.multiplyScalar(Math.exp(-3.2 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.slowMul = 1;
    this.roll = damp(this.roll, -input.steer.x * 0.6, 6, dt);
    this.collide();
    this.updateNoise(this.speed / (cruise || 1));
    this.applyModel(dt);
  }

  updateNoise(sp) {
    const st = this.sp.stats;
    const silent = this.skillOn && this.sp.skill.id === 'silent';
    let n = (0.4 + 0.6 * Math.min(1.8, sp)) * Math.sqrt(this.size) / st.stealth * this.mods.stealth;
    if (this.state === 'landed') n = 0.08;
    if (this.state === 'stuck') n = 0.6;
    if (silent) n = 0;
    this.noise = n;
  }

  useSkill() {
    if (this.skillCd > 0 || this.dead) return;
    const sk = this.sp.skill;
    const g = this.game;
    this.skillCd = sk.cd * this.mods.skillCd;
    this.skillT = sk.dur;
    g.audio.sfx('skill');
    g.ui.toast(sk.name + '！', 'skill');
    if (sk.id === 'dash') {
      if (this.state === 'landed') this.takeoff(1.5);
      this.ext.addScaledVector(this.dir, 3.4); this.invuln = 0.7;
      g.fx.puff(this.pos, 0xffffff, 16);
    } else if (sk.id === 'shell') this.shield = true;
    else if (sk.id === 'cloak') g.fx.puff(this.pos, 0xb8a8ff, 20);
    else if (sk.id === 'roar') this.roar(sk.dur);
  }

  // 台灣媽蚊: "通通給我站好！" — humans freeze, predators back off.
  roar(dur) {
    const g = this.game;
    g.ui.bigText('通通給我站好！', 'skill');
    g.audio.sfx('roar');
    g.shakeCam(0.35);
    g.fx.puff(this.pos, 0xff8fb4, 26);
    let n = 0;
    for (const h of g.humans) {
      const d = h.root.position.distanceTo(this.pos);
      if (d > 4.5) continue;
      h.stunT = Math.max(h.stunT || 0, dur);
      h.pain = 0; h.alert = Math.max(5, h.alert - 30);
      n++;
    }
    for (const c of g.hazards.list) {
      if (!c.pos || c.cd == null || c.pos.distanceTo(this.pos) > 5) continue;
      c.cd = Math.max(c.cd, dur);
      if (c.hopCd != null) c.hopCd = Math.max(c.hopCd, dur);
      if (c.state === 'chase') { c.state = 'rest'; c.st = 0; }
    }
    if (n) g.ui.toast(`${n} 個人類嚇呆了！`, 'skill');
  }

  collide() {
    const g = this.game, s = g.stage;
    const r = this.radius;
    const B = s.bounds;
    const lim = (axis, lo, hi) => {
      if (this.pos[axis] < lo + r) { this.pos[axis] = lo + r; this.ext[axis] = Math.abs(this.ext[axis]) * 0.3 + 0.15; return true; }
      if (this.pos[axis] > hi - r) { this.pos[axis] = hi - r; this.ext[axis] = -Math.abs(this.ext[axis]) * 0.3 - 0.15; return true; }
      return false;
    };
    lim('x', B.min.x, B.max.x); lim('y', B.min.y + 0.01, B.max.y); lim('z', B.min.z, B.max.z);
    for (const bx of s.colliders) {
      const p = this.pos;
      if (p.x < bx.min.x - r || p.x > bx.max.x + r || p.y < bx.min.y - r || p.y > bx.max.y + r || p.z < bx.min.z - r || p.z > bx.max.z + r) continue;
      const pen = [
        [p.x - (bx.min.x - r), 'x', -1], [(bx.max.x + r) - p.x, 'x', 1],
        [p.y - (bx.min.y - r), 'y', -1], [(bx.max.y + r) - p.y, 'y', 1],
        [p.z - (bx.min.z - r), 'z', -1], [(bx.max.z + r) - p.z, 'z', 1],
      ].sort((a, b) => a[0] - b[0])[0];
      p[pen[1]] += pen[0] * pen[2];
      this.ext[pen[1]] = pen[2] * 0.25;
    }
    for (const hf of s.heightfields) {
      const p = this.pos;
      if (p.x < hf.x0 || p.x > hf.x1 || p.z < hf.z0 || p.z > hf.z1) continue;
      const h = hf.heightAt(p.x, p.z);
      if (p.y < h + r && p.y > h - 0.25) {
        p.y = h + r; this.ext.y = 0.3;
        this.clothMsg();
      }
    }
    for (const human of g.humans || []) {
      // cloth first, then skin
      for (let pass = 0; pass < 2; pass++) {
        for (const c of human.colliders) {
          if (c.skin !== (pass === 1)) continue;
          const q = closestOnSegment(this.pos, c.aW, c.bW, _q);
          const dd = this.pos.distanceTo(q);
          if (dd >= c.r + r) continue;
          const n = _n.subVectors(this.pos, q);
          if (dd < 1e-6) n.set(0, 1, 0); else n.divideScalar(dd);
          if (c.skin && this.landCd <= 0 && !g.blanketCovers(this.pos)) {
            this.land(human, c, q.clone(), n.clone());
            return;
          }
          this.pos.copy(q).addScaledVector(n, c.r + r + 0.001);
          this.ext.addScaledVector(n, 0.35);
          if (!c.skin) this.clothMsg();
        }
      }
    }
  }

  clothMsg() {
    if (this.clothMsgT > 0) return;
    this.clothMsgT = 3;
    this.game.ui.toast('隔著布料叮不到！找露出的皮膚');
  }

  applyModel(dt) {
    const M = this.model;
    const root = M.root;
    root.position.copy(this.pos);
    root.scale.setScalar(this.size);
    if (this.state === 'landed') {
      const L = this.landed;
      const y = L.normalW, z = L.fwdW.clone().negate();
      const x = V().crossVectors(y, z).normalize();
      const zz = V().crossVectors(x, y).normalize();
      _m.makeBasis(x, y, zz);
      const q = new THREE.Quaternion().setFromRotationMatrix(_m);
      root.quaternion.slerp(q, 1 - Math.exp(-20 * dt));
    } else {
      const e = new THREE.Euler(this.pitch, this.yaw, this.roll, 'YXZ');
      root.quaternion.slerp(new THREE.Quaternion().setFromEuler(e), 1 - Math.exp(-14 * dt));
    }
    M.update(dt, { blood: this.growth, landed: this.state === 'landed', sucking: this.sucking, speed: this.speed, flap: this.state === 'stuck' ? 0.3 : 1 });
    const alpha = this.cloaked ? 0.18 : this.invuln > 0 && !this.dead ? (Math.sin(this.t * 40) > 0 ? 1 : 0.4) : 1;
    if (alpha !== this._alpha) { M.setOpacity(alpha); this._alpha = alpha; }
  }

  deathUpdate(dt) {
    this.deadT += dt;
    this.vel.y -= 4 * dt;
    this.pos.addScaledVector(this.vel, dt);
    if (this.pos.y < 0.01) { this.pos.y = 0.01; this.vel.set(0, 0, 0); }
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.z += dt * 6;
    this.model.update(dt, { blood: this.growth, landed: false, flap: 0.1 });
  }

  die() {
    this.dead = true; this.deadT = 0;
    this.state = 'fly'; this.landed = null; this.sucking = false; this.stuckIn = null;
    this.vel.set(0, -0.2, 0);
  }

  dispose() { this.model.root.parent?.remove(this.model.root); }
}

export function applyPerk(p, id) {
  const m = p.mods;
  switch (id) {
    case 'speed': m.speed *= 1.12; break;
    case 'stealth': m.stealth *= 0.75; break;
    case 'numb': m.numb *= 0.75; break;
    case 'armor': p.maxHp += 30; p.hp = p.maxHp; break;
    case 'suck': m.suck *= 1.25; break;
    case 'dodge': m.dodgeCd *= 0.7; m.dodgeDist *= 1.2; break;
    case 'skill': m.skillCd *= 0.7; break;
    case 'regen': m.regen += 4; break;
    case 'resist': m.resist = 1 - (1 - m.resist) * 0.55; break;
    case 'insul': m.insul = Math.min(0.8, m.insul + 0.4); break;
    case 'stamina': m.stamina *= 1.5; break;
    case 'sense': m.sense += 0.25; break;
  }
}
