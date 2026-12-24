import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Tex, ScreenTex } from './textures.js';
import { Human, buildRacket, buildSprayCan } from './human.js';
import { Fan, Zapper, Coil, Gecko, Web, AirCon } from './hazards.js';
import { rand } from './util.js';
import { MORE_STAGES } from './stages2.js';
import { Faces } from './faces.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });

export class Builder {
  constructor(game, size) {
    this.game = game;
    this.group = new THREE.Group();
    this.colliders = [];
    this.heightfields = [];
    this.lightSources = [];
    this.updaters = [];
    this.size = size;
    const [w, h, d] = size;
    this.bounds = new THREE.Box3(V(-w / 2, 0, -d / 2), V(w / 2, h, d / 2));
  }
  mesh(geo, mat, pos, { rot = null, collide = false, shadow = true, heat = 0, parent = null } = {}) {
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(pos);
    if (rot) m.rotation.set(...rot);
    m.castShadow = shadow; m.receiveShadow = true;
    m.userData.heat = heat;
    (parent || this.group).add(m);
    if (collide) { m.updateMatrixWorld(true); this.colliders.push(new THREE.Box3().setFromObject(m)); }
    return m;
  }
  box(w, h, d, mat, pos, o = {}) {
    const r = o.r ?? Math.min(0.02, w / 4, h / 4, d / 4);
    const geo = r > 0.002 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
    return this.mesh(geo, mat, pos, { collide: o.collide ?? true, ...o });
  }
  cyl(rt, rb, h, mat, pos, o = {}) { return this.mesh(new THREE.CylinderGeometry(rt, rb, h, o.seg || 20), mat, pos, o); }
  room({ wall, floor, ceil = 0xe8e4dc, baseboard = 0xf0ede6 }) {
    const [w, h, d] = this.size;
    const fm = std(0xffffff, { map: floor, roughness: 0.55 });
    const f = this.mesh(new THREE.PlaneGeometry(w, d), fm, V(0, 0, 0), { rot: [-Math.PI / 2, 0, 0], shadow: false });
    f.receiveShadow = true;
    this.mesh(new THREE.PlaneGeometry(w, d), std(ceil, { roughness: 0.95 }), V(0, h, 0), { rot: [Math.PI / 2, 0, 0], shadow: false });
    const wm = std(0xffffff, { map: wall, roughness: 0.9 });
    const walls = [
      [V(0, h / 2, -d / 2), [0, 0, 0], w], [V(0, h / 2, d / 2), [0, Math.PI, 0], w],
      [V(-w / 2, h / 2, 0), [0, Math.PI / 2, 0], d], [V(w / 2, h / 2, 0), [0, -Math.PI / 2, 0], d],
    ];
    const bm = std(baseboard, { roughness: 0.5 });
    for (const [p, r, len] of walls) {
      const m = this.mesh(new THREE.PlaneGeometry(len, h), wm, p, { rot: r, shadow: false });
      m.receiveShadow = true;
      const bb = this.mesh(new THREE.BoxGeometry(len, 0.08, 0.015), bm, p.clone().setY(0.04), { rot: r, shadow: false });
      bb.translateZ(0.008);
    }
  }
  window(wallX, z, y, w, h, { side = -1 } = {}) {
    // window on the X wall (side=-1 left wall at -w/2), facing into the room
    const g = new THREE.Group();
    g.position.set(wallX, y, z);
    g.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    this.group.add(g);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: Tex.nightSky() }));
    sky.position.z = -0.02; g.add(sky);
    const frameM = std(0xf2f2ee, { roughness: 0.4 });
    for (const [fw, fh, x, yy] of [[w + 0.1, 0.06, 0, h / 2], [w + 0.1, 0.06, 0, -h / 2], [0.06, h, -w / 2, 0], [0.06, h, w / 2, 0], [0.04, h, 0, 0]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.06), frameM); m.position.set(x, yy, 0.0); m.castShadow = true; g.add(m);
    }
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ color: 0x9fb8d8, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0 }));
    glass.position.z = 0.005; g.add(glass);
    // curtains
    const cm = std(0xffffff, { map: Tex.fabric('#c9b9a0', '#b8a68a', [2, 2]), side: THREE.DoubleSide, roughness: 1 });
    for (const sx of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(w * 0.32, h + 0.4, 24, 1);
      const pa = geo.attributes.position;
      for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(pa.getX(i) * 40) * 0.025);
      geo.computeVertexNormals();
      const c = new THREE.Mesh(geo, cm); c.position.set(sx * (w / 2 + 0.05), -0.1, 0.12); c.castShadow = true; g.add(c);
    }
    return g;
  }
  painting(pos, rotY, seed, w = 0.6, h = 0.45) {
    const g = new THREE.Group(); g.position.copy(pos); g.rotation.y = rotY; this.group.add(g);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.03), std(0x3a2a1c)); g.add(fr);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), std(0xffffff, { map: Tex.painting(seed), roughness: 0.6 })); pic.position.z = 0.016; g.add(pic);
  }
  plant(pos, s = 1) {
    const pot = this.cyl(0.12 * s, 0.09 * s, 0.22 * s, std(0xb4643c), pos.clone().add(V(0, 0.11 * s, 0)), { collide: true });
    const leafM = std(0x2f6b33, { roughness: 0.6, side: THREE.DoubleSide });
    for (let i = 0; i < 14; i++) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), leafM);
      l.scale.set(0.03 * s, 0.2 * s, 0.008 * s);
      const a = rand(0, Math.PI * 2);
      l.position.copy(pos).add(V(Math.cos(a) * 0.06 * s, (0.32 + rand(0, 0.3)) * s, Math.sin(a) * 0.06 * s));
      l.rotation.set(rand(-0.6, 0.6), a, rand(-0.6, 0.6));
      l.castShadow = true; this.group.add(l);
    }
    void pot;
  }
  books(pos, n, rotY = 0) {
    const g = new THREE.Group(); g.position.copy(pos); g.rotation.y = rotY; this.group.add(g);
    let x = 0;
    const cols = [0x8a2c2c, 0x2c4a8a, 0xd8b04a, 0x3c7a4a, 0xe8e0d0, 0x5a3a7a, 0x222222];
    for (let i = 0; i < n; i++) {
      const w = rand(0.025, 0.05), h = rand(0.2, 0.28);
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.17), std(cols[i % cols.length]));
      b.position.set(x + w / 2, h / 2, 0); b.rotation.z = Math.random() < 0.1 ? 0.15 : 0; b.castShadow = true; g.add(b);
      x += w + 0.003;
    }
  }
  shelf(pos, rotY, w = 0.9, h = 1.8, d = 0.32) {
    const wood = std(0xffffff, { map: Tex.wood([1, 1]), roughness: 0.6 });
    const g = new THREE.Group(); g.position.copy(pos); g.rotation.y = rotY; this.group.add(g);
    const add = (bw, bh, bd, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wood); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); };
    add(0.02, h, d, -w / 2, h / 2, 0); add(0.02, h, d, w / 2, h / 2, 0); add(w, 0.02, d, 0, h, 0); add(w, h, 0.01, 0, h / 2, -d / 2);
    for (let i = 0; i < 5; i++) add(w, 0.02, d, 0, 0.02 + i * (h / 5), 0);
    g.updateMatrixWorld(true);
    this.colliders.push(new THREE.Box3().setFromObject(g));
    for (let i = 0; i < 4; i++) {
      const bp = new THREE.Vector3(-w / 2 + 0.04, 0.03 + i * (h / 5), 0).applyMatrix4(g.matrixWorld);
      this.books(bp, 8 + Math.floor(rand(0, 8)), rotY);
    }
  }
  pointLight(color, intensity, dist, pos, { shadow = false, src = null } = {}) {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.copy(pos);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.002; }
    this.group.add(l);
    if (src) this.lightSources.push({ pos: pos.clone(), radius: src[0], intensity: src[1], light: l });
    return l;
  }
  spot(color, intensity, pos, target, angle, { shadow = true, dist = 8, penumbra = 0.6 } = {}) {
    const l = new THREE.SpotLight(color, intensity, dist, angle, penumbra, 1.6);
    l.position.copy(pos); l.target.position.copy(target);
    this.group.add(l, l.target);
    if (shadow) this.shadowLight(l);
    return l;
  }
  shadowLight(l) {
    const hq = this.game.quality >= 2;
    l.castShadow = true;
    l.shadow.mapSize.set(hq ? 2048 : 1024, hq ? 2048 : 1024);
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.01;
    if (l.shadow.camera.isOrthographicCamera) {
      Object.assign(l.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 14 });
    }
  }
  lamp(pos, color = 0xffc27a, intensity = 1.6) {
    const base = this.cyl(0.06, 0.08, 0.03, std(0x8a7a60, { metalness: 0.6, roughness: 0.3 }), pos.clone().add(V(0, 0.015, 0)), { collide: false });
    this.cyl(0.01, 0.01, 0.3, std(0x8a7a60, { metalness: 0.6, roughness: 0.3 }), pos.clone().add(V(0, 0.18, 0)));
    const shadeM = new THREE.MeshStandardMaterial({ color: 0xfff0d8, emissive: color, emissiveIntensity: intensity > 0 ? 0.9 : 0, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
    const shade = this.cyl(0.07, 0.12, 0.16, shadeM, pos.clone().add(V(0, 0.36, 0)), { collide: false, seg: 24 });
    shade.material.side = THREE.DoubleSide;
    shade.userData.heat = 0.5;
    const l = this.pointLight(color, intensity, 3.5, pos.clone().add(V(0, 0.36, 0)), { src: [1.4, intensity > 0 ? 0.6 : 0] });
    void base;
    return { light: l, shadeM, src: this.lightSources[this.lightSources.length - 1] };
  }
  rug(pos, w, d, tex) {
    const m = this.mesh(new THREE.PlaneGeometry(w, d), std(0xffffff, { map: tex, roughness: 1 }), pos.clone().setY(0.004), { rot: [-Math.PI / 2, 0, 0], shadow: false });
    m.receiveShadow = true;
  }
  door(pos, rotY) {
    const g = new THREE.Group(); g.position.copy(pos); g.rotation.y = rotY; this.group.add(g);
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.05, 0.04), std(0xffffff, { map: Tex.wood([1, 1]), roughness: 0.5 }));
    d.position.y = 1.025; d.receiveShadow = true; g.add(d);
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), std(0xd0b060, { metalness: 0.9, roughness: 0.2 })); k.position.set(0.36, 1.0, 0.04); g.add(k);
    const fr = std(0xf0ede6, { roughness: 0.5 });
    for (const [w, h, x, y] of [[0.06, 2.1, -0.48, 1.05], [0.06, 2.1, 0.48, 1.05], [1.02, 0.06, 0, 2.1]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), fr); m.position.set(x, y, 0); g.add(m);
    }
  }
  exitPortal(pos, normal) {
    const g = new THREE.Group(); g.position.copy(pos);
    g.quaternion.setFromUnitVectors(V(0, 0, 1), normal);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 8, 40), new THREE.MeshBasicMaterial({ color: 0x7dffb0 }));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.16, 32), new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    g.add(ring, disc);
    g.visible = false;
    this.group.add(g);
    return g;
  }
}

