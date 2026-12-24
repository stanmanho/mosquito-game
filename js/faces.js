import * as THREE from 'three';

// 全家出動: hand-painted cartoon look-alikes of the family (no photos — everything is drawn in code).
// Face texture maps head space x∈[-W,W], y∈[Y0,Y1] (metres, human head); eyes at EY, mouth at MY.
export const FACE = { W: 0.085, Y0: -0.012, Y1: 0.188, EY: 0.127, MY: 0.056 };
const CW = 512, CH = Math.round(CW * (FACE.Y1 - FACE.Y0) / (2 * FACE.W));

export const FAMILY = {
  charlie: { name: '查理', skin: '#e9bd98', hair: 0x17110d, style: 'spiky', eyes: 'happy', brow: 'straight', mouth: 'grin', blush: 0.22 },
  didi: { name: '小弟', skin: '#efc5a3', hair: 0x1a130f, style: 'fringe', eyes: 'down', brow: 'soft', mouth: 'small', blush: 0.3 },
  mom: { name: '媽媽', skin: '#f2cdb3', hair: 0x24170f, style: 'long', eyes: 'almond', brow: 'arch', mouth: 'lips', blush: 0.26, lashes: true },
  dad: { name: '爸爸', skin: '#e8bfa0', hair: 0x2a2421, style: 'buzz', eyes: 'squint', brow: 'thick', mouth: 'wide', blush: 0.08, },
};
export const KIDS = ['charlie', 'didi'];
const ROLE = { boss: 'dad', queen: 'mom' };

export const Faces = {
  kid: null, // face on the player's mosquito: 'charlie' | 'didi' | null
  tex: new Map(),
  byId(id) {
    const f = FAMILY[id];
    if (!f) return null;
    let t = this.tex.get(id);
    if (!t) { t = paintFace(f); this.tex.set(id, t); }
    return { id, ...f, tex: t };
  },
  get(slot) { return this.byId(slot === 'mosquito' ? this.kid : ROLE[slot]); },
};

// ---------- painting ----------
const K = CW / (2 * FACE.W);
const X = (x) => (x + FACE.W) * K;
const Y = (y) => (FACE.Y1 - y) * K;
const L = (m) => m * K; // metres -> px

function hex(n) { return '#' + n.toString(16).padStart(6, '0'); }
function shade(css, k) { const c = new THREE.Color(css); c.multiplyScalar(k); return '#' + c.getHexString(); }

