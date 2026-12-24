import * as THREE from 'three';

// "惡搞換臉": photos of the player's own faces mapped onto humans / the mosquito.
// Everything stays on this device (localStorage); nothing is uploaded.
const KEY = 'mosq_faces_v1';
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';

export const SLOTS = [
  { id: 'mosquito', name: '蚊子', desc: '你操控的蚊子' },
  { id: 'h1', name: '人類 1', desc: '每一關的主角' },
  { id: 'h2', name: '人類 2', desc: '有兩個人的關卡' },
  { id: 'boss', name: '魔王', desc: '魔王關的阿傑' },
  { id: 'queen', name: '女王', desc: '蜻蜓女王' },
];

// Face layout in human head space (metres). The crop maps x∈[-W,W], y∈[Y0,Y1];
// eye line at EY and mouth at MY so features land where the head's features were.
export const FACE = { W: 0.085, Y0: -0.012, Y1: 0.188, EY: 0.127, MY: 0.056 };
export const CROP_W = 384;
export const CROP_H = Math.round(CROP_W * (FACE.Y1 - FACE.Y0) / (2 * FACE.W));

const texCache = new Map();

export const Faces = {
  data: { faces: [], assign: {} },
  tex: new Map(), // face id -> THREE.Texture
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d && Array.isArray(d.faces)) this.data = { faces: d.faces, assign: d.assign || {} };
    } catch {}
    return Promise.all(this.data.faces.map((f) => this.makeTex(f)));
  },
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); return true; } catch { return false; }
  },
  async makeTex(f) {
    const img = await loadImage(f.url);
    const c = document.createElement('canvas');
    c.width = CROP_W; c.height = CROP_H;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, CROP_W, CROP_H);
    applyMask(g);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    this.tex.set(f.id, t);
    return t;
  },
  face(id) { return this.data.faces.find((f) => f.id === id); },
  get(slot) {
    let id = this.data.assign[slot];
    if (!id && slot === 'boss') id = this.data.assign.h1;
    const f = id && this.face(id);
    if (!f || !this.tex.get(id)) return null;
    return { id, tex: this.tex.get(id), skin: f.skin };
  },
  async add(face) {
    this.data.faces.push(face);
    await this.makeTex(face);
    if (!this.save()) { this.remove(face.id); throw new Error('storage'); }
  },
  async update(id, url, skin) {
    const f = this.face(id); if (!f) return;
    f.url = url; f.skin = skin;
    await this.makeTex(f);
    this.save();
  },
  remove(id) {
    this.data.faces = this.data.faces.filter((f) => f.id !== id);
    for (const k in this.data.assign) if (this.data.assign[k] === id) delete this.data.assign[k];
    this.tex.get(id)?.dispose(); this.tex.delete(id);
    this.save();
  },
  clear() { for (const f of [...this.data.faces]) this.remove(f.id); this.data.assign = {}; this.save(); },
  setSlot(slot, id) {
    if (this.data.assign[slot] === id) delete this.data.assign[slot];
    else this.data.assign[slot] = id;
    this.save();
  },
};