function drapeBlanket(b, human, rect, y0, mat) {
  const [x0, x1, z0, z1] = rect;
  const nx = 36, nz = 30;
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
  geo.rotateX(-Math.PI / 2);
  geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const pa = geo.attributes.position;
  const parts = ['pelvis', 'shorts', 'thigh', 'shin', 'torso'];
  let hs = new Float32Array(pa.count);
  for (let i = 0; i < pa.count; i++) {
    const t = human.topAt(pa.getX(i), pa.getZ(i), parts, 0.06);
    hs[i] = Math.max(y0 + 0.02, t + 0.03);
  }
  for (let it = 0; it < 4; it++) {
    const n = new Float32Array(hs);
    for (let j = 1; j < nz; j++) for (let i = 1; i < nx; i++) {
      const k = j * (nx + 1) + i;
      n[k] = Math.max(hs[k], (hs[k - 1] + hs[k + 1] + hs[k - nx - 1] + hs[k + nx + 1]) / 4);
    }
    hs = n;
  }
  for (let i = 0; i < pa.count; i++) {
    const ix = i % (nx + 1), iz = Math.floor(i / (nx + 1));
    const edge = Math.min(ix, nx - ix, iz, nz - iz);
    let y = hs[i] + Math.sin(pa.getX(i) * 23) * 0.004 + Math.sin(pa.getZ(i) * 17) * 0.004;
    if (edge === 0) y = y0 - 0.12;
    else if (edge === 1) y = y0 + (y - y0) * 0.5;
    pa.setY(i, y);
  }
  geo.computeVertexNormals();
  const m = b.mesh(geo, mat, V(), { shadow: true });
  m.material.side = THREE.DoubleSide;
  m.userData.heat = 0.55;
  // heightfield collider
  const grid = { x0, x1, z0, z1, nx, nz, hs };
  b.heightfields.push({
    x0: x0 + 0.03, x1: x1 - 0.03, z0: z0 + 0.03, z1: z1 - 0.03,
    heightAt(x, z) {
      const fx = ((x - grid.x0) / (grid.x1 - grid.x0)) * grid.nx, fz = ((z - grid.z0) / (grid.z1 - grid.z0)) * grid.nz;
      const ix = Math.max(0, Math.min(grid.nx, Math.round(fx))), iz = Math.max(0, Math.min(grid.nz, Math.round(fz)));
      return grid.hs[iz * (grid.nx + 1) + ix];
    },
  });
  return m;
}