function paintFace(f) {
  const c = document.createElement('canvas');
  c.width = CW; c.height = CH;
  const g = c.getContext('2d');
  g.lineCap = 'round'; g.lineJoin = 'round';
  const ey = FACE.EY, my = FACE.MY;

  // smooth skin base (feathered) so the head's seams don't show through
  g.save();
  g.translate(X(0), Y(0.082)); g.scale(0.86, 1);
  const base = g.createRadialGradient(0, 0, 0, 0, 0, L(0.085));
  const sk = new THREE.Color(f.skin);
  const rgba = (a) => `rgba(${Math.round(sk.r * 255)},${Math.round(sk.g * 255)},${Math.round(sk.b * 255)},${a})`;
  base.addColorStop(0, rgba(0.95)); base.addColorStop(0.6, rgba(0.85)); base.addColorStop(0.85, rgba(0.35)); base.addColorStop(1, rgba(0));
  g.fillStyle = base; g.fillRect(-L(0.1), -L(0.1), L(0.2), L(0.2));
  g.restore();
  // soft cheek blush + under-brow shading
  for (const sx of [-1, 1]) {
    radial(g, X(sx * 0.046), Y(0.088), L(0.024), `rgba(240,110,110,${f.blush})`);
    radial(g, X(sx * 0.034), Y(ey + 0.012), L(0.02), 'rgba(120,60,40,0.10)');
  }
  // nose: soft shading, alar curves, nostrils, bridge highlight
  radial(g, X(0), Y(0.094), L(0.016), 'rgba(140,70,50,0.13)');
  g.fillStyle = 'rgba(255,240,230,0.14)';
  ell(g, X(0.002), Y(0.104), L(0.003), L(0.008)); g.fill();
  g.strokeStyle = 'rgba(130,65,50,0.4)'; g.lineWidth = L(0.002);
  for (const sx of [-1, 1]) {
    g.beginPath();
    if (sx > 0) g.arc(X(0.008), Y(0.088), L(0.0045), -1.75, 1.3);
    else g.arc(X(-0.008), Y(0.088), L(0.0045), 1.84, 4.89);
    g.stroke();
  }
  g.fillStyle = 'rgba(80,35,30,0.45)';
  for (const sx of [-1, 1]) { ell(g, X(sx * 0.0068), Y(0.0858), L(0.0032), L(0.0018)); g.fill(); }

  // eyes + brows + mouth
  for (const sx of [-1, 1]) {
    drawEye(g, f, sx * 0.035, ey, sx);
    drawBrow(g, f, sx * 0.037, ey + 0.026, sx, hex(f.hair));
  }
  drawMouth(g, f, my);
  if (f.mouth === 'wide') {
    g.strokeStyle = 'rgba(120,60,45,0.15)'; g.lineWidth = L(0.0022);
    for (const sx of [-1, 1]) {
      g.beginPath(); g.moveTo(X(sx * 0.018), Y(0.088)); g.quadraticCurveTo(X(sx * 0.031), Y(0.07), X(sx * 0.029), Y(my - 0.004)); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function radial(g, x, y, r, col) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
  g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
}
function ell(g, x, y, rx, ry) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }

const EYES = {
  almond: { w: 0.0135, top: 0.0105, bot: 0.006, lift: 0.0022, iris: 0.0062, look: [0, 0] },
  happy: { w: 0.0125, top: 0.0072, bot: 0.0012, lift: 0.0012, iris: 0.006, look: [0, -0.001] },
  down: { w: 0.0125, top: 0.0035, bot: 0.0045, lift: -0.0008, iris: 0.006, look: [-0.002, -0.0025] },
  squint: { w: 0.0135, top: 0.0055, bot: 0.0014, lift: 0.0015, iris: 0.0058, look: [0, -0.0006] },
};

function drawEye(g, f, cx, cy, sx) {
  const type = f.eyes, P0 = EYES[type], P = { ...P0, w: P0.w * 1.12, top: P0.top * 1.12, bot: P0.bot * 1.12, iris: P0.iris * 1.12 };
  const smile = type === 'happy' || type === 'squint'; // lower lid curves upward
  const x0 = X(cx) - L(P.w), x1 = X(cx) + L(P.w);
  const y0 = Y(cy + (sx > 0 ? 0 : P.lift)), y1 = Y(cy + (sx > 0 ? P.lift : 0)); // outer corner lifted
  const hw = L(P.w) * 0.45;
  const upper = () => { g.moveTo(x0, y0); g.bezierCurveTo(x0 + hw, y0 - L(P.top) * 1.3, x1 - hw, y1 - L(P.top) * 1.3, x1, y1); };
  const lowerK = smile ? -1.5 : 1.3;
  const path = () => {
    g.beginPath(); upper();
    g.bezierCurveTo(x1 - hw, y1 + L(P.bot) * lowerK, x0 + hw, y0 + L(P.bot) * lowerK, x0, y0);
    g.closePath();
  };
  path(); g.fillStyle = '#f6f1ea'; g.fill();
  g.save(); path(); g.clip();
  const ix = X(cx + P.look[0]), iy = Y(cy + 0.0015 + P.look[1]);
  const gr = g.createRadialGradient(ix, iy, 0, ix, iy, L(P.iris));
  gr.addColorStop(0, '#5a3a24'); gr.addColorStop(0.7, '#2e1c12'); gr.addColorStop(1, '#140b07');
  g.fillStyle = gr; ell(g, ix, iy, L(P.iris), L(P.iris)); g.fill();
  g.fillStyle = '#080404'; ell(g, ix, iy, L(P.iris * 0.45), L(P.iris * 0.45)); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)'; ell(g, ix - L(0.0022), iy - L(0.0022), L(0.0017), L(0.0017)); g.fill();
  g.fillStyle = 'rgba(80,40,30,0.25)'; g.fillRect(x0, Math.min(y0, y1) - L(0.02), x1 - x0, L(0.0185));
  g.restore();
  // upper lid line
  g.strokeStyle = '#1a0f0b'; g.lineWidth = L(type === 'almond' ? 0.0032 : 0.0028);
  g.beginPath(); upper(); g.stroke();
  const ox = sx > 0 ? x1 : x0, oy = sx > 0 ? y1 : y0;
  if (f.lashes) {
    g.lineWidth = L(0.0022);
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.moveTo(ox - sx * L(0.002 + i * 0.003), oy - L(0.002 + i * 0.0018));
      g.lineTo(ox + sx * L(0.003 - i * 0.0012), oy - L(0.0065 + i * 0.0016)); g.stroke();
    }
    radial(g, X(cx), Y(cy + 0.008), L(0.014), 'rgba(190,110,110,0.16)');
  }
  if (type === 'down') {
    g.lineWidth = L(0.0016);
    for (let i = 1; i < 5; i++) {
      const tt = i / 5, xx = x0 + (x1 - x0) * tt, yy = y0 + (y1 - y0) * tt - L(P.top) * 1.3 * 0.75 * Math.sin(Math.PI * tt);
      g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + sx * L(0.001), yy + L(0.0035)); g.stroke();
    }
  }
  // lower lid
  g.strokeStyle = 'rgba(90,45,35,0.45)'; g.lineWidth = L(0.0014);
  const lk = smile ? L(0.0016) : 0;
  g.beginPath(); g.moveTo(x0 + L(0.002), y0);
  g.bezierCurveTo(x0 + hw, y0 + L(P.bot) * lowerK + lk, x1 - hw, y1 + L(P.bot) * lowerK + lk, x1 - L(0.002), y1);
  g.stroke();
  if (smile) {
    g.strokeStyle = 'rgba(120,60,45,0.32)'; g.lineWidth = L(0.0014);
    for (let i = 0; i < (type === 'squint' ? 3 : 1); i++) {
      g.beginPath(); g.moveTo(ox + sx * L(0.002), oy + L(0.001 + i * 0.0025)); g.lineTo(ox + sx * L(0.0065), oy + L(i * 0.0035 - 0.001)); g.stroke();
    }
    g.beginPath(); g.moveTo(x0 + L(0.003), y0 + L(0.006)); g.quadraticCurveTo(X(cx), Y(cy - 0.0085), x1 - L(0.003), y1 + L(0.006)); g.stroke();
  }
}

