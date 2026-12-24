// Stages 4-8: active hunters, predators and bosses.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Builder } from './stages.js';
import { Tex } from './textures.js';
import { Human } from './human.js';
import { Fan, Zapper } from './hazards.js';
import { Flyer, Frog, JumpingSpider, FlyPaper, RangeHood, Flame, Fogger } from './creatures.js';
import { canvasTex, fbm, hash2, rand } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });

// ---------------------------------------------------------------- textures
const texCache = {};
const grassTex = () => texCache.grass || (texCache.grass = canvasTex(512, 512, (g, w, h) => {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, n = fbm(x * 0.02, y * 0.02, 4), b = hash2(x, y);
    d[i] = 40 + n * 40 + b * 20; d[i + 1] = 80 + n * 70 + b * 30; d[i + 2] = 30 + n * 20; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = 'rgba(150,200,90,0.35)';
  for (let k = 0; k < 900; k++) { const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(-3, 3), y - rand(4, 10)); g.stroke(); }
}, { repeat: [6, 6] }));
const tileTex = (a, b) => texCache['t' + a + b] || (texCache['t' + a + b] = canvasTex(256, 256, (g, w, h) => {
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = (x + y) % 2 ? a : b; g.fillRect(x * 64, y * 64, 64, 64);
  }
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
}, { repeat: [6, 6] }));
const concreteTex = () => texCache.conc || (texCache.conc = canvasTex(512, 512, (g, w, h) => {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, n = fbm(x * 0.01, y * 0.01, 5) * 0.6 + hash2(x, y) * 0.15;
    const v = 90 + n * 70; d[i] = v; d[i + 1] = v * 0.98; d[i + 2] = v * 0.95; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}, { repeat: [3, 3] }));
