import * as THREE from 'three';
import { Tex } from './textures.js';
import { buildFaceMask, HUMAN_HEAD } from './faces.js';
import { clamp, closestOnSegment, damp, rand, pick, smooth, angleDamp } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _v = V(), _v2 = V(), _v3 = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const DOWN = V(0, -1, 0);

const ARM = { L1: 0.28, L2: 0.25, HAND: 0.075 };
const LEG = { L1: 0.42, L2: 0.40 };

export const PART_INFO = {
  head: { name: '臉', sens: 1.6, rich: 1.2 },
  neck: { name: '脖子', sens: 1.2, rich: 1.6 },
  upperArm: { name: '上臂', sens: 0.8, rich: 1.1 },
  forearm: { name: '前臂', sens: 0.7, rich: 1.0 },
  hand: { name: '手背', sens: 1.0, rich: 0.8 },
  thigh: { name: '大腿', sens: 0.6, rich: 1.2 },
  shin: { name: '小腿', sens: 0.5, rich: 0.9 },
  foot: { name: '腳', sens: 0.7, rich: 0.75 },
};

// Two-bone IK in world space, applied to Object3D quaternions (rest direction: local -Y).
function solveIK(upper, lower, L1, L2, target, pole, weight, restU, restL) {
  const s = upper.getWorldPosition(_v);
  const toT = _v2.subVectors(target, s);
  let dist = toT.length();
  const maxR = L1 + L2 - 0.002;
  dist = clamp(dist, 0.05, maxR);
  const dir = toT.normalize();
  const cosA = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const a = Math.acos(cosA);
  const bend = _v3.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (bend.lengthSq() < 1e-6) bend.set(0, 0, 1).addScaledVector(dir, -dir.z);
  bend.normalize();
  const elbow = new THREE.Vector3().copy(s).addScaledVector(dir, Math.cos(a) * L1).addScaledVector(bend, Math.sin(a) * L1);
  const hand = new THREE.Vector3().copy(s).addScaledVector(dir, dist);
  const uDir = elbow.clone().sub(s).normalize();
  const fDir = hand.sub(elbow).normalize();
  // upper world quat
  const parentQ = upper.parent.getWorldQuaternion(new THREE.Quaternion());
  const uWorld = new THREE.Quaternion().setFromUnitVectors(DOWN, uDir);
  const uLocal = parentQ.clone().invert().multiply(uWorld);
  const fWorld = new THREE.Quaternion().setFromUnitVectors(DOWN, fDir);
  const fLocal = uWorld.clone().invert().multiply(fWorld);
  upper.quaternion.copy(restU).slerp(uLocal, weight);
  lower.quaternion.copy(restL).slerp(fLocal, weight);
}