const BROWS = {
  straight: { w: 0.016, th: 0.0042, arch: 0.0015, tilt: -0.001 },
  soft: { w: 0.015, th: 0.0036, arch: 0.0025, tilt: -0.0025 },
  arch: { w: 0.016, th: 0.0028, arch: 0.0042, tilt: 0.0005 },
  thick: { w: 0.0175, th: 0.0055, arch: 0.0012, tilt: 0.0012 },
};
function drawBrow(g, f, cx, cy, sx, col) {
  const B = BROWS[f.brow];
  const inner = X(cx - sx * B.w), outer = X(cx + sx * B.w);
  const yi = Y(cy + 0.001), yo = Y(cy + B.tilt);
  g.strokeStyle = col; g.globalAlpha = 0.92;
  for (let i = 0; i < 4; i++) { // tapered: thick inner end, thin outer end
    g.lineWidth = L(B.th * (1 - i * 0.2));
    g.beginPath();
    g.moveTo(inner + (outer - inner) * i * 0.12, yi - L(0.0005) * i);
    g.quadraticCurveTo(X(cx + sx * B.w * 0.2), Y(cy + B.arch + 0.001), outer, yo);
    g.stroke();
  }
  g.globalAlpha = 1;
}

function drawMouth(g, f, my) {
  if (f.mouth === 'grin') {
    // big open smile with upper teeth
    const w = 0.022;
    const path = () => { g.beginPath(); g.moveTo(X(-w), Y(my + 0.004)); g.quadraticCurveTo(X(0), Y(my + 0.0005), X(w), Y(my + 0.004)); g.quadraticCurveTo(X(0), Y(my - 0.026), X(-w), Y(my + 0.004)); g.closePath(); };
    path(); g.fillStyle = '#5a1a1c'; g.fill();
    g.save(); path(); g.clip();
    g.fillStyle = '#f7f4ee'; g.beginPath(); g.moveTo(X(-w), Y(my + 0.006)); g.quadraticCurveTo(X(0), Y(my + 0.002), X(w), Y(my + 0.006)); g.lineTo(X(w), Y(my - 0.004)); g.quadraticCurveTo(X(0), Y(my - 0.008), X(-w), Y(my - 0.004)); g.fill();
    g.strokeStyle = 'rgba(150,130,120,0.5)'; g.lineWidth = 1.2;
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(X(i * 0.0045), Y(my + 0.002)); g.lineTo(X(i * 0.0045), Y(my - 0.006)); g.stroke(); }
    g.fillStyle = '#d86a72'; ell(g, X(0), Y(my - 0.02), L(0.012), L(0.006)); g.fill();
    g.restore();
    g.strokeStyle = '#b86a62'; g.lineWidth = L(0.0022); path(); g.stroke();
  } else if (f.mouth === 'small') {
    g.fillStyle = '#c8746c';
    g.beginPath(); g.moveTo(X(-0.0095), Y(my)); g.quadraticCurveTo(X(0), Y(my + 0.0045), X(0.0095), Y(my)); g.quadraticCurveTo(X(0), Y(my - 0.0055), X(-0.0095), Y(my)); g.fill();
    g.strokeStyle = '#7a3430'; g.lineWidth = L(0.0018);
    g.beginPath(); g.moveTo(X(-0.0095), Y(my)); g.quadraticCurveTo(X(0), Y(my - 0.0012), X(0.0095), Y(my + 0.0004)); g.stroke();
    radial(g, X(0), Y(my - 0.003), L(0.005), 'rgba(255,230,230,0.25)');
  } else if (f.mouth === 'lips') {
    const w = 0.018, lip = '#c75a68';
    g.fillStyle = lip; // upper lip with cupid's bow
    g.beginPath(); g.moveTo(X(-w), Y(my + 0.002));
    g.quadraticCurveTo(X(-0.008), Y(my + 0.006), X(-0.003), Y(my + 0.0065)); g.lineTo(X(0), Y(my + 0.005)); g.lineTo(X(0.003), Y(my + 0.0065));
    g.quadraticCurveTo(X(0.008), Y(my + 0.006), X(w), Y(my + 0.002));
    g.quadraticCurveTo(X(0), Y(my - 0.0035), X(-w), Y(my + 0.002)); g.fill();
    g.fillStyle = shade(lip, 1.08); // lower lip
    g.beginPath(); g.moveTo(X(-w + 0.002), Y(my + 0.0015)); g.quadraticCurveTo(X(0), Y(my - 0.002), X(w - 0.002), Y(my + 0.0015));
    g.quadraticCurveTo(X(0), Y(my - 0.012), X(-w + 0.002), Y(my + 0.0015)); g.fill();
    g.fillStyle = '#f3ece6'; // smile gap with a hint of teeth
    g.beginPath(); g.moveTo(X(-w + 0.004), Y(my + 0.0015)); g.quadraticCurveTo(X(0), Y(my - 0.0035), X(w - 0.004), Y(my + 0.0015)); g.quadraticCurveTo(X(0), Y(my - 0.0055), X(-w + 0.004), Y(my + 0.0015)); g.fill();
    g.strokeStyle = '#6e2a30'; g.lineWidth = L(0.0014);
    g.beginPath(); g.moveTo(X(-w), Y(my + 0.002)); g.quadraticCurveTo(X(0), Y(my - 0.004), X(w), Y(my + 0.002)); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)'; ell(g, X(0.004), Y(my - 0.0065), L(0.004), L(0.0013)); g.fill();
  } else {
    // wide closed grin
    const w = 0.026;
    g.strokeStyle = '#6a2c28'; g.lineWidth = L(0.003);
    g.beginPath(); g.moveTo(X(-w), Y(my + 0.006)); g.bezierCurveTo(X(-0.012), Y(my - 0.006), X(0.012), Y(my - 0.006), X(w), Y(my + 0.006)); g.stroke();
    g.strokeStyle = 'rgba(150,80,70,0.55)'; g.lineWidth = L(0.0045);
    g.beginPath(); g.moveTo(X(-0.012), Y(my - 0.0065)); g.quadraticCurveTo(X(0), Y(my - 0.0105), X(0.012), Y(my - 0.0065)); g.stroke();
    g.strokeStyle = 'rgba(120,60,50,0.35)'; g.lineWidth = L(0.002);
    for (const sx of [-1, 1]) { g.beginPath(); g.arc(X(sx * (w + 0.002)), Y(my + 0.006), L(0.003), 0, Math.PI * 2); g.stroke(); }
  }
}