const skyTex = (kind) => texCache['sky' + kind] || (texCache['sky' + kind] = canvasTex(1024, 512, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  if (kind === 'sunset') { gr.addColorStop(0, '#2a3a78'); gr.addColorStop(0.45, '#c8607a'); gr.addColorStop(0.62, '#ffb060'); gr.addColorStop(1, '#3a2a30'); }
  else { gr.addColorStop(0, '#03061a'); gr.addColorStop(0.55, '#101a40'); gr.addColorStop(0.7, '#1a2448'); gr.addColorStop(1, '#05060c'); }
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  if (kind !== 'sunset') {
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,255,255,${rand(0.2, 1)})`; const s = Math.random() < 0.05 ? 2 : 1; g.fillRect(rand(0, w), rand(0, h * 0.62), s, s); }
    g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(w * 0.7, h * 0.2, 14, 0, Math.PI * 2); g.fill();
  } else {
    g.fillStyle = 'rgba(255,240,200,0.9)'; g.beginPath(); g.arc(w * 0.3, h * 0.6, 30, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,200,180,0.25)'; for (let i = 0; i < 8; i++) { g.beginPath(); g.ellipse(rand(0, w), rand(h * 0.2, h * 0.5), rand(60, 140), rand(6, 14), 0, 0, Math.PI * 2); g.fill(); }
  }
  // tree line silhouette
  g.fillStyle = '#05080a';
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += 8) g.lineTo(x, h * 0.66 - fbm(x * 0.01, 3) * 60 - Math.abs(Math.sin(x * 0.05)) * 12);
  g.lineTo(w, h); g.fill();
}, { repeat: [1, 1] }));

// ---------------------------------------------------------------- outdoor helpers
function outdoor(b, { sky = 'night', ground = grassTex() } = {}) {
  const [w, , d] = b.size;
  const gm = std(0xffffff, { map: ground, roughness: 0.95 });
  const gnd = b.mesh(new THREE.PlaneGeometry(w + 30, d + 30), gm, V(0, 0, 0), { rot: [-Math.PI / 2, 0, 0], shadow: false });
  gnd.receiveShadow = true;
  ground.repeat.set((w + 30) / 1.5, (d + 30) / 1.5);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(18, 32, 16), new THREE.MeshBasicMaterial({ map: skyTex(sky), side: THREE.BackSide, fog: false }));
  dome.position.y = -2; b.group.add(dome);
}
function pine(b, x, z, s = 1) {
  b.cyl(0.06 * s, 0.09 * s, 0.8 * s, std(0x4a3020), V(x, 0.4 * s, z), { collide: true, seg: 8 });
  const m = std(0x1f4a2a, { roughness: 0.9 });
  for (let i = 0; i < 3; i++) b.mesh(new THREE.ConeGeometry((0.7 - i * 0.18) * s, 0.9 * s, 10), m, V(x, (0.9 + i * 0.5) * s, z));
  b.colliders.push(new THREE.Box3(V(x - 0.4 * s, 0.6 * s, z - 0.4 * s), V(x + 0.4 * s, 2.1 * s, z + 0.4 * s)));
}
function treeRing(b, R, n, skip = []) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.1, 0.1);
    if (skip.some(([a0, a1]) => a > a0 && a < a1)) continue;
    pine(b, Math.cos(a) * R, Math.sin(a) * R, rand(1.1, 1.6));
  }
}
function pond(b, x, z, r) {
  b.mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshStandardMaterial({ color: 0x0a1a24, roughness: 0.12, metalness: 0.1, envMapIntensity: 0.12 }), V(x, 0.01, z), { rot: [-Math.PI / 2, 0, 0], shadow: false });
  const stone = std(0x6a6a66, { roughness: 0.9 });
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; b.mesh(new THREE.SphereGeometry(rand(0.06, 0.11), 8, 6), stone, V(x + Math.cos(a) * r, 0.03, z + Math.sin(a) * r)); }
  for (let i = 0; i < 4; i++) { const a = rand(0, 6.28), rr = rand(0, r * 0.7); b.mesh(new THREE.CircleGeometry(0.07, 12), std(0x3f7a30), V(x + Math.cos(a) * rr, 0.015, z + Math.sin(a) * rr), { rot: [-Math.PI / 2, 0, 0], shadow: false }); }
}
function campChair(b, x, z, rotY) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; b.group.add(g);
  const fab = std(0x2a5a8a, { side: THREE.DoubleSide }), metal = std(0x333333, { metalness: 0.7 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.03, 0.48), fab); seat.position.y = 0.44; g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.55, 0.03), fab); back.position.set(0, 0.72, -0.25); back.rotation.x = -0.2; g.add(back);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.42), metal); arm.position.set(sx * 0.29, 0.6, 0); g.add(arm);
    for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 6), metal); l.position.set(sx * 0.27, 0.3, sz * 0.2); g.add(l); }
  }
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  g.updateMatrixWorld(true);
  b.colliders.push(new THREE.Box3().setFromObject(seat).expandByVector(V(0, 0.02, 0)));
}
function sitPose(human, x, y, z, rotY, lean, hands, feet, poles) {
  human.root.position.set(x, y, z);
  human.root.rotation.set(lean, rotY, 0, 'YXZ');
  human.root.updateMatrixWorld(true);
  const W2L = (p) => human.root.worldToLocal(V(...p)).toArray();
  human.setPose({
    pos: V(x, y, z), rotX: lean, rotY, spineX: 0.1, headRot: [0.1, 0, 0],
    hands: { L: W2L(hands[0]), R: W2L(hands[1]) }, feet: { L: W2L(feet[0]), R: W2L(feet[1]) },
    poles: poles || { L: [1, -0.3, -0.4], R: [-1, -0.3, -0.4], fL: [0.1, 0.3, 1], fR: [-0.1, 0.3, 1] },
  });
}
function lantern(b, pos, color = 0xffb060) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: color, emissiveIntensity: 1.6, transparent: true, opacity: 0.9 });
  const l = b.mesh(new THREE.SphereGeometry(0.09, 14, 10), m, pos, { shadow: false, heat: 0.5 });
  l.scale.y = 1.25;
  b.pointLight(color, 0.7, 3, pos, { src: [1.2, 0.55] });
}

const human = (game, o) => new Human(game, {
  skin: '#f0c8a8', shirt: '#4a6a8a', shorts: '#2a2a2a', hair: 0x1a1210,
  asleep: false, hear: 1.1, see: 1.0, painMul: 1.0, windup: 0.5, decay: 4, slapThr: 40, painTol: 2.6, actionGap: 1.0,
  tools: ['clap'], level: 2, ...o,
});

// ====================================================================== 4 KITCHEN
function kitchen(game) {
  const b = new Builder(game, [5, 2.7, 5]);
  b.room({ wall: Tex.wallpaper('#d8d2c0', '#c8bea8'), floor: tileTex('#d8d4cc', '#8a8478') });
  const cab = std(0x3a5a5a, { roughness: 0.5 }), top = std(0xe8e4dc, { roughness: 0.25, metalness: 0.05 });
  const wood = std(0xffffff, { map: Tex.wood([1, 1]), roughness: 0.5 });
  // counters along back wall
  b.box(4.6, 0.86, 0.6, cab, V(0, 0.43, -2.2));
  b.box(4.7, 0.05, 0.64, top, V(0, 0.885, -2.18), { r: 0.01 });
  b.box(2.2, 0.7, 0.36, cab, V(-1.2, 1.95, -2.32));
  b.box(1.0, 0.7, 0.36, cab, V(1.85, 1.95, -2.32));
  // stove + pan
  b.box(0.7, 0.02, 0.5, std(0x111111, { roughness: 0.2 }), V(0.8, 0.915, -2.18), { collide: false });
  const pan = b.cyl(0.13, 0.11, 0.05, std(0x222222, { metalness: 0.6, roughness: 0.4 }), V(0.95, 0.95, -2.1), { collide: true });
  void pan;
  b.box(0.3, 0.02, 0.03, std(0x222222), V(1.2, 0.97, -2.1), { collide: false });
  // fridge
  b.box(0.75, 1.85, 0.7, std(0xe8eaec, { metalness: 0.3, roughness: 0.3 }), V(-2.1, 0.925, -1.55), { r: 0.03 });
  b.box(0.02, 0.5, 0.03, std(0x999999, { metalness: 0.8 }), V(-1.72, 1.2, -1.3), { collide: false });
  // sink & window over it (window on right wall for exit)
  b.box(0.6, 0.02, 0.4, std(0xb0b4b8, { metalness: 0.8, roughness: 0.2 }), V(-0.8, 0.915, -2.15), { collide: false });
  b.window(2.5, 0.2, 1.5, 1.1, 0.9, { side: 1 });
  // dining table + chairs
  b.box(1.3, 0.04, 0.85, wood, V(0.3, 0.75, 0.6));
  for (const [x, z] of [[-0.25, 0.25], [0.85, 0.25], [-0.25, 0.95], [0.85, 0.95]]) b.cyl(0.025, 0.025, 0.73, std(0x2a2a2a), V(x, 0.365, z), { collide: false });
  for (const [x, z, ry] of [[0.3, 1.35, Math.PI], [0.3, -0.15, 0]]) {
    b.box(0.42, 0.04, 0.42, wood, V(x, 0.45, z));
    b.box(0.42, 0.45, 0.04, wood, V(x, 0.7, z + (ry ? 0.2 : -0.2)));
  }
  b.cyl(0.1, 0.07, 0.1, std(0xd84a3a, { roughness: 0.3 }), V(0.1, 0.82, 0.55), { collide: false }); // bowl
  b.box(0.25, 0.15, 0.12, std(0xf0d070), V(0.6, 0.85, 0.7), { collide: false }); // snack box
  b.plant(V(2.1, 0, 2.1), 1.2);
  b.door(V(-1.0, 0, 2.48), Math.PI);
  // lights
  const hemi = new THREE.HemisphereLight(0x8090a8, 0x302820, 0.65); b.group.add(hemi);
  b.cyl(0.18, 0.06, 0.16, new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd8a0, emissiveIntensity: 0.4, side: THREE.DoubleSide }), V(0.3, 2.0, 0.6), { collide: false });
  b.spot(0xffe0b0, 9, V(0.3, 1.95, 0.6), V(0.3, 0, 0.6), 1.1, { dist: 6 });
  b.lightSources.push({ pos: V(0.3, 1.2, 0.6), radius: 1.6, intensity: 0.7 });
  b.pointLight(0xf0f4ff, 0.6, 2.5, V(-1.2, 1.55, -2.1), { src: [1.2, 0.5] });
  const cook = human(game, {
    skin: '#e8b898', shirt: '#e8e8e0', shorts: '#3a4a6a', hair: 0x2a1a10,
    mobile: true, walkSpeed: 0.55, huntSpeed: 0.85, see: 1.0, hear: 1.15, windup: 0.5, slapThr: 38, painTol: 2.4, actionGap: 0.9, decay: 4,
    tools: ['clap', 'stomp', 'spray'], toolGap: 12, level: 2,
    patrol: [[0.8, -1.55, Math.PI], [-1.35, -1.5, -Math.PI / 2], [1.35, 0.6, -Math.PI / 2], [-0.8, -1.55, Math.PI]],
  });
  b.group.add(cook.root);
  cook.standPose(0.8, -1.55, Math.PI);
  const hz = [
    new RangeHood(V(0.8, 1.6, -2.2)),
    new Flame(V(0.6, 0.92, -2.25), 0.8),
    new FlyPaper(V(-0.7, 2.7, -0.3)), new FlyPaper(V(1.5, 2.7, 1.0)), new FlyPaper(V(0.0, 2.7, 1.9)), new FlyPaper(V(-1.7, 2.7, 1.1)),
    new JumpingSpider({ y: 0.77, x0: -0.25, x1: 0.85, z0: 0.25, z1: 0.95 }),
    new JumpingSpider({ y: 0.91, x0: -1.9, x1: -0.2, z0: -2.4, z1: -2.0 }),
  ];
  return {
    b, human: cook, hz,
    spawn: { pos: V(-1.6, 2.0, 1.9), yaw: -0.7 },
    exit: { pos: V(2.46, 1.5, 0.2), normal: V(-1, 0, 0) },
    ambientLight: 0.32,
    attract: { pos: V(1.8, 1.6, 1.6), look: V(0.2, 0.9, -1.0) },
  };
}

// ====================================================================== 5 CAMPING
function camping(game) {
  const b = new Builder(game, [9, 4, 9]);
  outdoor(b, { sky: 'night' });
  treeRing(b, 6.9, 30);
  pine(b, -3.0, 2.8, 1.4); pine(b, 3.2, -2.6, 1.5);
  // tent
  const tent = b.mesh(new THREE.ConeGeometry(1.0, 1.3, 4, 1, true), std(0xd87a2a, { side: THREE.DoubleSide, roughness: 0.8 }), V(-2.2, 0.65, -2.0), { rot: [0, Math.PI / 4, 0] });
  void tent;
  b.colliders.push(new THREE.Box3(V(-2.85, 0, -2.65), V(-1.55, 0.9, -1.35)));
  b.mesh(new THREE.PlaneGeometry(0.4, 0.7), std(0x3a1a0a, { side: THREE.DoubleSide }), V(-1.82, 0.35, -1.62), { rot: [0, Math.PI / 4, 0], shadow: false });
  // campfire
  const stone = std(0x6a6866, { roughness: 0.9 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.mesh(new THREE.SphereGeometry(0.07, 8, 6), stone, V(Math.cos(a) * 0.32, 0.04, Math.sin(a) * 0.32)); }
  for (let i = 0; i < 4; i++) b.cyl(0.035, 0.035, 0.5, std(0x3a2414), V(0, 0.06, 0), { rot: [Math.PI / 2, (i * Math.PI) / 4, 0.3], collide: false });
  // chairs & cooler
  campChair(b, 0, -1.25, 0);
  campChair(b, 1.3, 0.7, -2.1);
  b.box(0.55, 0.38, 0.35, std(0x2a7ad8, { roughness: 0.4 }), V(1.7, 0.19, -1.6), { r: 0.04 });
  b.box(0.58, 0.04, 0.38, std(0xf0f0f0), V(1.7, 0.4, -1.6), { r: 0.015 });
  pond(b, 2.5, 2.4, 0.9);
  // lights
  const hemi = new THREE.HemisphereLight(0x2a3a6a, 0x0a0a08, 0.5); b.group.add(hemi);
  const moon = new THREE.DirectionalLight(0x8aa0ff, 0.7); moon.position.set(-4, 6, -3); moon.target.position.set(0, 0, 0); b.group.add(moon, moon.target);
  // humans
  const sitter = human(game, { skin: '#e0b090', shirt: '#6a8a3a', shorts: '#3a3020', see: 0.8, windup: 0.52, tools: ['clap'], actionGap: 1.1 });
  b.group.add(sitter.root);
  sitPose(sitter, 0, 0.56, -1.3, 0, -0.25, [[0.27, 0.6, -1.22], [-0.27, 0.6, -1.22]], [[0.14, 0.09, -0.85], [-0.16, 0.09, -0.82]], { L: [1, -0.4, 0], R: [-1, -0.4, 0], fL: [0.1, 0.3, 1], fR: [-0.1, 0.3, 1] });
  const walker = human(game, {
    skin: '#f2cdb0', shirt: '#b83a4a', shorts: '#4a4a5a', hair: 0x5a3a20,
    mobile: true, walkSpeed: 0.5, huntSpeed: 0.95, see: 0.9, hear: 1.2, windup: 0.48, actionGap: 0.8, slapThr: 36, painTol: 2.3,
    tools: ['clap', 'stomp', 'spray'], toolGap: 12, level: 2,
    patrol: [[-1.2, -1.2, 0.8], [1.3, -1.2, -0.3], [0.9, 1.6, Math.PI * 0.9], [-1.4, 0.8, 1.9]],
  });
  b.group.add(walker.root);
  walker.standPose(-1.2, -1.2, 0.8);
  const bug = new Zapper(V(-1.6, 1.45, 1.7), { hanging: true });
  b.cyl(0.02, 0.02, 2.4, std(0x3a2a1a), V(-1.6, 1.2, 1.88), { collide: true, seg: 6 });
  const hz = [
    new Flame(V(0, 0.02, 0), 2.2, { smoke: true }),
    bug,
    new Flyer('bat', V(-1.8, 2.8, 1.2)), new Flyer('bat', V(2.0, 3.0, -1.4)),
    new Frog(V(1.6, 0.0, 1.8), [1.0, 3.8, 0.9, 3.8]), new Frog(V(3.2, 0.0, 1.6), [1.0, 3.8, 0.9, 3.8]), new Frog(V(2.2, 0.0, 3.3), [1.0, 3.8, 0.9, 3.8]),
  ];
  return {
    b, human: sitter, humans: [sitter, walker], hz,
    spawn: { pos: V(3.3, 2.4, 3.3), yaw: 0.785 },
    exit: { pos: V(0, 3.55, -4.3), normal: V(0, 0, 1) },
    ambientLight: 0.15,
    attract: { pos: V(2.2, 1.5, 1.6), look: V(0, 0.6, -0.6) },
    fog: 0.06,
  };
}

// ====================================================================== 6 BOSS: the mosquito hunter
function bossHunter(game) {
  const b = new Builder(game, [6, 3, 6]);
  b.room({ wall: Tex.wallpaper('#5a4a44', '#6a5a52'), floor: concreteTex(), ceil: 0x8a8a88 });
  const wood = std(0xffffff, { map: Tex.wood([1, 1]), roughness: 0.6 }), metal = std(0x5a5e62, { metalness: 0.7, roughness: 0.4 });
  b.box(2.2, 0.9, 0.6, wood, V(0.2, 0.45, -2.65));
  b.box(0.1, 0.8, 0.5, metal, V(-0.6, 1.3, -2.75), { collide: false });
  b.shelf(V(-2.82, 0, 0.5), Math.PI / 2, 1.2, 2.2);
  for (let i = 0; i < 3; i++) b.cyl(0.32, 0.32, 0.22, std(0x151515, { roughness: 0.9 }), V(2.3, 0.11 + i * 0.22, 2.3), { seg: 24 });
  b.box(1.0, 0.5, 0.6, std(0x8a2a2a), V(-2.2, 0.25, -2.2), { r: 0.04 });
  b.box(1.0, 0.5, 0.6, std(0x2a4a8a), V(-2.2, 0.75, -2.3), { r: 0.04 });
  b.door(V(1.5, 0, 2.98), Math.PI);
  // big warning poster
  b.painting(V(1.3, 1.6, -2.99), 0, 1, 0.7, 0.9);
  // lights: harsh work lamp
  const hemi = new THREE.HemisphereLight(0x6a7088, 0x201814, 0.5); b.group.add(hemi);
  b.cyl(0.3, 0.3, 0.05, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef4ff, emissiveIntensity: 1.2 }), V(0, 2.97, 0), { collide: false, shadow: false });
  b.spot(0xe8f0ff, 14, V(0, 2.9, 0), V(0, 0, 0), 1.2, { dist: 7, penumbra: 0.4 });
  b.lightSources.push({ pos: V(0, 1.2, 0), radius: 2.4, intensity: 0.6 });
  const boss = human(game, {
    skin: '#d8a078', shirt: '#2f4a2a', shorts: '#5a5a3a', hair: 0x0a0806,
    mobile: true, hunter: true, senseR: 3.2, walkSpeed: 0.7, huntSpeed: 0.88, see: 1.4, hear: 1.6, windup: 0.42, decay: 1.5,
    slapThr: 25, painTol: 1.5, actionGap: 0.45, tools: ['racket', 'spray', 'clap', 'stomp'], racketDur: 3.5, toolGap: 5, tired: 3.2, level: 3,
    patrol: [[0, 0, 0], [1.5, -1.2, 2], [-1.5, 1.2, -1]],
  });
  b.group.add(boss.root);
  boss.standPose(0, 0.2, Math.PI);
  boss.alert = 60;
  // the boss is bigger
  boss.root.scale.setScalar(1.08);
  const fogger = new Fogger(V(2.3, 0, -2.3), b.bounds, 0.95);
  const head = new THREE.SpotLight(0xfff8e0, 0, 6, 0.4, 0.5, 1.5);
  boss.b.head.add(head); head.position.set(0, 0.2, 0.1);
  const tgt = new THREE.Object3D(); tgt.position.set(0, 0.1, 2); boss.b.head.add(tgt); head.target = tgt;
  const headSrc = { pos: V(), radius: 0, intensity: 0 };
  b.lightSources.push(headSrc);
  b.updaters.push(() => {
    if (head.intensity > 0) { tgt.getWorldPosition(headSrc.pos); headSrc.pos.lerp(boss.headPos(V()), 0.5); }
  });
  const hz = [new Zapper(V(2.5, 0, -0.6)), new Fan(V(-2.3, 0, 2.2), Math.PI * 0.75, { height: 1.1, sweep: 0.9 }), fogger];
  return {
    b, human: boss, hz,
    spawn: { pos: V(2.2, 2.3, 2.2), yaw: 0.785 },
    exit: { pos: V(0, 2.88, -1.5), normal: V(0, -1, 0) },
    ambientLight: 0.3,
    attract: { pos: V(2.0, 1.6, 1.8), look: V(0, 1.0, 0) },
    boss: { name: '滅蚊達人 爸爸', sub: '他帶著電蚊拍追著你跑！' },
    onPhase(n, g) {
      if (n === 2) {
        Object.assign(boss.o, { huntSpeed: 1.1, windup: 0.38, toolGap: 4.2, racketDur: 4, actionGap: 0.4, tired: 2.7 });
        head.intensity = 18; headSrc.radius = 1.8; headSrc.intensity = 0.9;
        g.ui.bigText('爸爸戴上頭燈了！', 'death');
      }
      if (n === 3) {
        Object.assign(boss.o, { huntSpeed: 1.2, windup: 0.35, racketDur: 4.5, toolGap: 3.6, tired: 2.3 });
        fogger.start();
        g.ui.bigText('殺蟲煙霧彈！地面危險！', 'death');
      }
    },
  };
}

// ====================================================================== 7 GARDEN AT DUSK
function garden(game) {
  const b = new Builder(game, [9, 4, 9]);
  outdoor(b, { sky: 'sunset' });
  const hedge = std(0x2a5a2a, { roughness: 0.95 });
  for (const [x, z, w, d] of [[0, -4.2, 8.6, 0.5], [0, 4.2, 8.6, 0.5], [-4.2, 0, 0.5, 8.6], [4.2, -2.4, 0.5, 3.8], [4.2, 2.4, 0.5, 3.8]]) b.box(w, 1.1, d, hedge, V(x, 0.55, z), { r: 0.15 });
  pine(b, -3.4, -3.3, 1.6); pine(b, 3.4, -3.5, 1.3);
  // flower beds
  const cols = [0xe84a6a, 0xf0d040, 0xffffff, 0xb070e0, 0xff8a30];
  for (const [cx, cz] of [[-2.4, 1.6], [-2.6, -1.0], [2.2, -2.6]]) {
    b.box(1.4, 0.15, 0.7, std(0x5a3a22), V(cx, 0.075, cz), { r: 0.03 });
    for (let i = 0; i < 24; i++) {
      const x = cx + rand(-0.6, 0.6), z = cz + rand(-0.3, 0.3), h = rand(0.15, 0.4);
      b.cyl(0.004, 0.004, h, std(0x3a7a2a), V(x, 0.15 + h / 2, z), { collide: false, shadow: false, seg: 4 });
      b.mesh(new THREE.SphereGeometry(rand(0.025, 0.045), 8, 6), std(cols[i % cols.length]), V(x, 0.15 + h, z), { shadow: false });
    }
  }
  // bench + picnic table
  const wood = std(0xffffff, { map: Tex.wood([1, 1]), roughness: 0.6 });
  b.box(1.4, 0.05, 0.42, wood, V(-1.3, 0.45, -2.3));
  b.box(1.4, 0.4, 0.05, wood, V(-1.3, 0.72, -2.5), { rot: [-0.15, 0, 0] });
  b.box(1.5, 0.05, 0.8, wood, V(1.4, 0.74, 0.6));
  for (const sx of [-1, 1]) b.box(0.06, 0.72, 0.7, wood, V(1.4 + sx * 0.6, 0.36, 0.6), { collide: false });
  b.cyl(0.12, 0.1, 0.12, std(0xe0e0e0), V(1.2, 0.83, 0.5), { collide: false });
  pond(b, -1.6, 2.4, 0.85);
  // sprinkler hose / watering can props
  b.cyl(0.08, 0.09, 0.2, std(0x2a8a4a, { metalness: 0.3 }), V(0.3, 0.1, -1.8), { collide: true });
  // lights: low sun
  const hemi = new THREE.HemisphereLight(0xffb8a0, 0x2a3020, 0.7); b.group.add(hemi);
  const sun = new THREE.DirectionalLight(0xffa860, 2.2); sun.position.set(-6, 3, 4); sun.target.position.set(0, 0, 0);
  b.group.add(sun, sun.target); b.shadowLight(sun);
  const reader = human(game, { skin: '#f4d0b4', shirt: '#e8c040', shorts: '#4a6a8a', hair: 0x8a5a2a, see: 1.1, windup: 0.45, tools: ['clap'], actionGap: 0.9, painTol: 2.2 });
  b.group.add(reader.root);
  sitPose(reader, -1.3, 0.57, -2.28, 0, -0.18, [[-1.12, 0.78, -1.95], [-1.48, 0.78, -1.95]], [[-1.15, 0.09, -1.82], [-1.47, 0.09, -1.8]], { L: [1, -0.6, -0.2], R: [-1, -0.6, -0.2], fL: [0.1, 0.3, 1], fR: [-0.1, 0.3, 1] });
  const book = b.box(0.22, 0.02, 0.16, std(0x3a6ab0), V(-1.3, 0.82, -1.92), { collide: false, r: 0.005 });
  void book;
  const gardener = human(game, {
    skin: '#d8a888', shirt: '#7a9a5a', shorts: '#5a4a3a', hair: 0x3a3a3a,
    mobile: true, walkSpeed: 0.6, huntSpeed: 1.05, see: 1.2, hear: 1.2, windup: 0.44, actionGap: 0.7, slapThr: 34, painTol: 2.1, decay: 3,
    tools: ['clap', 'stomp', 'spray'], toolGap: 10, level: 3,
    patrol: [[-2.4, 0.9, Math.PI], [-1.8, -0.4, -Math.PI / 2], [2.2, -1.8, Math.PI], [2.4, 1.6, 0], [0, 2.8, Math.PI]],
  });
  b.group.add(gardener.root);
  gardener.standPose(0, 0.5, 0);
  const hz = [
    new Flyer('dragonfly', V(-2.0, 1.6, 0.5)), new Flyer('dragonfly', V(2.0, 1.8, -1.0), { colors: { body: 0x8a2a1a, tail: 0xd83a20, eye: 0xff6040 } }),
    new Flyer('dragonfly', V(0.5, 2.2, 2.4), { colors: { body: 0x2a3a8a, tail: 0x3a6ae0, eye: 0x60c0ff } }),
    new Frog(V(-0.9, 0, 2.0), [-2.8, -0.4, 1.3, 3.6]), new Frog(V(-2.3, 0, 3.1), [-2.8, -0.4, 1.3, 3.6]),
    new JumpingSpider({ y: 0.77, x0: 0.75, x1: 2.05, z0: 0.25, z1: 0.95 }),
  ];
  return {
    b, human: gardener, humans: [gardener, reader], hz,
    spawn: { pos: V(3.4, 2.4, 3.2), yaw: 0.8 },
    exit: { pos: V(4.25, 1.6, 0), normal: V(-1, 0, 0) },
    ambientLight: 0.5,
    attract: { pos: V(2.6, 1.6, 2.4), look: V(-0.5, 0.7, -0.5) },
    fog: 0.04,
  };
}

// ====================================================================== 8 FINAL BOSS: dragonfly queen
function queenCourt(game) {
  const b = new Builder(game, [10, 5, 10]);
  outdoor(b, { sky: 'night' });
  treeRing(b, 7.4, 32);
  // stone floor patio
  b.mesh(new THREE.CircleGeometry(2.4, 40), std(0xffffff, { map: concreteTex(), roughness: 0.8 }), V(0, 0.006, 0), { rot: [-Math.PI / 2, 0, 0], shadow: false }).receiveShadow = true;
  // hammock posts and fabric
  const postM = std(0x4a3020);
  for (const sx of [-1, 1]) b.cyl(0.07, 0.08, 1.8, postM, V(sx * 1.5, 0.9, 0), { seg: 10 });
  const hx0 = -1.4, hx1 = 1.4, hz0 = -0.38, hz1 = 0.38;
  const hy = (x, z) => 1.3 - 0.42 * (1 - (x / 1.4) ** 2) - 0.08 * (1 - (z / 0.38) ** 2);
  const geo = new THREE.PlaneGeometry(hx1 - hx0, hz1 - hz0, 30, 8); geo.rotateX(-Math.PI / 2);
  const pa = geo.attributes.position;
  for (let i = 0; i < pa.count; i++) pa.setY(i, hy(pa.getX(i), pa.getZ(i)));
  geo.computeVertexNormals();
  b.mesh(geo, std(0xffffff, { map: Tex.fabric('#c84a3a', '#e8c040', [4, 1]), side: THREE.DoubleSide, roughness: 1 }), V(), { heat: 0.4 });
  b.heightfields.push({ x0: hx0, x1: hx1, z0: hz0, z1: hz1, heightAt: (x, z) => hy(x, z) });
  for (const sx of [-1, 1]) b.cyl(0.004, 0.004, 0.3, std(0xeeeeee), V(sx * 1.45, 1.3, 0), { rot: [0, 0, Math.PI / 2], collide: false });
  // koi pond, stone lanterns, paper lanterns
  pond(b, 2.8, -2.4, 1.0);
  const stone = std(0x8a8a84, { roughness: 0.9 });
  for (const [x, z] of [[-2.6, -2.2], [-2.8, 2.4], [2.6, 2.6]]) {
    b.box(0.25, 0.6, 0.25, stone, V(x, 0.3, z));
    b.box(0.42, 0.08, 0.42, stone, V(x, 0.82, z));
    const lm = new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0xffa040, emissiveIntensity: 1.5 });
    b.box(0.2, 0.16, 0.2, lm, V(x, 0.68, z), { collide: false });
    b.pointLight(0xffa050, 0.6, 2.5, V(x, 0.7, z), { src: [1.0, 0.5] });
  }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; lantern(b, V(Math.cos(a) * 3.2, 2.6 + Math.sin(i) * 0.2, Math.sin(a) * 3.2), i % 2 ? 0xff6040 : 0xffb050); }
  const hemi = new THREE.HemisphereLight(0x2a3a70, 0x0a0806, 0.55); b.group.add(hemi);
  const moon = new THREE.DirectionalLight(0x9ab0ff, 1.1); moon.position.set(-5, 7, 3); moon.target.position.set(0, 0, 0);
  b.group.add(moon, moon.target); b.shadowLight(moon);
  // sleeper in hammock
  const sleeper = human(game, {
    skin: '#f0c8a8', shirt: '#f0f0f0', shorts: '#3a5a8a', hair: 0x1a1210,
    asleep: true, hear: 1.2, see: 0.9, painMul: 1.0, windup: 0.55, decay: 4, slapThr: 48, painTol: 3.2, actionGap: 1.0, tools: ['clap'], level: 3,
  });
  b.group.add(sleeper.root);
  sleeper.root.position.set(0.12, 1.0, 0);
  sleeper.root.rotation.set(-Math.PI / 2, Math.PI / 2, 0, 'YXZ');
  sleeper.setPose({
    pos: V(0.12, 1.0, 0), rotX: -Math.PI / 2, rotY: Math.PI / 2, headRot: [0.35, 0, 0], footX: 0.8,
    hands: { L: [0.08, 0.2, 0.16], R: [-0.1, 0.12, 0.17] },
    feet: { L: [0.12, -0.85, 0.03], R: [-0.12, -0.85, 0.03] },
    poles: { L: [1, -0.2, -0.3], R: [-1, -0.2, -0.3], fL: [0, 0, 1], fR: [0, 0, 1] },
  });
  const queen = new Flyer('queen', V(0, 2.4, 0));
  const hz = [queen];
  return {
    b, human: sleeper, hz,
    spawn: { pos: V(3.6, 3.0, 3.6), yaw: 0.785 },
    exit: { pos: V(0, 4.6, 0), normal: V(0, -1, 0) },
    ambientLight: 0.2,
    attract: { pos: V(2.4, 1.8, 2.0), look: V(0, 1.1, 0) },
    fog: 0.05,
    boss: { name: '蜻蜓女王 媽媽', sub: '女王會鎖定你、不斷俯衝獵殺！' },
    onPhase(n, g) {
      if (n === 2) {
        queen.speedMul = 1.15;
        for (const p of [V(-2.5, 2.0, 1.5), V(2.5, 2.2, -1.5)]) g.hazards.add(new Flyer('dragonfly', p, { detect: 6, chaseTime: 12 }));
        g.ui.bigText('女王召喚了護衛蜻蜓！', 'death');
      }
      if (n === 3) {
        queen.speedMul = 1.35;
        sleeper.awakeTimer = 9999; sleeper.alert = 70;
        g.ui.bigText('人類被吵醒了！女王狂暴化！', 'death');
      }
    },
  };
}

export const MORE_STAGES = [kitchen, camping, bossHunter, garden, queenCourt];