function mkCapsuleMesh(r, len, mat, axisLen = true) {
  const g = new THREE.CapsuleGeometry(r, len, 6, 14);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function buildRacket() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.5 }));
  handle.position.y = -0.1; g.add(handle);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b6fd6, roughness: 0.4 });
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.011, 8, 40), frameMat);
  frame.scale.set(0.85, 1.15, 1);
  frame.position.y = -0.2 - 0.15; g.add(frame);
  const netMat = new THREE.MeshBasicMaterial({ map: Tex.grid(), transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, color: 0xbfd8ff });
  const net = new THREE.Mesh(new THREE.CircleGeometry(0.125, 32), netMat);
  net.scale.set(0.85, 1.15, 1);
  net.position.copy(frame.position); g.add(net);
  g.userData = { net, netMat, headLocal: frame.position.clone() };
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function buildSprayCan() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.2, 16), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, metalness: 0.7, roughness: 0.3 }));
  body.position.y = -0.1; g.add(body);
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(0.0325, 0.0325, 0.11, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x1fae3c, roughness: 0.5 }));
  lab.position.y = -0.1; g.add(lab);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.03, 12), new THREE.MeshStandardMaterial({ color: 0xd62828 }));
  cap.position.y = -0.215; g.add(cap);
  g.userData.nozzleLocal = V(0, -0.23, 0);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export class Human {
  constructor(game, o) {
    this.game = game;
    this.o = o;
    this.alert = 0;
    this.pain = 0;
    this.asleep = !!o.asleep;
    this.awakeTimer = 0;
    this.action = null;
    this.actionCd = 2;
    this.toolCd = 6;
    this.lastSeenT = 99;
    this.lastSeen = V();
    this.colliders = [];
    this.welts = [];
    this.t = 0;
    this.restTargets = {};
    this.armCur = { L: V(), R: V() };
    this.armW = { L: 0, R: 0 };
    this.legOff = { L: V(), R: V() };
    this.lookW = 0;
    this.walkPhase = 0; this.heading = 0; this.moveSpeed = 0; this.patrolI = 0; this.waitT = rand(0.5, 2); this.highT = 0;
    this.build();
  }

  build() {
    const o = this.o;
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, map: Tex.skin(o.skin), bumpMap: Tex.skinBump(), bumpScale: 0.22,
      roughness: 0.6, sheen: 0.25, sheenColor: new THREE.Color(0xffc0b0), sheenRoughness: 0.5,
    });
    this.skinMat = skinMat;
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: Tex.fabric(o.shirt, o.shirtStripe || null, [3, 3]), roughness: 0.9 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: Tex.fabric(o.shorts, null, [3, 3]), roughness: 0.9 });
    const hairMat = new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.75 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1010, roughness: 0.4 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.25 });
    const lipMat = new THREE.MeshStandardMaterial({ color: 0xa8544e, roughness: 0.5 });
    this.mats = { skinMat, shirtMat, shortsMat };

    const root = (this.root = new THREE.Group());
    const B = (this.b = {});
    const add = (name, parent, pos) => { const g = new THREE.Group(); g.name = name; g.position.copy(pos); parent.add(g); B[name] = g; return g; };
    add('spine', root, V(0, 0.05, 0));
    add('neck', B.spine, V(0, 0.47, 0));
    add('head', B.neck, V(0, 0.08, 0));
    for (const s of ['L', 'R']) {
      const sx = s === 'L' ? 1 : -1; // body's left = +X when facing +Z
      add('sh' + s, B.spine, V(sx * 0.19, 0.41, 0));
      add('el' + s, B['sh' + s], V(0, -ARM.L1, 0));
      add('ha' + s, B['el' + s], V(0, -ARM.L2, 0));
      add('hip' + s, root, V(sx * 0.095, -0.04, 0));
      add('kn' + s, B['hip' + s], V(0, -LEG.L1, 0));
      add('ft' + s, B['kn' + s], V(0, -LEG.L2, 0));
    }
    const col = (bone, a, b, r, part, skin, side = '') => {
      const c = { bone, a, b, r, part, skin, side, aW: V(), bW: V(), info: PART_INFO[part] || { name: '衣服', sens: 0, rich: 0 } };
      this.colliders.push(c); return c;
    };

    // torso (shirt)
    const torso = mkCapsuleMesh(0.15, 0.3, shirtMat);
    torso.scale.set(1.12, 1, 0.74); torso.position.y = 0.24;
    B.spine.add(torso);
    col(B.spine, V(0, 0.06, 0), V(0, 0.4, 0), 0.125, 'torso', false);
    // pelvis (shorts)
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), shortsMat);
    pelvis.scale.set(0.19, 0.14, 0.13); pelvis.position.y = -0.02; pelvis.castShadow = true;
    root.add(pelvis);
    col(root, V(-0.09, -0.03, 0), V(0.09, -0.03, 0), 0.12, 'pelvis', false);
    // neck
    const neck = mkCapsuleMesh(0.05, 0.07, skinMat); neck.position.y = 0.04; B.neck.add(neck);
    col(B.neck, V(0, 0.0, 0), V(0, 0.09, 0), 0.05, 'neck', true);
    // head
    const H = B.head;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 32, 24), skinMat);
    skull.scale.set(0.95, 1.12, 1.04); skull.position.set(0, 0.11, 0.005); skull.castShadow = true;
    H.add(skull);
    col(H, V(0, 0.08, 0.01), V(0, 0.14, 0.01), 0.1, 'head', true);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.112, 28, 16, 0, Math.PI * 2, 0, 1.75), hairMat);
    hair.scale.set(0.98, 1.1, 1.06); hair.position.set(0, 0.125, -0.008); hair.rotation.x = -0.42; hair.castShadow = true;
    H.add(hair); this.hair = hair;
    col(H, V(0, 0.17, -0.02), V(0, 0.17, -0.02), 0.095, 'hair', false);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), skinMat);
    jaw.scale.set(1.05, 0.8, 1); jaw.position.set(0, 0.045, 0.035); H.add(jaw);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), skinMat);
    nose.scale.set(0.85, 1.25, 1.2); nose.position.set(0, 0.098, 0.112); H.add(nose);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), skinMat);
      ear.scale.set(0.45, 1.05, 0.8); ear.position.set(sx * 0.1, 0.105, -0.005); H.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 14, 12), whiteMat);
      eye.position.set(sx * 0.037, 0.122, 0.092); H.add(eye);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 10, 8), darkMat);
      iris.position.set(0, 0, 0.011); eye.add(iris);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0168, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), skinMat);
      lid.position.copy(eye.position); H.add(lid);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.005, 0.008), hairMat);
      brow.position.set(sx * 0.038, 0.148, 0.098); brow.rotation.z = sx * -0.12; H.add(brow);
      (this.eyes ||= []).push({ eye, iris, lid });
      (this.faceParts ||= []).push(eye, lid, brow);
    }
    const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.026, 4, 8), lipMat);
    mouth.rotation.z = Math.PI / 2; mouth.position.set(0, 0.06, 0.1); H.add(mouth);
    this.mouth = mouth;
    this.faceParts.push(nose, mouth);

    // limbs
    for (const s of ['L', 'R']) {
      const ua = mkCapsuleMesh(0.042, ARM.L1 - 0.02, skinMat); ua.position.y = -ARM.L1 / 2; B['sh' + s].add(ua);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.12, 16, 1, true), shirtMat);
      sleeve.position.y = -0.03; sleeve.castShadow = true; sleeve.material.side = THREE.DoubleSide; B['sh' + s].add(sleeve);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), shirtMat);
      cap.position.y = 0.03; B['sh' + s].add(cap);
      col(B['sh' + s], V(0, 0.02, 0), V(0, -0.08, 0), 0.062, 'sleeve', false, s);
      col(B['sh' + s], V(0, -0.02, 0), V(0, -ARM.L1, 0), 0.044, 'upperArm', true, s);
      const fa = mkCapsuleMesh(0.036, ARM.L2 - 0.02, skinMat); fa.position.y = -ARM.L2 / 2; B['el' + s].add(fa);
      col(B['el' + s], V(0, 0, 0), V(0, -ARM.L2, 0), 0.038, 'forearm', true, s);
      const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skinMat);
      palm.scale.set(0.042, 0.06, 0.02); palm.position.y = -0.055; palm.castShadow = true; B['ha' + s].add(palm);
      for (let f = 0; f < 4; f++) {
        const fi = mkCapsuleMesh(0.0085, 0.05, skinMat);
        fi.position.set((f - 1.5) * 0.018, -0.12, 0); B['ha' + s].add(fi);
      }
      const th = mkCapsuleMesh(0.01, 0.035, skinMat);
      th.position.set((s === 'L' ? -1 : 1) * 0.038, -0.07, 0.015); th.rotation.z = (s === 'L' ? 1 : -1) * 0.6; B['ha' + s].add(th);
      col(B['ha' + s], V(0, -0.03, 0), V(0, -0.12, 0), 0.034, 'hand', true, s);

      const th2 = mkCapsuleMesh(0.072, LEG.L1 - 0.03, skinMat); th2.position.y = -LEG.L1 / 2; B['hip' + s].add(th2);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.084, 0.22, 18, 1, true), shortsMat);
      leg.position.y = -0.08; leg.material.side = THREE.DoubleSide; leg.castShadow = true; B['hip' + s].add(leg);
      col(B['hip' + s], V(0, 0.02, 0), V(0, -0.19, 0), 0.088, 'shorts', false, s);
      col(B['hip' + s], V(0, -0.05, 0), V(0, -LEG.L1, 0), 0.072, 'thigh', true, s);
      const sh = mkCapsuleMesh(0.052, LEG.L2 - 0.03, skinMat); sh.position.y = -LEG.L2 / 2; B['kn' + s].add(sh);
      col(B['kn' + s], V(0, 0, 0), V(0, -LEG.L2, 0), 0.054, 'shin', true, s);
      const foot = mkCapsuleMesh(0.034, 0.12, skinMat);
      foot.rotation.x = Math.PI / 2; foot.position.set(0, -0.035, 0.06); foot.scale.set(1.15, 1, 0.8); B['ft' + s].add(foot);
      col(B['ft' + s], V(0, -0.035, -0.02), V(0, -0.035, 0.14), 0.036, 'foot', true, s);
    }

    // held tools (hidden until used)
    this.racket = buildRacket(); this.racket.visible = false; B.haR.add(this.racket); this.racket.position.y = -0.06;
    this.spray = buildSprayCan(); this.spray.visible = false; B.haL.add(this.spray); this.spray.position.y = -0.05;

    // status icon
    this.iconTex = { z: Tex.label('Zzz', '#9cc9ff'), q: Tex.label('?', '#ffd54a'), e: Tex.label('!', '#ff3048'), x: Tex.label('痛!', '#ff9a3a'), i: Tex.label('好癢!', '#c8ff5a') };
    this.icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.iconTex.z, depthTest: false, transparent: true }));
    this.icon.scale.set(0.22, 0.11, 1);
    this.icon.renderOrder = 10;
    this.game.scene.add(this.icon);

    // rest quaternions
    this.restQ = {};
    for (const k in B) this.restQ[k] = B[k].quaternion.clone();
    root.traverse((m) => { if (m.isMesh) { m.receiveShadow = true; m.userData.heat = m.material === skinMat ? 1 : 0.65; } });
  }

  // pose: { pos, rotX, rotY, spineX, headRot:[x,y,z], hands:{L:[x,y,z],R:[...]}, feet:{...}, poles }
  setPose(p) {
    this.pose = p;
    this.root.position.copy(p.pos);
    this.root.rotation.set(p.rotX || 0, p.rotY || 0, p.rotZ || 0, 'YXZ');
    this.b.spine.rotation.x = p.spineX || 0;
    this.b.ftL.rotation.x = this.b.ftR.rotation.x = p.footX || 0;
    this.headRest = new THREE.Euler(...(p.headRot || [0, 0, 0]));
    this.b.head.rotation.copy(this.headRest);
    this.restQ.head = this.b.head.quaternion.clone();
    this.restTargets = { L: V(...p.hands.L), R: V(...p.hands.R), fL: V(...p.feet.L), fR: V(...p.feet.R) };
    this.root.updateMatrixWorld(true);
    this.armCur.L.copy(this.root.localToWorld(this.restTargets.L.clone()));
    this.armCur.R.copy(this.root.localToWorld(this.restTargets.R.clone()));
    this.solveLimbs(0);
  }

  standPose(x, z, heading) {
    this.heading = heading;
    this.setPose({
      pos: V(x, 0.93, z), rotY: heading, spineX: 0.04, headRot: [0.05, 0, 0],
      hands: { L: [0.25, -0.27, 0.03], R: [-0.25, -0.27, 0.03] },
      feet: { L: [0.1, -0.85, 0], R: [-0.1, -0.85, 0] },
      poles: { L: [0.4, -0.2, -1], R: [-0.4, -0.2, -1], fL: [0.1, 0, 1], fR: [-0.1, 0, 1] },
    });
    this.baseHands = { L: this.restTargets.L.clone(), R: this.restTargets.R.clone() };
    this.standing = true;
  }

  free(x, z) {
    const s = this.game.stage;
    if (!s) return true;
    const B = s.bounds;
    if (x < B.min.x + 0.3 || x > B.max.x - 0.3 || z < B.min.z + 0.3 || z > B.max.z - 0.3) return false;
    for (const b of s.colliders) {
      if (b.min.y > 1.2 || b.max.y < 0.08) continue;
      if (x > b.min.x - 0.24 && x < b.max.x + 0.24 && z > b.min.z - 0.24 && z < b.max.z + 0.24) return false;
    }
    for (const h of this.game.humans || []) {
      if (h === this || !h.standing) continue;
      if (Math.hypot(h.root.position.x - x, h.root.position.z - z) < 0.5) return false;
    }
    return true;
  }

  locomote(dt, player) {
    const o = this.o;
    if (!o.mobile || !this.standing) return;
    if (this.tiredT > 0) {
      this.tiredT -= dt;
      this.moveSpeed = damp(this.moveSpeed, 0, 8, dt);
      this.b.spine.rotation.x = 0.35 + Math.sin(this.t * 9) * 0.05;
      return;
    }
    const pos = this.root.position;
    let target = null, speed = 0;
    const alive = player && !player.dead;
    const hunting = alive && this.awake && (o.hunter || this.alert > 40);
    if (hunting) {
      const known = (o.hunter && player.pos.distanceTo(this.headPos(V())) < (o.senseR || 9)) || this.lastSeenT < 0.5 ? player.pos : (this.lastSeenT < 5 ? this.lastSeen : null);
      if (known) {
        const dx = known.x - pos.x, dz = known.z - pos.z;
        const d = Math.hypot(dx, dz);
        const stand = this.action && this.action.type === 'racket' ? 0.75 : 0.4;
        if (d > stand) target = V(known.x - (dx / d) * stand, 0, known.z - (dz / d) * stand);
        this.faceT = Math.atan2(dx, dz);
        speed = (o.huntSpeed || 0.9) / (this.game.assist || 1);
      }
    }
    if (!hunting && o.patrol) {
      if (this.waitT > 0) this.waitT -= dt;
      else {
        const wp = o.patrol[this.patrolI];
        const dx = wp[0] - pos.x, dz = wp[1] - pos.z;
        if (Math.hypot(dx, dz) < 0.12) { this.patrolI = (this.patrolI + 1) % o.patrol.length; this.waitT = rand(1.2, 3.5); if (wp[2] != null) this.faceT = wp[2]; }
        else { target = V(wp[0], 0, wp[1]); speed = o.walkSpeed || 0.55; this.faceT = Math.atan2(dx, dz); }
      }
    }
    if (player && player.landed && player.landed.human === this) speed *= 0.25;
    if (this.action) speed *= this.action.type === 'racket' ? 0.75 : 0.35;
    let moving = false;
    if (target && speed > 0) {
      const dx = target.x - pos.x, dz = target.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.03) {
        const step = Math.min(d, speed * dt);
        const nx = pos.x + (dx / d) * step, nz = pos.z + (dz / d) * step;
        if (this.free(nx, nz)) { pos.x = nx; pos.z = nz; moving = true; }
        else if (this.free(nx, pos.z)) { pos.x = nx; moving = true; }
        else if (this.free(pos.x, nz)) { pos.z = nz; moving = true; }
      }
    }
    this.moveSpeed = damp(this.moveSpeed, moving ? speed : 0, 8, dt);
    if (this.faceT != null) this.heading = angleDamp(this.heading, this.faceT, hunting ? 7 : 4, dt);
    this.root.rotation.y = this.heading;
    const amp = clamp(this.moveSpeed / 0.6, 0, 1.4);
    this.walkPhase += dt * (this.moveSpeed / 1.1) * Math.PI * 2;
    for (const s of ['L', 'R']) {
      const ph = this.walkPhase + (s === 'L' ? 0 : Math.PI);
      this.restTargets['f' + s].set(s === 'L' ? 0.1 : -0.1, -0.85 + Math.max(0, Math.cos(ph)) * 0.08 * amp, Math.sin(ph) * 0.2 * amp);
      this.restTargets[s].copy(this.baseHands[s]).add(V(0, 0, -Math.sin(ph) * 0.13 * amp));
    }
    pos.y = 0.93 - 0.02 * amp + Math.abs(Math.cos(this.walkPhase)) * 0.025 * amp;
  }

  poleFor(limb) {
    const p = this.pose.poles || {};
    const def = { L: [0.6, -0.2, -0.6], R: [-0.6, -0.2, -0.6], fL: [0.1, 0, 1], fR: [-0.1, 0, 1] };
    return this.root.localToWorld(V(...(p[limb] || def[limb]))).sub(this.root.getWorldPosition(_v)).normalize();
  }

  solveLimbs(dt) {
    const B = this.b;
    this.root.updateMatrixWorld(true);
    for (const s of ['L', 'R']) {
      // arms: armCur is the world-space hand target (smoothed)
      solveIK(B['sh' + s], B['el' + s], ARM.L1, ARM.L2 + ARM.HAND, this.armCur[s], this.poleFor(s).clone(), 1, this.restQ['sh' + s], this.restQ['el' + s]);
      const ft = this.root.localToWorld(this.restTargets['f' + s].clone()).add(this.legOff[s]);
      solveIK(B['hip' + s], B['kn' + s], LEG.L1, LEG.L2, ft, this.poleFor('f' + s).clone(), 1, this.restQ['hip' + s], this.restQ['kn' + s]);
    }
    this.root.updateMatrixWorld(true);
    for (const c of this.colliders) {
      c.aW.copy(c.a).applyMatrix4(c.bone.matrixWorld);
      c.bW.copy(c.b).applyMatrix4(c.bone.matrixWorld);
    }
  }

  headPos(out = V()) { return this.b.head.localToWorld(out.set(0, 0.11, 0.02)); }
  mouthPos(out = V()) { return this.b.head.localToWorld(out.set(0, 0.06, 0.13)); }
  handPos(s, out = V()) { return this.b['ha' + s].localToWorld(out.set(0, -0.07, 0)); }
  shoulderPos(s, out = V()) { return this.b['sh' + s].getWorldPosition(out); }
  chestPos(out = V()) { return this.b.spine.localToWorld(out.set(0, 0.3, 0)); }

  reach(s, p) { return this.shoulderPos(s, _v).distanceTo(p); }

  get awake() { return !this.asleep || this.awakeTimer > 0; }

  // --- events from game
  onBite(col, dt, painMul) {
    const g = col.info.sens * painMul;
    this.pain += g * dt;
    this.alert = Math.min(100, this.alert + g * dt * (this.awake ? 9 : 6) * this.o.painMul);
  }

  addWelt(col, localPoint) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe0606a, roughness: 0.6 }));
    m.position.copy(localPoint); m.scale.setScalar(0.1);
    col.bone.add(m);
    this.welts.push({ mesh: m, col, t: 0, local: localPoint.clone() });
    if (this.welts.length > 12) { const w = this.welts.shift(); w.mesh.parent.remove(w.mesh); }
  }

  // Player dodged at the last moment: the human smacks their own skin.
  selfSlap(at) {
    const g = this.game;
    this.stunT = 2.4;
    this.pain = 0;
    this.alert = Math.max(10, this.alert - 35);
    g.fx.puff(at, 0xffd0c0, 10);
    g.audio.sfx('clap');
    g.shakeCam(0.25);
    g.onSelfSlap(this, at);
  }

  // 全家出動: a painted look-alike face (null restores the default face)
  applyFace(face) {
    if (this.faceMesh) { this.faceMesh.parent.remove(this.faceMesh); this.faceMesh.geometry.dispose(); this.faceMesh.material.dispose(); this.faceMesh = null; }
    for (const m of this.faceParts) m.visible = !face;
    if (!this._skin0) this._skin0 = this.skinMat.map;
    this.skinMat.map = face && face.skin ? Tex.skin(face.skin) : this._skin0;
    this.skinMat.needsUpdate = true;
    const hm = this.hair.material;
    if (hm.userData.c0 == null) hm.userData.c0 = hm.color.getHex();
    hm.color.setHex(face ? face.hair : hm.userData.c0);
    // buzz cut: a thin shell hugging the skull with a high hairline
    const buzz = face && face.style === 'buzz';
    if (buzz && !this.buzzHair) {
      const geo = new THREE.SphereGeometry(1, 32, 18, 0, Math.PI * 2, 0, 1.6).rotateX(-0.66);
      this.buzzHair = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: face.hair, roughness: 1 }));
      this.buzzHair.scale.set(0.105 * 0.95 * 1.03, 0.105 * 1.12 * 1.03, 0.105 * 1.04 * 1.03);
      this.buzzHair.position.set(0, 0.11, 0.005);
      this.buzzHair.castShadow = true;
      this.b.head.add(this.buzzHair);
    }
    if (this.buzzHair) this.buzzHair.visible = buzz;
    this.hair.visible = !buzz;
    if (!face) return;
    this.faceMesh = buildFaceMask(face.tex, HUMAN_HEAD);
    this.b.head.add(this.faceMesh);
  }

  // Midge venom: once the player leaves, the bitten spot itches like crazy.
  itch(col, local, localN) {
    this.itchQ = { col, local: local.clone(), n: localN.clone(), delay: 0.35 };
  }
  startItch() {
    const q = this.itchQ; this.itchQ = null;
    const w = q.col.bone.localToWorld(q.local.clone());
    let arm = this.pickArm(w);
    if (q.col.side === arm && (q.col.part === 'hand' || q.col.part === 'forearm' || q.col.part === 'upperArm')) arm = arm === 'L' ? 'R' : 'L';
    this.itchT = 3.5; this.itchArm = arm; this.itchSpot = q;
    this.pain = 0;
    this.alert = Math.max(5, this.alert - 25);
    this.game.onItch?.(this, w);
  }

  // --- actions
  startAction(a) {
    this.action = a;
    a.t = 0;
    if (a.windup) this.game.onThreat(a);
  }

  windupTime(mult = 1) {
    const g = this.game;
    return this.o.windup * mult * g.assist * (1 + g.player.mods.sense);
  }

  pickArm(p) {
    const dL = this.reach('L', p), dR = this.reach('R', p);
    return dL < dR ? 'L' : 'R';
  }

  slapAt(player) {
    const col = player.landed.col;
    const p = player.pos;
    let arm = this.pickArm(p);
    if (col.side === arm && (col.part === 'hand' || col.part === 'forearm' || col.part === 'upperArm')) arm = arm === 'L' ? 'R' : 'L';
    if (this.reach(arm, p) > ARM.L1 + ARM.L2 + ARM.HAND + 0.12) {
      // can't reach: twitch the limb instead
      if (col.part === 'foot' || col.part === 'shin' || col.part === 'thigh') {
        this.startAction({ type: 'twitch', side: col.side, windup: 0.35 * this.game.assist, dur: 0.7, target: p.clone() });
        return;
      }
    }
    this.startAction({ type: 'slap', arm, windup: this.windupTime(), strike: 0.11, recover: 0.5, target: p.clone(), normal: player.landed.normalW.clone(), track: true, landedHit: true });
  }

  update(dt, player) {
    const g = this.game;
    this.t += dt;
    const o = this.o;
    if (this.awakeTimer > 0) {
      this.awakeTimer -= dt;
      if (this.awakeTimer <= 0 && this.asleep) { this.alert = 35; g.onHumanSleep?.(); }
    }
    // ---- senses
    const head = this.headPos(V());
    let gain = 0;
    const pAlive = player && !player.dead && !player.respawning;
    if (pAlive) {
      const d = head.distanceTo(player.pos);
      const hearR = 1.1;
      if (d < hearR) gain += 26 * o.hear * player.noise * Math.pow(1 - d / hearR, 2) * (this.awake ? 1 : 0.6);
      if (this.awake && o.see > 0) {
        const fwd = this.b.head.localToWorld(V(0, 0.11, 1)).sub(head).normalize();
        const to = _v.subVectors(player.pos, head);
        const dd = to.length(); to.normalize();
        const ang = Math.acos(clamp(fwd.dot(to), -1, 1));
        if (ang < 1.05 && dd < 3.2) {
          const vis = player.visibility * (1 - dd / 3.2) * (1 - ang / 1.05 * 0.5) * (player.state === 'landed' ? 0.45 : 1);
          gain += 22 * o.see * vis;
          if (vis > 0.08) { this.lastSeenT = 0; this.lastSeen.copy(player.pos); }
        }
      }
      if (d < 0.35 && this.awake) { this.lastSeenT = 0; this.lastSeen.copy(player.pos); }
    }
    this.lastSeenT += dt;
    const being = player && player.landed && player.landed.human === this && player.sucking;
    if (!being) this.pain = Math.max(0, this.pain - dt * 0.5);
    this.alert = clamp(this.alert + gain * dt - o.decay * dt * (gain > 0.5 || being ? 0.25 : 1), 0, 100);
    if (this.asleep && this.awakeTimer <= 0 && this.alert >= 99) {
      this.awakeTimer = 12; g.onHumanWake?.();
    }

    if (this.itchQ && !this.action && (this.itchQ.delay -= dt) <= 0) this.startItch();
    if (this.itchT > 0) {
      this.itchT -= dt; this.pain = 0;
      this.alert = Math.max(5, this.alert - 8 * dt);
      this.actionCd = Math.max(this.actionCd, 0.3);
    }
    if (this.stunT > 0 || this.itchT > 0) {
      if (this.stunT > 0) this.stunT -= dt;
      this.actionCd = Math.max(this.actionCd, 0.3);
    } else this.locomote(dt, player);
    // ---- decide
    this.actionCd -= dt; this.toolCd -= dt;
    if (!this.action && this.actionCd <= 0 && pAlive) this.decide(player);

    // ---- animate base
    this.animate(dt, player);
    // ---- action
    if (this.action) this.runAction(dt, player);
    else {
      for (const s of ['L', 'R']) {
        const rest = this.root.localToWorld(this.restTargets[s].clone());
        // idle sway
        rest.y += Math.sin(this.t * 0.9 + (s === 'L' ? 0 : 2)) * 0.004;
        this.armCur[s].lerp(rest, 1 - Math.exp(-5 * dt));
      }
      if (this.itchT > 0) this.scratch(dt);
    }
    if (!this.action || this.action.type !== 'stomp') for (const s of ['L', 'R']) this.legOff[s].multiplyScalar(Math.exp(-6 * dt));
    this.solveLimbs(dt);

    // welts grow
    for (const w of this.welts) { w.t += dt; w.mesh.scale.setScalar(Math.min(1, 0.1 + w.t * 0.5)); }

    // icon
    this.icon.position.copy(head).add(_v.set(0, 0.28, 0));
    let k = this.awake ? (this.alert > 60 || this.action ? 'e' : this.alert > 30 ? 'q' : null) : (this.alert > 55 ? 'q' : 'z');
    if (this.action && this.action.windup && this.action.phase === 'windup') k = 'e';
    if (this.faceMesh) {
      const fm = this.faceMesh, j = this.stunT > 0 ? 0.07 : this.itchT > 0 ? 0.035 : 0;
      fm.scale.set(1 + Math.sin(this.t * 31) * j, 1 - Math.sin(this.t * 31) * j * 0.6, 1);
    }
    if (this.stunT > 0) { k = 'x'; this.b.head.rotateZ(Math.sin(this.t * 14) * 0.03); }
    else if (this.itchT > 0) { k = 'i'; this.b.head.rotateZ(Math.sin(this.t * 9) * 0.04); }
    this.icon.visible = !!k;
    if (k) {
      this.icon.material.map = this.iconTex[k];
      const s = k === 'e' ? 0.26 + Math.sin(this.t * 20) * 0.03 : 0.2;
      this.icon.scale.set(s * 2, s, 1);
      if (k === 'z') this.icon.position.y += Math.sin(this.t * 1.5) * 0.03;
    }
  }

  // frantic scratching of the itchy spot
  scratch(dt) {
    const q = this.itchSpot, s = this.itchArm;
    const bone = q.col.bone;
    const w = bone.localToWorld(q.local.clone());
    const n = q.n.clone().transformDirection(bone.matrixWorld);
    const tan = _v.crossVectors(n, Math.abs(n.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize();
    w.addScaledVector(n, 0.03 + 0.012 * (0.5 + 0.5 * Math.sin(this.t * 44)));
    w.addScaledVector(tan, Math.sin(this.t * 22) * 0.03);
    const sh = this.shoulderPos(s, V());
    const R = ARM.L1 + ARM.L2 + ARM.HAND;
    if (w.distanceTo(sh) > R * 0.98) w.sub(sh).setLength(R * 0.98).add(sh);
    this.armCur[s].lerp(w, 1 - Math.exp(-18 * dt));
    this._scrT = (this._scrT || 0) + dt;
    if (this._scrT > 0.18) { this._scrT = 0; this.game.audio.sfx('scratch'); }
  }

  decide(player) {
    const o = this.o;
    const p = player.pos;
    const head = this.headPos(V());
    if (player.landed && player.landed.human === this) {
      const tol = this.awake ? o.painTol : o.painTol * 1.4;
      if (this.alert >= o.slapThr || this.pain > tol) { this.slapAt(player); return; }
      return;
    }
    const seen = this.lastSeenT < 0.8;
    const dHead = head.distanceTo(p);
    if (this.awake && this.standing) { if (this.decideHunter(player)) return; }
    if (this.awake) {
      const dChest = this.chestPos(V()).distanceTo(p);
      if (o.tools.length && this.alert > 72 && this.toolCd <= 0 && seen) {
        const opts = [];
        if (o.tools.includes('racket') && dChest < 1.5) opts.push('racket');
        if (o.tools.includes('spray') && dChest < 2.6) opts.push('spray');
        if (opts.length) {
          const t = pick(opts);
          if (t === 'racket') this.startAction({ type: 'racket', windup: this.windupTime(1.1), dur: 6.5 + o.level * 1.2, arm: 'R', phase: 'windup' });
          else this.startAction({ type: 'spray', windup: this.windupTime(1.0), dur: 1.6, arm: 'L', phase: 'windup' });
          this.toolCd = 9 - o.level * 1.5;
          return;
        }
      }
      if (seen && this.alert > 50) {
        if (o.tools.includes('clap') && dHead < 0.5 && Math.random() < 0.6) {
          this.startAction({ type: 'clap', windup: this.windupTime(0.75), strike: 0.08, recover: 0.45, target: p.clone(), track: true });
          return;
        }
        const arm = this.pickArm(p);
        if (this.reach(arm, p) < ARM.L1 + ARM.L2 + ARM.HAND + 0.05) {
          this.startAction({ type: 'swat', arm, windup: this.windupTime(0.85), strike: 0.1, recover: 0.45, target: p.clone(), track: true });
          return;
        }
      }
      // idle look-around / scratch
      if (this.welts.length && Math.random() < 0.01) this.startScratch();
    } else {
      // sleeping: sleepy swat at buzzing near face
      if (this.alert > 50 && dHead < 0.42) {
        const arm = this.pickArm(p);
        this.startAction({ type: 'swat', arm, windup: this.windupTime(1.25), strike: 0.14, recover: 0.7, target: p.clone(), track: true, sleepy: true });
        return;
      }
      if (this.welts.length && Math.random() < 0.004) this.startScratch();
    }
  }

  // Standing / walking humans: chase, swat, stomp, racket, spray upward.
  decideHunter(player) {
    const o = this.o;
    const p = player.pos;
    const seen = this.lastSeenT < 0.8 || (o.hunter && p.distanceTo(this.headPos(V())) < (o.senseR || 9));
    if (!seen) return false;
    const pos = this.root.position;
    const hd = Math.hypot(p.x - pos.x, p.z - pos.z);
    if (p.y > 2.05 && hd < 1.6) this.highT += 0.3; else this.highT = Math.max(0, this.highT - 0.1);
    if (o.tools.includes('spray') && this.toolCd <= 0 && (this.highT > 2 || (this.alert > 85 && hd < 2.2 && Math.random() < 0.2))) {
      this.startAction({ type: 'spray', windup: this.windupTime(0.9), dur: 1.5, arm: 'L', phase: 'windup', target: p.clone() });
      this.toolCd = o.toolGap ?? 6; this.highT = 0;
      return true;
    }
    if (o.tools.includes('racket') && this.toolCd <= 0 && hd < 1.8 && this.alert > 55) {
      this.startAction({ type: 'racket', windup: this.windupTime(0.8), dur: o.racketDur || 5, arm: 'R', phase: 'windup', target: p.clone() });
      this.toolCd = o.toolGap ?? 6;
      return true;
    }
    if (o.tools.includes('stomp') && p.y < 0.4 && hd < 0.6) {
      const side = this.root.worldToLocal(p.clone()).x > 0 ? 'L' : 'R';
      this.startAction({ type: 'stomp', side, windup: this.windupTime(0.8), strike: 0.1, recover: 0.4, target: p.clone(), track: true });
      return true;
    }
    if (this.alert > 35) {
      const dHead = this.headPos(V()).distanceTo(p);
      if (o.tools.includes('clap') && dHead < 0.55 && Math.random() < 0.5) {
        this.startAction({ type: 'clap', windup: this.windupTime(0.7), strike: 0.08, recover: 0.35, target: p.clone(), track: true });
        return true;
      }
      const arm = this.pickArm(p);
      if (this.reach(arm, p) < ARM.L1 + ARM.L2 + ARM.HAND + 0.08) {
        this.startAction({ type: 'swat', arm, windup: this.windupTime(0.8), strike: 0.09, recover: 0.35, target: p.clone(), track: true });
        return true;
      }
    }
    return false;
  }

  startScratch() {
    const w = pick(this.welts);
    if (w.col.part === 'hand' || w.col.part === 'forearm' || w.col.part === 'upperArm') {
      const arm = w.col.side === 'L' ? 'R' : 'L';
      const p = w.mesh.getWorldPosition(V());
      if (this.reach(arm, p) < 0.7) this.startAction({ type: 'scratch', arm, dur: 1.6, welt: w });
      return;
    }
    const p = w.mesh.getWorldPosition(V());
    const arm = this.pickArm(p);
    if (this.reach(arm, p) < 0.7) this.startAction({ type: 'scratch', arm, dur: 1.6, welt: w });
  }

  animate(dt, player) {
    const B = this.b;
    // breathing
    const br = Math.sin(this.t * (this.awake ? 1.6 : 1.0)) * 0.5 + 0.5;
    B.spine.scale.set(1 + br * 0.015, 1, 1 + br * 0.03);
    if (this.standing) {
      const tg = this.action && this.action.target;
      const want = tg ? clamp((1.2 - tg.y) * 0.9, 0, 0.85) : this.tiredT > 0 ? 0.4 : 0.04;
      B.spine.rotation.x = damp(B.spine.rotation.x, want, 5, dt);
    }
    // eyes
    const open = this.awake;
    for (const e of this.eyes) {
      const blink = open && (this.t % 4.1 < 0.12);
      e.lid.scale.y = open && !blink ? 0.25 : 1.0;
      e.lid.rotation.x = open && !blink ? -0.4 : 0;
    }
    // head look
    let target = null;
    if (this.awake && player && !player.dead && (this.alert > 25 || this.action)) target = this.lastSeenT < 2 ? this.lastSeen : null;
    if (this.action && this.action.target) target = this.action.target;
    this.lookW = damp(this.lookW, target ? 1 : 0, 4, dt);
    if (target) this._lookT = (this._lookT || V()).copy(target);
    if (this._lookT && this.lookW > 0.01) {
      const qRest = this.restQ.head;
      const hd = B.head;
      const saved = hd.quaternion.clone();
      hd.quaternion.copy(qRest);
      hd.updateMatrixWorld(true);
      // compute lookAt in world then convert to local
      const hp = hd.getWorldPosition(V());
      _m.lookAt(this._lookT, hp, V(0, 1, 0)); // +Z toward target
      const qW = new THREE.Quaternion().setFromRotationMatrix(_m);
      const pq = hd.parent.getWorldQuaternion(new THREE.Quaternion());
      const qL = pq.invert().multiply(qW);
      let w = this.lookW * 0.85;
      const ang = qRest.angleTo(qL);
      if (ang > 1.1) w *= 1.1 / ang;
      hd.quaternion.copy(qRest).slerp(qL, w);
      void saved;
    } else {
      B.head.quaternion.slerp(this.restQ.head, 1 - Math.exp(-3 * dt));
    }
    // mouth: CO2 breath puffs
    this._breath = (this._breath || 0) + dt;
    if (this._breath > (this.awake ? 0.5 : 0.8)) {
      this._breath = 0;
      const mp = this.mouthPos(V());
      const dir = this.b.head.localToWorld(V(0, 0.06, 0.5)).sub(this.headPos(V())).normalize();
      this.game.fx.co2(mp, dir);
    }
  }

  runAction(dt, player) {
    const a = this.action;
    const g = this.game;
    a.t += dt;
    const R = ARM.L1 + ARM.L2 + ARM.HAND;
    const restW = (s) => this.root.localToWorld(this.restTargets[s].clone());
    const done = () => {
      this.action = null; this.actionCd = this.o.actionGap * rand(0.7, 1.3); this.racket.visible = false; this.spray.visible = false; g.onThreatEnd?.(a);
      if (this.o.tired && (a.type === 'racket' || a.type === 'spray')) {
        this.tiredT = this.o.tired; this.actionCd = this.o.tired;
        if (g.state === 'playing') g.ui.toast('他累得喘氣了！快去吸血！', 'exit');
      }
    };

    if (a.type === 'slap' || a.type === 'swat') {
      const s = a.arm;
      if (a.t < a.windup) {
        a.phase = 'windup';
        if (a.track && a.t < a.windup * 0.75 && !player.dead) {
          a.target.lerp(player.pos, 1 - Math.exp(-10 * dt));
          if (player.landed && a.type === 'slap') a.normal.copy(player.landed.normalW);
        }
        const up = _v.copy(a.normal || V(0, 1, 0)).multiplyScalar(0.28).add(V(0, 0.12, 0));
        const raise = a.target.clone().add(up);
        // clamp raise within reach
        const sh = this.shoulderPos(s, V());
        if (raise.distanceTo(sh) > R) raise.sub(sh).setLength(R * 0.98).add(sh);
        this.armCur[s].lerp(raise, 1 - Math.exp(-7 * dt));
      } else if (a.t < a.windup + a.strike) {
        if (a.phase !== 'strike') { a.phase = 'strike'; g.audio.sfx('swoosh'); a.onBody = !!(player.landed && player.landed.human === this); }
        const tgt = a.target.clone();
        if (a.normal) tgt.addScaledVector(a.normal, 0.02);
        this.armCur[s].lerp(tgt, 1 - Math.exp(-45 * dt));
      } else if (!a.resolved) {
        a.resolved = true;
        const hp = this.handPos(s, V());
        const dist = hp.distanceTo(player.pos);
        const hitR = (player.sp.tiny ? 0.06 : 0.085) + player.radius;
        const onSpot = player.landed && player.landed.human === this && player.pos.distanceTo(a.target) < 0.06;
        g.audio.sfx('slap');
        g.fx.dust(a.target);
        if ((dist < hitR || onSpot) && !player.dead) g.hitPlayer(a.type === 'slap' ? 85 : 70, 'hand', hp);
        else if (a.onBody && !player.dead) this.selfSlap(a.target);
        else if (dist < 0.32) g.nearMiss(a.target);
        g.shakeCam(0.15);
        this.pain = 0;
        this.alert = Math.max(this.alert - 15, 20);
      } else if (a.t < a.windup + a.strike + a.recover) {
        a.phase = 'recover';
        this.armCur[s].lerp(restW(s), 1 - Math.exp(-5 * dt));
      } else done();
      const other = s === 'L' ? 'R' : 'L';
      this.armCur[other].lerp(restW(other), 1 - Math.exp(-5 * dt));
      return;
    }

    if (a.type === 'clap') {
      if (a.t < a.windup) {
        a.phase = 'windup';
        if (a.t < a.windup * 0.7 && !player.dead) a.target.lerp(player.pos, 1 - Math.exp(-12 * dt));
        const head = this.headPos(V());
        const side = V().subVectors(a.target, head).cross(V(0, 1, 0)).normalize();
        for (const [s, k] of [['L', 1], ['R', -1]]) {
          const p = a.target.clone().addScaledVector(side, 0.22 * k * (this.shoulderPos('L', V()).sub(this.shoulderPos('R', V())).dot(side) > 0 ? 1 : -1));
          this.armCur[s].lerp(p, 1 - Math.exp(-9 * dt));
        }
      } else if (a.t < a.windup + a.strike) {
        if (a.phase !== 'strike') { a.phase = 'strike'; g.audio.sfx('swoosh'); a.onBody = !!(player.landed && player.landed.human === this); }
        for (const s of ['L', 'R']) this.armCur[s].lerp(a.target, 1 - Math.exp(-50 * dt));
      } else if (!a.resolved) {
        a.resolved = true;
        g.audio.sfx('clap');
        g.shakeCam(0.2);
        const d = a.target.distanceTo(player.pos);
        if (d < (player.sp.tiny ? 0.07 : 0.1) + player.radius && !player.dead) g.hitPlayer(75, 'clap', a.target);
        else if (a.onBody && !player.dead) this.selfSlap(a.target);
        else if (d < 0.3) g.nearMiss(a.target);
      } else if (a.t < a.windup + a.strike + a.recover) {
        a.phase = 'recover';
        for (const s of ['L', 'R']) this.armCur[s].lerp(restW(s), 1 - Math.exp(-5 * dt));
      } else done();
      return;
    }

    if (a.type === 'twitch') {
      const s = a.side || 'L';
      if (a.t < a.windup) { a.phase = 'windup'; this.legOff[s].set(0, 0, 0); }
      else if (!a.resolved) {
        a.resolved = true; a.phase = 'strike';
        this.legOff[s].set(rand(-0.15, 0.15), 0.12, rand(-0.1, 0.1));
        g.audio.sfx('whoosh-big');
        if (player.landed && player.landed.human === this && player.landed.col.side === s &&
          ['foot', 'shin', 'thigh'].includes(player.landed.col.part)) g.knockOff(10);
        this.pain = 0; this.alert = Math.max(0, this.alert - 20);
      } else if (a.t > a.windup + a.dur) done();
      for (const s2 of ['L', 'R']) this.armCur[s2].lerp(restW(s2), 1 - Math.exp(-5 * dt));
      return;
    }

    if (a.type === 'stomp') {
      const s = a.side;
      const restF = this.root.localToWorld(this.restTargets['f' + s].clone());
      if (a.t < a.windup) {
        a.phase = 'windup';
        if (a.t < a.windup * 0.7 && !player.dead) a.target.lerp(player.pos, 1 - Math.exp(-8 * dt));
        const off = V(a.target.x - restF.x, 0, a.target.z - restF.z);
        if (off.length() > 0.45) off.setLength(0.45);
        this.legOff[s].lerp(off.add(V(0, 0.32, 0)), 1 - Math.exp(-10 * dt));
      } else if (a.t < a.windup + a.strike) {
        if (a.phase !== 'strike') { a.phase = 'strike'; g.audio.sfx('swoosh'); }
        this.legOff[s].y = damp(this.legOff[s].y, 0, 40, dt);
      } else if (!a.resolved) {
        a.resolved = true;
        this.legOff[s].y = 0;
        g.audio.sfx('slap'); g.shakeCam(0.35);
        const foot = this.b['ft' + s].localToWorld(V(0, -0.03, 0.06));
        g.fx.dust(foot);
        const hd = Math.hypot(foot.x - player.pos.x, foot.z - player.pos.z);
        if (!player.dead && hd < 0.14 + player.radius && player.pos.y < 0.28) g.hitPlayer(55, 'stomp', foot);
        else if (!player.dead && hd < 0.35 && player.pos.y < 0.5) g.nearMiss(foot);
      } else if (a.t > a.windup + a.strike + a.recover) done();
      else a.phase = 'recover';
      for (const s2 of ['L', 'R']) this.armCur[s2].lerp(restW(s2), 1 - Math.exp(-5 * dt));
      return;
    }

    if (a.type === 'scratch') {
      const s = a.arm;
      const p = a.welt.mesh.getWorldPosition(V());
      const n = p.clone().sub(closestOnSegment(p, a.welt.col.aW, a.welt.col.bW, V())).normalize();
      const rub = p.clone().addScaledVector(n, 0.03 + Math.abs(Math.sin(a.t * 14)) * 0.02);
      rub.x += Math.sin(a.t * 14) * 0.025;
      this.armCur[s].lerp(rub, 1 - Math.exp(-8 * dt));
      if (this.handPos(s, V()).distanceTo(player.pos) < 0.06 + player.radius && !player.dead && a.t > 0.4) {
        g.hitPlayer(35, 'hand', p); a.t = a.dur;
      }
      if (a.t > a.dur) done();
      const other = s === 'L' ? 'R' : 'L';
      this.armCur[other].lerp(restW(other), 1 - Math.exp(-5 * dt));
      return;
    }

    if (a.type === 'racket') {
      const s = 'R';
      this.racket.visible = true;
      const sh = this.shoulderPos(s, V());
      const head = this.racket.localToWorld(this.racket.userData.headLocal.clone());
      const net = this.racket.userData.netMat;
      if (a.t < a.windup) {
        a.phase = 'windup';
        const p = sh.clone().add(V(0, 0.35, 0)).add(this.root.localToWorld(V(-0.2, 0, 0.3)).sub(this.root.getWorldPosition(V())));
        this.armCur[s].lerp(p, 1 - Math.exp(-6 * dt));
        net.color.setHSL(0.6, 0.6, 0.6 + 0.3 * Math.abs(Math.sin(a.t * 30)));
        if (Math.random() < 0.3) g.audio.sfx('crackle');
      } else if (a.t < a.windup + a.dur) {
        a.phase = 'active';
        const pp = player.pos.clone().addScaledVector(player.vel, 0.25);
        a.target = pp.clone();
        const dir = pp.clone().sub(sh); const dl = dir.length(); dir.normalize();
        const side = dir.clone().cross(V(0, 1, 0)).normalize();
        const sw = Math.sin(a.t * (5 + this.o.level * 1.2));
        const desired = sh.clone().addScaledVector(dir, Math.min(dl - 0.38, R * 0.95)).addScaledVector(side, sw * 0.3).add(V(0, Math.cos(a.t * 4) * 0.12, 0));
        this.armCur[s].lerp(desired, 1 - Math.exp(-(4 + this.o.level) * dt));
        net.color.setRGB(0.6, 0.8, 1);
        if (Math.random() < 0.15) g.audio.sfx('crackle');
        if (!player.dead && head.distanceTo(player.pos) < 0.14 + player.radius && !a.hitCd) {
          g.hitPlayer(48, 'electric', head);
          g.fx.sparks(head, 30);
          g.audio.sfx('zap');
          net.color.setRGB(1, 1, 1);
          a.hitCd = 1.2;
        }
        if (a.hitCd) { a.hitCd -= dt; if (a.hitCd <= 0) a.hitCd = 0; }
        if (!a.nearDone && head.distanceTo(player.pos) < 0.3 && head.distanceTo(player.pos) > 0.14 + player.radius) { a.near = (a.near || 0) + dt; if (a.near > 0.25) { g.nearMiss(head); a.nearDone = true; } }
      } else if (a.t < a.windup + a.dur + 0.6) {
        this.armCur[s].lerp(restW(s), 1 - Math.exp(-5 * dt));
      } else done();
      this.armCur.L.lerp(restW('L'), 1 - Math.exp(-5 * dt));
      return;
    }

    if (a.type === 'spray') {
      const s = 'L';
      this.spray.visible = true;
      const sh = this.shoulderPos(s, V());
      const pp = player.pos.clone();
      a.target = pp.clone();
      const dir = pp.clone().sub(sh).normalize();
      const desired = sh.clone().addScaledVector(dir, 0.5).add(V(0, 0.05, 0));
      this.armCur[s].lerp(desired, 1 - Math.exp(-6 * dt));
      if (a.t >= a.windup && a.t < a.windup + a.dur) {
        if (a.phase !== 'active') { a.phase = 'active'; g.audio.sfx('spray'); }
        const noz = this.spray.localToWorld(this.spray.userData.nozzleLocal.clone());
        const aim = pp.clone().sub(noz).normalize();
        g.hazards.emitSpray(noz, aim, dt);
      } else if (a.t >= a.windup + a.dur + 0.5) done();
      else if (a.t < a.windup) a.phase = 'windup';
      this.armCur.R.lerp(restW('R'), 1 - Math.exp(-5 * dt));
      return;
    }
    done();
  }

  // returns the top Y of the body (used for blanket draping)
  topAt(x, z, parts, pad = 0) {
    let best = -Infinity;
    const p = V(x, 0, z);
    for (const c of this.colliders) {
      if (!parts.includes(c.part)) continue;
      // project in XZ
      const a = _v.set(c.aW.x, 0, c.aW.z), b = _v2.set(c.bW.x, 0, c.bW.z);
      const q = closestOnSegment(p, a, b, _v3);
      const d = Math.hypot(q.x - x, q.z - z);
      const R = c.r + pad;
      if (d >= R) continue;
      const ab = b.clone().sub(a);
      const t = ab.lengthSq() > 1e-9 ? clamp(q.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1) : 0;
      const y = c.aW.y + (c.bW.y - c.aW.y) * t;
      best = Math.max(best, y + Math.sqrt(R * R - d * d) - pad * 0.4);
    }
    return best;
  }
}