// ====================================================================== STAGE 1
function bedroom(game) {
  const b = new Builder(game, [5, 2.8, 5]);
  b.room({ wall: Tex.wallpaper('#6d7f99', '#c9d4e8'), floor: Tex.wood([3, 3]) });
  const wood = std(0xffffff, { map: Tex.wood([1, 1]), roughness: 0.55 });
  const darkWood = std(0x5a3a28, { roughness: 0.5 });
  b.rug(V(0, 0, -0.9), 2.6, 1.9, Tex.rug());
  // bed
  b.box(1.7, 0.32, 2.1, darkWood, V(0, 0.16, -1.45));
  b.box(1.75, 0.95, 0.07, darkWood, V(0, 0.475, -2.48));
  b.box(1.6, 0.28, 2.0, std(0xffffff, { map: Tex.fabric('#f0ece4', '#e2dccf', [6, 6]), roughness: 0.95 }), V(0, 0.46, -1.45), { r: 0.06 });
  b.box(0.62, 0.09, 0.38, std(0xffffff, { map: Tex.fabric('#dfe8f2', null, [2, 2]), roughness: 1 }), V(0.0, 0.645, -2.17), { r: 0.04, collide: true });
  // nightstand + lamp
  b.box(0.5, 0.5, 0.45, wood, V(1.15, 0.25, -2.2));
  b.box(0.44, 0.02, 0.02, std(0xc8a060, { metalness: 0.8 }), V(1.15, 0.36, -1.97), { collide: false });
  const lamp = b.lamp(V(1.2, 0.5, -2.25), 0xffb46a, 0.9);
  b.box(0.12, 0.03, 0.07, std(0x202020), V(1.02, 0.515, -2.1), { collide: false }); // phone
  const phoneScreen = b.mesh(new THREE.PlaneGeometry(0.06, 0.11), new THREE.MeshBasicMaterial({ color: 0x2a3a5a }), V(1.02, 0.532, -2.1), { rot: [-Math.PI / 2, 0, Math.PI / 2] });
  void phoneScreen;
  // wardrobe, desk, shelf
  b.box(1.2, 2.2, 0.6, wood, V(1.85, 1.1, 1.9), { r: 0.015 });
  b.box(0.01, 2.0, 0.01, std(0x333333), V(1.85, 1.1, 1.6), { collide: false });
  b.shelf(V(2.32, 0, -0.3), -Math.PI / 2, 0.9, 1.6);
  b.window(-2.5, -0.4, 1.45, 1.3, 1.2, { side: -1 });
  b.door(V(0.2, 0, 2.48), Math.PI);
  b.painting(V(0, 1.55, -2.49), 0, 1, 0.8, 0.5);
  b.plant(V(-2.1, 0, 2.1), 1.2);
  // slippers
  for (const sx of [-1, 1]) b.box(0.1, 0.03, 0.26, std(0x4a7ab0), V(-0.95 + sx * 0.07, 0.015, -0.6), { collide: false, r: 0.01 });
  // ceiling lamp (off)
  b.cyl(0.25, 0.2, 0.06, std(0xf4f2ea, { roughness: 0.3 }), V(0, 2.77, 0), { collide: false, shadow: false });
  // lights
  const hemi = new THREE.HemisphereLight(0x3a4c78, 0x1a1210, 0.55); b.group.add(hemi);
  const moon = new THREE.DirectionalLight(0x9fb8ff, 1.5);
  moon.position.set(-5, 3.4, -0.2); moon.target.position.set(0.5, 0, -0.8);
  b.group.add(moon, moon.target); b.shadowLight(moon);
  // human
  const human = new Human(game, {
    skin: '#f6d2b8', shirt: '#7a9cc6', shirtStripe: '#6a8cb6', shorts: '#3a3f52', hair: 0x1c1410,
    asleep: true, hear: 1.1, see: 0, painMul: 0.95, windup: 0.68, decay: 4.5, slapThr: 50, painTol: 3.6, actionGap: 1.4, tools: [], level: 0,
  });
  b.group.add(human.root);
  human.setPose({
    pos: V(0.02, 0.72, -1.36), rotX: -Math.PI / 2, rotY: 0, headRot: [0.28, 0.25, 0], footX: 0.9,
    hands: { L: [0.06, 0.18, 0.17], R: [-0.3, 0.76, -0.04] },
    feet: { L: [0.14, -0.85, 0.02], R: [-0.13, -0.85, 0.0] },
    poles: { L: [1, -0.2, -0.3], R: [-1, -0.4, 0], fL: [0, 0, 1], fR: [0, 0, 1] },
  });
  drapeBlanket(b, human, [-0.62, 0.62, -1.42, -0.62], 0.6, std(0xffffff, { map: Tex.fabric('#8fb4d9', '#a6c6e6', [3, 3]), roughness: 1 }));
  // hazards
  const hz = [
    new Coil(V(-1.05, 0, -1.7)),
    new Fan(V(1.4, 0, 0.3), -Math.PI * 0.72, { height: 0.95, sweep: 0.7 }),
    new Zapper(V(-2.0, 0.0, 1.7)),
  ];
  return {
    b, human, hz, lamp,
    spawn: { pos: V(0.6, 1.7, 1.8), yaw: 0.25 },
    exit: { pos: V(-2.42, 1.45, -0.4), normal: V(1, 0, 0) },
    ambientLight: 0.18,
    onWake() { lamp.light.intensity = 1.8; lamp.shadeM.emissiveIntensity = 1.2; lamp.src.intensity = 1.0; },
    onSleep() { lamp.light.intensity = 0.9; lamp.shadeM.emissiveIntensity = 0.9; lamp.src.intensity = 0.6; },
    attract: { pos: V(1.6, 1.5, 0.8), look: V(0, 0.7, -1.4) },
  };
}