function loadImage(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

// Soft oval: feathered so the photo blends into the skin around it.
function applyMask(g) {
  const k = CROP_W / (2 * FACE.W);
  const em = FACE.EY - FACE.MY;
  const top = FACE.EY + em * 0.75, bot = FACE.MY - em * 0.88;
  const cy = (FACE.Y1 - (top + bot) / 2) * k;
  const ry = ((top - bot) / 2) * k;
  const rx = em * 0.93 * k;
  g.save();
  g.globalCompositeOperation = 'destination-in';
  g.translate(CROP_W / 2, cy);
  g.scale(rx / ry, 1);
  const grad = g.createRadialGradient(0, 0, ry * 0.7, 0, 0, ry);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.8, 'rgba(0,0,0,0.25)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(-ry * 2, -ry * 2, ry * 4, ry * 4);
  g.restore();
}

// --- crop a face out of a photo. face = { cx, cy, s, a } in image pixels:
// (cx,cy) midpoint of eyes and mouth, s eye-to-mouth distance, a head tilt (radians).
export function cropFace(img, face) {
  const c = document.createElement('canvas');
  c.width = CROP_W; c.height = CROP_H;
  const g = c.getContext('2d');
  const k = CROP_W / (2 * FACE.W);
  const em = FACE.EY - FACE.MY;
  const sc = (em * k) / face.s;
  const midY = (FACE.Y1 - (FACE.EY + FACE.MY) / 2) * k;
  g.fillStyle = '#000'; g.fillRect(0, 0, CROP_W, CROP_H);
  g.translate(CROP_W / 2, midY);
  g.scale(sc, sc);
  g.rotate(-face.a);
  g.translate(-face.cx, -face.cy);
  g.drawImage(img, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  // skin tone from cheeks + forehead
  const px = (y, x) => g.getImageData(Math.round(CROP_W / 2 + x * k), Math.round((FACE.Y1 - y) * k), 6, 6).data;
  let r = 0, gg = 0, b = 0, n = 0;
  for (const [y, x] of [[FACE.MY + em * 0.45, -em * 0.62], [FACE.MY + em * 0.45, em * 0.62], [FACE.EY + em * 0.55, 0], [FACE.MY + em * 0.3, -em * 0.45], [FACE.MY + em * 0.3, em * 0.45]]) {
    const d = px(y, x);
    for (let i = 0; i < d.length; i += 4) {
      const l = d[i] + d[i + 1] + d[i + 2];
      if (l < 120 || l > 735) continue; // skip shadows / glare
      r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
    }
  }
  let skin = '#e8bfa0';
  if (n > 10) {
    const col = new THREE.Color(r / n / 255, gg / n / 255, b / n / 255);
    const hsl = {}; col.getHSL(hsl);
    col.setHSL(hsl.h, Math.min(0.55, hsl.s), Math.min(0.82, Math.max(0.45, hsl.l * 1.05)));
    skin = '#' + col.getHexString();
  }
  return { url: c.toDataURL('image/jpeg', 0.9), skin, canvas: c };
}

// --- face detection (MediaPipe, runs locally in the browser)
let detectorP = null;
function getDetector() {
  return (detectorP ||= (async () => {
    const { FilesetResolver, FaceDetector } = await import(`${MP}/vision_bundle.mjs`);
    const fs = await FilesetResolver.forVisionTasks(`${MP}/wasm`);
    return FaceDetector.createFromOptions(fs, {
      baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite', delegate: 'CPU' },
      runningMode: 'IMAGE', minDetectionConfidence: 0.5,
    });
  })().catch((e) => { detectorP = null; throw e; }));
}

// The short-range model looks at a 128px input, so scan the photo whole and in overlapping tiles.
export async function detectFaces(img) {
  const det = await getDetector();
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const found = [];
  const tile = document.createElement('canvas');
  const run = (x0, y0, tw, th) => {
    const side = Math.max(tw, th);
    const scale = Math.min(1, 640 / side);
    tile.width = Math.round(tw * scale); tile.height = Math.round(th * scale);
    const g = tile.getContext('2d');
    g.drawImage(img, x0, y0, tw, th, 0, 0, tile.width, tile.height);
    const r = det.detect(tile);
    for (const d of r.detections || []) {
      const kp = d.keypoints || [];
      if (kp.length < 4) continue;
      const P = (i) => ({ x: x0 + kp[i].x * tw, y: y0 + kp[i].y * th });
      const e1 = P(0), e2 = P(1), m = P(3);
      const E = { x: (e1.x + e2.x) / 2, y: (e1.y + e2.y) / 2 };
      const dx = m.x - E.x, dy = m.y - E.y;
      const s = Math.hypot(dx, dy);
      if (s < 8) continue;
      // tilt from the eye line (more stable than eye→mouth)
      let ex = e2.x - e1.x, ey = e2.y - e1.y;
      if (ex < 0) { ex = -ex; ey = -ey; }
      found.push({ cx: (E.x + m.x) / 2, cy: (E.y + m.y) / 2, s, a: Math.atan2(ey, ex), score: d.categories?.[0]?.score ?? 0.5, eyeR: Math.hypot(ex, ey) / s });
    }
  };
  run(0, 0, W, H);
  for (const n of [2, 3]) {
    const tw = W / n * 1.5, th = H / n * 1.5;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x0 = Math.max(0, Math.min(W - tw, (W / n) * i - (tw - W / n) / 2));
      const y0 = Math.max(0, Math.min(H - th, (H / n) * j - (th - H / n) / 2));
      run(x0, y0, Math.min(tw, W), Math.min(th, H));
    }
  }
  // merge duplicates: keep the highest-scoring, average nearby hits
  found.sort((a, b) => b.score - a.score);
  const out = [];
  for (const f of found) {
    const o = out.find((q) => Math.hypot(q.cx - f.cx, q.cy - f.cy) < Math.max(q.s, f.s) * 1.2);
    if (o) { o.n++; o.cx += (f.cx - o.cx) / o.n; o.cy += (f.cy - o.cy) / o.n; o.s += (f.s - o.s) / o.n; }
    else out.push({ ...f, n: 1 });
  }
  return out.filter((f) => (f.score >= 0.75 || (f.n >= 3 && f.score >= 0.6)) && f.eyeR > 0.4).sort((a, b) => a.cx - b.cx).map(({ cx, cy, s, a }) => ({ cx, cy, s, a }));
}

// --- a mesh that hugs the front of a head made of ellipsoids
// ells: [{ c:[x,y,z], r:[rx,ry,rz] }] in the head's local space; dir = +1 face toward +Z, -1 toward -Z.
export function buildFaceMask(tex, { ells, W, Y0, Y1, dir = 1, off = 0.0015, nx = 40, ny = 46 }) {
  const pos = [], uv = [], ok = [];
  for (let j = 0; j <= ny; j++) {
    const y = Y0 + (Y1 - Y0) * (j / ny);
    for (let i = 0; i <= nx; i++) {
      const x = -W + 2 * W * (i / nx);
      let f = -Infinity;
      for (const e of ells) {
        const dx = (x - e.c[0]) / e.r[0], dy = (y - e.c[1]) / e.r[1];
        const q = 1 - dx * dx - dy * dy;
        if (q > 0.002) f = Math.max(f, e.c[2] * dir + e.r[2] * Math.sqrt(q));
      }
      ok.push(f > -Infinity);
      pos.push(x, y, dir * ((f > -Infinity ? f : 0) + off));
      uv.push(dir > 0 ? (x + W) / (2 * W) : (W - x) / (2 * W), (y - Y0) / (Y1 - Y0));
    }
  }
  const idx = [];
  const at = (i, j) => j * (nx + 1) + i;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    if (!(ok[a] && ok[b] && ok[c] && ok[d])) continue;
    if (dir > 0) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, alphaTest: 0.02, roughness: 0.62, metalness: 0,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const m = new THREE.Mesh(geo, mat);
  m.userData.faceMask = true;
  m.userData.heat = 1;
  m.castShadow = false; m.receiveShadow = true;
  m.renderOrder = 2;
  return m;
}

// Fit the face layout onto a single ellipsoid head (mosquito / dragonfly), facing dir along Z.
export function ellipsoidHead(c, r, dir, fill = 1.15) {
  const m = (fill * r[0]) / FACE.W;
  return { ells: [{ c, r }], W: FACE.W * m, Y0: c[1] + (FACE.Y0 - 0.11) * m, Y1: c[1] + (FACE.Y1 - 0.11) * m, dir, off: r[2] * 0.012 };
}

// head shape of Human (see human.js build())
export const HUMAN_HEAD = {
  ells: [
    { c: [0, 0.11, 0.005], r: [0.105 * 0.95, 0.105 * 1.12, 0.105 * 1.04] },
    { c: [0, 0.045, 0.035], r: [0.07 * 1.05, 0.07 * 0.8, 0.07] },
  ],
  W: FACE.W, Y0: FACE.Y0, Y1: FACE.Y1, dir: 1,
};