// ---------- hair (3D) ----------
// Built on a unit sphere facing +Z, then scaled to the head's radii and turned to face dir.
export function buildHair(face, c, r, dir) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: face.hair, roughness: face.style === 'buzz' ? 0.95 : 0.5, metalness: 0 });
  const add = (m) => { m.castShadow = true; grp.add(m); return m; };
  // cap leaving the face open: front edge `front` rad from the top, back edge `back`
  const cap = (front, rad = 1.07, back = 2.6) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 36, 20, 0, Math.PI * 2, 0, (front + back) / 2), mat);
    m.rotation.x = -(back - front) / 2;
    return add(m);
  };
  const blob = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const b = add(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat));
    b.position.set(x, y, z); b.scale.set(sx, sy, sz); b.rotation.set(rx, ry, rz);
    return b;
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (face.style === 'buzz') {
    cap(0.8, 1.035);
  } else if (face.style === 'spiky') {
    cap(0.9, 1.06);
    for (let i = 0; i < 40; i++) { // short spikes swept up
      const th = 0.12 + rnd() * 0.95, ph = rnd() * Math.PI * 2;
      const n = new THREE.Vector3(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
      if (n.z > 0.35 && n.y < 0.8) continue; // keep the forehead clear
      const len = 0.2 + rnd() * 0.16;
      const s = add(new THREE.Mesh(new THREE.ConeGeometry(0.12, len, 6), mat));
      s.position.copy(n).multiplyScalar(1.0 + len * 0.32);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().add(new THREE.Vector3(0, 0.7, 0.15)).normalize());
    }
  } else if (face.style === 'fringe') {
    cap(1.0, 1.07);
    for (let i = 0; i < 8; i++) { // bangs swept to one side
      const x = -0.6 + i * 0.17;
      const z = Math.sqrt(Math.max(0.05, 1 - x * x - 0.36)) + 0.02;
      blob(x, 0.6 - x * x * 0.25, z, 0.15, 0.27, 0.09, -0.45, x * 0.6, -0.4 + x * 0.15);
    }
  } else if (face.style === 'long') {
    for (const sx of [-1, 1]) { // centre parting
      const h = new THREE.Mesh(new THREE.SphereGeometry(1.08, 28, 18, sx > 0 ? 0 : Math.PI, Math.PI, 0, 1.9), mat);
      h.rotation.x = -0.82; h.rotation.z = -sx * 0.05; add(h);
      blob(sx * 0.86, -0.4, 0.22, 0.27, 1.12, 0.36, 0.1, 0, -sx * 0.08); // curtains framing the face
      blob(sx * 0.74, -1.3, 0.08, 0.32, 0.55, 0.34, 0.2, 0, sx * 0.25);
      blob(sx * 0.45, 0.66, 0.66, 0.36, 0.15, 0.15, -0.7, 0, -sx * 0.5); // side-swept front
    }
    blob(0, -0.55, -0.42, 1.0, 1.45, 0.62); // back mass
    blob(0, -1.5, -0.3, 0.85, 0.5, 0.45);
  }
  grp.scale.set(r[0], r[1], r[2]);
  grp.position.set(c[0], c[1], c[2]);
  if (dir < 0) grp.rotation.y = Math.PI;
  return grp;
}

// ---------- face mesh hugging a head made of ellipsoids ----------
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
    map: tex, transparent: true, alphaTest: 0.01, roughness: 0.6, metalness: 0, depthWrite: false,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.1,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const m = new THREE.Mesh(geo, mat);
  m.userData.faceMask = true;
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