// ====================================================================== STAGE 2
function living(game) {
  const b = new Builder(game, [6, 2.8, 6]);
  b.room({ wall: Tex.wallpaper('#b9a88f', '#d8cab4'), floor: Tex.wood([4, 4]) });
  const wood = std(0xffffff, { map: Tex.wood([1, 1]), roughness: 0.5 });
  const sofaM = std(0xffffff, { map: Tex.fabric('#556b5a', null, [4, 4]), roughness: 1 });
  b.rug(V(0, 0, -0.7), 3, 2.2, Tex.rug());
  // sofa
  b.box(2.2, 0.28, 0.95, sofaM, V(0, 0.2, -2.0), { r: 0.05 });
  b.box(2.2, 0.55, 0.25, sofaM, V(0, 0.62, -2.38), { r: 0.08 });
  for (const sx of [-1, 1]) b.box(0.22, 0.32, 0.95, sofaM, V(sx * 1.08, 0.5, -2.0), { r: 0.08 });
  for (const sx of [-1, 0, 1]) b.box(0.68, 0.12, 0.8, sofaM, V(sx * 0.67, 0.4, -1.95), { r: 0.05 });
  b.box(0.42, 0.38, 0.14, std(0xffffff, { map: Tex.fabric('#c26b4a', null, [2, 2]) }), V(0.75, 0.62, -2.2), { r: 0.06, rot: [-0.2, 0.2, 0] });
  // coffee table
  b.box(1.2, 0.04, 0.6, wood, V(0, 0.42, -0.65));
  for (const [x, z] of [[-0.55, -0.9], [0.55, -0.9], [-0.55, -0.4], [0.55, -0.4]]) b.cyl(0.02, 0.02, 0.4, std(0x222222), V(x, 0.2, z), { collide: false });
  const idleRacket = buildRacket(); idleRacket.position.set(-0.3, 0.45, -0.6); idleRacket.rotation.set(-Math.PI / 2, 0, 0.6); b.group.add(idleRacket);
  const idleCan = buildSprayCan(); idleCan.position.set(0.35, 0.67, -0.55); idleCan.rotation.x = Math.PI; b.group.add(idleCan);
  b.box(0.2, 0.06, 0.2, std(0xd8d0c0, { roughness: 0.3 }), V(0.1, 0.47, -0.75), { collide: false, r: 0.02 });
  b.box(0.05, 0.02, 0.16, std(0x222222), V(-0.05, 0.45, -0.5), { collide: false, r: 0.005 });
  // tv
  b.box(1.8, 0.45, 0.42, wood, V(0, 0.225, 2.75));
  b.box(1.45, 0.84, 0.05, std(0x111111, { roughness: 0.3 }), V(0, 0.95, 2.82), { r: 0.01 });
  const tvTex = new ScreenTex('tv');
  b.mesh(new THREE.PlaneGeometry(1.38, 0.77), new THREE.MeshBasicMaterial({ map: tvTex.tex }), V(0, 0.95, 2.79), { rot: [0, Math.PI, 0], heat: 0.4 });
  const tvLight = b.pointLight(0x7aa8ff, 1.4, 5, V(0, 1.0, 2.2), { src: [2.2, 0.55] });
  b.updaters.push((dt) => { tvTex.update(dt); tvLight.intensity = 0.8 + tvTex.bright * 1.0; tvLight.color.setHSL(0.6 - tvTex.bright * 0.1, 0.5, 0.6); });
  // floor lamp (shadow caster)
  b.cyl(0.14, 0.16, 0.03, std(0x222222), V(1.7, 0.015, -2.3));
  b.cyl(0.012, 0.012, 1.6, std(0x222222), V(1.7, 0.8, -2.3), { collide: false });
  const shade = b.cyl(0.12, 0.2, 0.26, new THREE.MeshStandardMaterial({ color: 0xfff2dc, emissive: 0xffc27a, emissiveIntensity: 0.7, side: THREE.DoubleSide }), V(1.7, 1.65, -2.3), { collide: false });
  shade.userData.heat = 0.5;
  b.spot(0xffc888, 6, V(1.7, 1.6, -2.3), V(0.2, 0, -1.4), 1.0, { dist: 6 });
  b.lightSources.push({ pos: V(1.7, 1.5, -2.3), radius: 1.8, intensity: 0.7 });
  b.window(-3, 1.0, 1.35, 1.8, 1.9, { side: -1 });
  b.shelf(V(2.82, 0, 0.6), -Math.PI / 2, 1.0, 2.0);
  b.plant(V(-2.6, 0, -2.5), 1.4);
  b.plant(V(2.5, 0, 2.6), 1.1);
  b.painting(V(0, 1.55, -2.99), 0, 0, 1.0, 0.6);
  b.door(V(-1.8, 0, 2.98), Math.PI);
  b.box(0.5, 0.75, 0.45, wood, V(-2.6, 0.375, -1.3));
  b.lamp(V(-2.6, 0.75, -1.3), 0xffa860, 0.0);
  const hemi = new THREE.HemisphereLight(0x50608a, 0x241a14, 0.6); b.group.add(hemi);
  const human = new Human(game, {
    skin: '#ecc0a0', shirt: '#d84a3a', shorts: '#2a2a2a', hair: 0x2a1a10,
    asleep: false, hear: 1.0, see: 0.75, painMul: 1.05, windup: 0.56, decay: 4.5, slapThr: 42, painTol: 3.0, actionGap: 1.3, tools: ['racket', 'spray', 'clap'], level: 1,
  });
  b.group.add(human.root);
  human.root.position.set(-0.25, 0.58, -1.88);
  human.root.rotation.set(-0.32, 0, 0, 'YXZ');
  human.root.updateMatrixWorld(true);
  const W2L = (x, y, z) => human.root.worldToLocal(V(x, y, z)).toArray();
  human.setPose({
    pos: V(-0.25, 0.58, -1.88), rotX: -0.32, rotY: 0, spineX: 0.12, headRot: [0.12, 0, 0],
    hands: { L: W2L(-0.08, 0.66, -1.5), R: W2L(-0.62, 0.52, -1.85) },
    feet: { L: W2L(-0.1, 0.09, -1.4), R: W2L(-0.42, 0.09, -1.36) },
    poles: { L: [1, -0.3, -0.4], R: [-1, -0.2, 0], fL: [0.1, 0.3, 1], fR: [-0.1, 0.3, 1] },
  });
  const hz = [
    new Zapper(V(2.3, 0, 0.0)),
    new Fan(V(-1.9, 0, -0.6), Math.PI * 0.62, { height: 1.0, sweep: 0.8 }),
    new Coil(V(-2.5, 0, 1.6)),
  ];
  return {
    b, human, hz,
    spawn: { pos: V(1.0, 1.9, 2.0), yaw: 0.3 },
    exit: { pos: V(-2.92, 1.4, 1.0), normal: V(1, 0, 0) },
    ambientLight: 0.28,
    attract: { pos: V(1.4, 1.4, 0.3), look: V(-0.2, 0.8, -1.8) },
    idle: { racket: idleRacket, can: idleCan },
  };
}

// ====================================================================== STAGE 3
function study(game) {
  const b = new Builder(game, [4.6, 2.7, 4.6]);
  b.room({ wall: Tex.wallpaper('#3a3f4a', '#4a5262'), floor: Tex.wood([3, 3]), ceil: 0xcfd2d8 });
  const deskM = std(0x1e1e22, { roughness: 0.4 });
  const wood = std(0xffffff, { map: Tex.wood([1, 1]), roughness: 0.5 });
  b.rug(V(0, 0, -1.0), 1.8, 1.6, Tex.rug());
  // desk
  b.box(1.7, 0.04, 0.72, deskM, V(0, 0.75, -1.94));
  for (const sx of [-1, 1]) b.box(0.05, 0.73, 0.66, deskM, V(sx * 0.8, 0.365, -1.94));
  // monitors
  const mon = new ScreenTex('pc');
  for (const [x, ry] of [[0, 0], [-0.62, 0.35]]) {
    const g = new THREE.Group(); g.position.set(x, 0.77, -2.12); g.rotation.y = ry; b.group.add(g);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.25, 8), deskM); st.position.y = 0.13; g.add(st);
    const ft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.01, 0.16), deskM); g.add(ft);
    const sc = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.37, 0.025, 2, 0.008), deskM); sc.position.y = 0.42; sc.castShadow = true; g.add(sc);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.59, 0.34), new THREE.MeshBasicMaterial({ map: mon.tex })); scr.position.set(0, 0.42, 0.014); scr.userData.heat = 0.45; g.add(scr);
    g.updateMatrixWorld(true);
    b.colliders.push(new THREE.Box3().setFromObject(sc));
  }
  const monLight = b.pointLight(0x7ab8ff, 1.2, 3.5, V(0, 1.15, -1.75), { src: [1.5, 0.7] });
  // keyboard + mouse with RGB
  b.box(0.44, 0.02, 0.14, std(0x111111), V(0, 0.775, -1.72), { collide: false, r: 0.005 });
  const rgb = new THREE.MeshStandardMaterial({ color: 0xff00aa, emissive: 0xff00aa, emissiveIntensity: 2 });
  b.mesh(new THREE.BoxGeometry(0.42, 0.003, 0.12), rgb, V(0, 0.787, -1.72), { shadow: false });
  b.box(0.06, 0.025, 0.1, std(0x111111), V(0.33, 0.775, -1.72), { collide: false, r: 0.01 });
  const strip = b.mesh(new THREE.BoxGeometry(1.6, 0.01, 0.01), rgb, V(0, 0.73, -1.58), { shadow: false });
  void strip;
  // PC tower
  b.box(0.22, 0.48, 0.48, std(0x151518, { roughness: 0.3 }), V(0.62, 0.24, -1.95));
  const fanRing = b.mesh(new THREE.TorusGeometry(0.06, 0.006, 6, 24), rgb, V(0.505, 0.3, -1.95), { rot: [0, Math.PI / 2, 0], shadow: false });
  b.updaters.push((dt, t) => { mon.update(dt); const h = (t * 0.1) % 1; rgb.color.setHSL(h, 1, 0.5); rgb.emissive.setHSL(h, 1, 0.5); monLight.intensity = 0.9 + mon.bright * 0.4; fanRing.rotation.x += dt; });
  // desk lamp (shadow)
  b.cyl(0.06, 0.07, 0.02, deskM, V(-0.7, 0.77, -1.8), { collide: false });
  b.cyl(0.008, 0.008, 0.45, deskM, V(-0.7, 0.99, -1.85), { collide: false, rot: [0.3, 0, 0] });
  const lh = b.cyl(0.02, 0.07, 0.1, new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff0d0, emissiveIntensity: 0.3 }), V(-0.66, 1.2, -1.72), { collide: false, rot: [0.6, 0, 0] });
  lh.userData.heat = 0.5;
  b.spot(0xfff0d8, 5, V(-0.66, 1.18, -1.7), V(-0.2, 0.75, -1.65), 0.9, { dist: 4 });
  b.lightSources.push({ pos: V(-0.4, 0.95, -1.7), radius: 0.9, intensity: 0.8 });
  // gaming chair
  const chairM = std(0x1a1a1a, { roughness: 0.6 }), redM = std(0xc8202a, { roughness: 0.6 });
  b.box(0.52, 0.1, 0.5, chairM, V(0, 0.46, -1.08), { r: 0.04 });
  b.box(0.5, 0.85, 0.1, chairM, V(0, 0.95, -0.82), { r: 0.05, rot: [-0.12, 0, 0] });
  b.box(0.1, 0.7, 0.105, redM, V(0, 0.95, -0.815), { r: 0.03, rot: [-0.12, 0, 0], collide: false });
  b.cyl(0.03, 0.03, 0.3, std(0x444444, { metalness: 0.8 }), V(0, 0.27, -1.08), { collide: false });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.box(0.3, 0.03, 0.04, chairM, V(Math.cos(a) * 0.15, 0.06, -1.08 + Math.sin(a) * 0.15), { collide: false, rot: [0, -a, 0] });
  }
  for (const sx of [-1, 1]) b.box(0.06, 0.04, 0.3, chairM, V(sx * 0.3, 0.7, -1.05), { r: 0.015 });
  // rest of room
  b.shelf(V(-2.12, 0, 0.9), Math.PI / 2, 1.0, 2.1);
  b.window(2.3, -0.6, 1.4, 1.2, 1.1, { side: 1 });
  b.box(0.9, 0.45, 1.95, std(0xffffff, { map: Tex.fabric('#3a3a48', null, [4, 4]) }), V(1.75, 0.225, 1.25), { r: 0.04 });
  b.box(0.85, 0.12, 0.4, std(0xe8e8f0), V(1.75, 0.51, 2.0), { r: 0.04 });
  b.door(V(-0.8, 0, 2.28), Math.PI);
  b.painting(V(0.9, 1.6, -2.29), 0, 1, 0.5, 0.7);
  b.plant(V(1.9, 0, -2.0), 1.0);
  b.cyl(0.15, 0.12, 0.3, std(0x444444), V(-1.0, 0.15, -1.9), { seg: 16 }); // bin
  const hemi = new THREE.HemisphereLight(0x445070, 0x141010, 0.5); b.group.add(hemi);
  // human
  const human = new Human(game, {
    skin: '#f8dcc8', shirt: '#2a2a30', shorts: '#4a5a7a', hair: 0x0a0806,
    asleep: false, hear: 1.25, see: 1.0, painMul: 1.15, windup: 0.52, decay: 4, slapThr: 40, painTol: 2.7, actionGap: 1.15, tools: ['racket', 'spray', 'clap'], level: 2,
  });
  b.group.add(human.root);
  human.root.position.set(0, 0.6, -1.15);
  human.root.rotation.set(0.12, Math.PI, 0, 'YXZ');
  human.root.updateMatrixWorld(true);
  const W2L = (x, y, z) => human.root.worldToLocal(V(x, y, z)).toArray();
  human.setPose({
    pos: V(0, 0.6, -1.15), rotX: 0.12, rotY: Math.PI, spineX: 0.08, headRot: [0.05, 0, 0],
    hands: { L: W2L(-0.17, 0.82, -1.7), R: W2L(0.3, 0.81, -1.7) },
    feet: { L: W2L(-0.15, 0.09, -1.55), R: W2L(0.17, 0.09, -1.5) },
    poles: { L: [1, -0.6, -0.2], R: [-1, -0.6, -0.2], fL: [0.1, 0.3, 1], fR: [-0.1, 0.3, 1] },
  });
  const wallL = { point: V(-2.3, 0, 0), normal: V(1, 0, 0), u: V(0, 0, 1), v: V(0, 1, 0), uMin: -2.0, uMax: 0.2, vMin: 0.4, vMax: 2.5 };
  const wallB = { point: V(0, 0, -2.3), normal: V(0, 0, 1), u: V(1, 0, 0), v: V(0, 1, 0), uMin: -2.0, uMax: 2.0, vMin: 1.2, vMax: 2.6 };
  const hz = [
    new Gecko(wallL, [-1.0, 1.6]),
    new Gecko(wallB, [1.2, 2.2]),
    new Web(V(2.05, 2.45, 2.05), V(-1, -0.7, -1), 0.5),
    new Web(V(-2.1, 0.35, -2.1), V(1, 0.3, 1), 0.38),
    new AirCon(V(0.6, 2.35, 2.15), V(0, -0.45, -1)),
    new Zapper(V(-1.85, 1.85, 1.9), { hanging: true }),
  ];
  return {
    b, human, hz,
    spawn: { pos: V(1.4, 1.8, 1.4), yaw: 0.6 },
    exit: { pos: V(2.27, 1.4, -0.6), normal: V(-1, 0, 0) },
    ambientLight: 0.22,
    attract: { pos: V(0.9, 1.4, -0.3), look: V(0, 0.9, -1.4) },
  };
}

export const STAGE_BUILDERS = [bedroom, living, study, ...MORE_STAGES];

// 惡搞換臉: first human is 人類1 (or the boss on the boss stage), second is 人類2
export function applyStageFaces(s, index) {
  (s.humans || []).forEach((h, i) => h.applyFace(Faces.get(i === 0 ? (index === 5 ? 'boss' : 'h1') : 'h2')));
}

export function buildStage(game, index) {
  const s = STAGE_BUILDERS[index](game);
  const b = s.b;
  game.scene.add(b.group);
  for (const h of s.hz) {
    game.hazards.add(h);
    if (h.lightSource || h.lightSrc) b.lightSources.push(h.lightSrc || h.lightSource);
  }
  s.exitMesh = b.exitPortal(s.exit.pos, s.exit.normal);
  s.humans = s.humans || [s.human];
  applyStageFaces(s, index);
  s.group = b.group;
  s.colliders = b.colliders;
  s.heightfields = b.heightfields;
  s.bounds = b.bounds;
  s.lightSources = b.lightSources;
  s.updaters = b.updaters;
  // mark static meshes for thermal view
  b.group.traverse((m) => { if (m.isMesh && m.userData.heat == null) m.userData.heat = 0; });
  return s;
}
