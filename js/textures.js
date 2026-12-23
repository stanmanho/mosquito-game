import * as THREE from 'three';
import { canvasTex, fbm, hash2, vnoise, rand } from './util.js';

function pixels(g, w, h, fn) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      fn(x, y, d, i);
    }
  }
  g.putImageData(img, 0, 0);
}

const cache = {};
function cached(key, make) { return cache[key] || (cache[key] = make()); }

export const Tex = {
  wood: (repeat = [3, 3]) => cached('wood' + repeat, () => canvasTex(512, 512, (g, w, h) => {
    const plank = h / 6;
    pixels(g, w, h, (x, y, d, i) => {
      const row = Math.floor(y / plank);
      const off = hash2(row, 7) * 400;
      const seam = (x + off) % 256 < 2 || y % plank < 2;
      const grain = fbm((x + off) * 0.012, y * 0.12 + row * 10, 4);
      const ring = Math.sin((x + off) * 0.02 + grain * 9) * 0.5 + 0.5;
      const tone = 0.62 + hash2(row, Math.floor((x + off) / 256)) * 0.25;
      let r = (120 + ring * 40 + grain * 40) * tone, gg = (78 + ring * 26 + grain * 26) * tone, b = (48 + ring * 14) * tone;
      if (seam) { r *= 0.45; gg *= 0.45; b *= 0.45; }
      d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
    });
  }, { repeat })),

  fabric: (hex, stripe = null, repeat = [4, 4]) => cached('fab' + hex + stripe + repeat, () => canvasTex(256, 256, (g, w, h) => {
    const c = new THREE.Color(hex);
    const s = stripe ? new THREE.Color(stripe) : null;
    pixels(g, w, h, (x, y, d, i) => {
      const weave = ((x % 4 < 2) ^ (y % 4 < 2)) ? 0.94 : 1.04;
      const n = 0.88 + vnoise(x * 0.08, y * 0.08) * 0.2 + hash2(x, y) * 0.06;
      let col = c;
      if (s && (Math.floor(x / 32) % 2 === 0) && x % 32 > 4) col = s;
      d[i] = col.r * 255 * weave * n; d[i + 1] = col.g * 255 * weave * n; d[i + 2] = col.b * 255 * weave * n; d[i + 3] = 255;
    });
  }, { repeat })),

  wallpaper: (base, accent, repeat = [6, 3]) => cached('wall' + base + accent, () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    pixels(g, w, h, (x, y, d, i) => {
      const n = 0.93 + fbm(x * 0.03, y * 0.03, 3) * 0.12;
      d[i] *= n; d[i + 1] *= n; d[i + 2] *= n;
    });
    g.strokeStyle = accent; g.globalAlpha = 0.35; g.lineWidth = 2;
    for (let k = 0; k < 2; k++) {
      const cx = k * 128 + 64;
      g.beginPath();
      for (let y = 0; y <= h; y += 4) g.lineTo(cx + Math.sin(y * 0.05) * 18, y);
      g.stroke();
      for (let y = 16; y < h; y += 64) {
        g.beginPath(); g.ellipse(cx + Math.sin(y * 0.05) * 18, y, 7, 12, 0.4, 0, Math.PI * 2); g.stroke();
      }
    }
  }, { repeat })),

  skin: (hex) => cached('skin' + hex, () => canvasTex(512, 512, (g, w, h) => {
    const c = new THREE.Color(hex);
    pixels(g, w, h, (x, y, d, i) => {
      const m = fbm(x * 0.01, y * 0.01, 4);
      const red = fbm(x * 0.03 + 50, y * 0.03, 3);
      const pore = hash2(x >> 1, y >> 1) > 0.985 ? 0.82 : 1;
      const n = (0.92 + m * 0.14) * pore;
      d[i] = Math.min(255, c.r * 255 * n * (1 + red * 0.08));
      d[i + 1] = c.g * 255 * n * (1 - red * 0.05);
      d[i + 2] = c.b * 255 * n * (1 - red * 0.06);
      d[i + 3] = 255;
    });
    // faint veins
    g.globalAlpha = 0.06; g.strokeStyle = '#3a4a8a'; g.lineWidth = 2;
    for (let k = 0; k < 10; k++) {
      g.beginPath(); let x = rand(0, w), y = rand(0, h);
      g.moveTo(x, y);
      for (let s = 0; s < 12; s++) { x += rand(-20, 20); y += rand(5, 30); g.lineTo(x, y); }
      g.stroke();
    }
  }, { repeat: [2, 2] })),

  skinBump: () => cached('skinBump', () => canvasTex(512, 512, (g, w, h) => {
    pixels(g, w, h, (x, y, d, i) => {
      const pore = hash2(x >> 1, y >> 1) > 0.97 ? 0 : 1;
      const wr = Math.sin((x + fbm(x * 0.02, y * 0.02) * 60) * 0.35) * 0.5 + 0.5;
      const v = 160 + wr * 10 * fbm(x * 0.05, y * 0.05) + fbm(x * 0.15, y * 0.15) * 30 + pore * 40 - (1 - pore) * 50;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    });
  }, { repeat: [3, 3], srgb: false })),

  rug: () => cached('rug', () => canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#6b1d24'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d8b26a'; g.lineWidth = 10; g.strokeRect(24, 24, w - 48, h - 48);
    g.lineWidth = 4; g.strokeStyle = '#1f2f4a'; g.strokeRect(46, 46, w - 92, h - 92);
    g.fillStyle = '#d8b26a';
    for (let a = 0; a < 16; a++) {
      g.save(); g.translate(w / 2, h / 2); g.rotate(a * Math.PI / 8);
      g.beginPath(); g.ellipse(0, -110, 20, 60, 0, 0, Math.PI * 2); g.globalAlpha = 0.7; g.fill(); g.restore();
    }
    g.globalAlpha = 1; g.fillStyle = '#1f2f4a'; g.beginPath(); g.arc(w / 2, h / 2, 50, 0, Math.PI * 2); g.fill();
    pixels(g, w, h, (x, y, d, i) => {
      const n = 0.8 + hash2(x, y) * 0.3;
      d[i] *= n; d[i + 1] *= n; d[i + 2] *= n;
    });
  }, { repeat: [1, 1] })),

  wing: () => cached('wing', () => canvasTex(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(200,220,255,0.25)');
    grad.addColorStop(0.5, 'rgba(230,200,255,0.16)');
    grad.addColorStop(1, 'rgba(200,255,230,0.25)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,30,30,0.75)'; g.lineWidth = 2;
    const veins = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85];
    for (const v of veins) {
      g.beginPath(); g.moveTo(w * 0.5, 0);
      g.bezierCurveTo(w * 0.5, h * 0.3, w * v, h * 0.6, w * v, h);
      g.stroke();
    }
    g.lineWidth = 1;
    for (let y = 40; y < h; y += 46) { g.beginPath(); g.moveTo(w * 0.1, y); g.lineTo(w * 0.9, y + 10); g.stroke(); }
    // fringe scales
    g.fillStyle = 'rgba(40,30,30,0.5)';
    for (let y = 0; y < h; y += 5) { g.fillRect(0, y, 3, 2); g.fillRect(w - 3, y, 3, 2); }
  }, { srgb: true })),

  legStripes: (dark, light) => cached('leg' + dark + light, () => canvasTex(16, 64, (g, w, h) => {
    g.fillStyle = dark; g.fillRect(0, 0, w, h);
    if (light) { g.fillStyle = light; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 5); }
  }, { repeat: [1, 1] })),

  soft: () => cached('soft', () => canvasTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { srgb: false })),

  nightSky: () => cached('sky', () => canvasTex(512, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#050a1e'); gr.addColorStop(0.65, '#14234a'); gr.addColorStop(1, '#2c2a48');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${rand(0.2, 0.9)})`; g.fillRect(rand(0, w), rand(0, h * 0.6), 1.5, 1.5); }
    g.fillStyle = '#fff8dc'; g.beginPath(); g.arc(w * 0.72, h * 0.22, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0a0f22';
    let x = 0;
    while (x < w) {
      const bw = rand(30, 70), bh = rand(80, 220);
      g.fillStyle = '#0b1024'; g.fillRect(x, h - bh, bw, bh);
      for (let yy = h - bh + 8; yy < h - 6; yy += 12) for (let xx = x + 5; xx < x + bw - 6; xx += 10)
        if (Math.random() < 0.3) { g.fillStyle = Math.random() < 0.5 ? '#ffd27a' : '#b6d8ff'; g.fillRect(xx, yy, 4, 6); }
      x += bw + 2;
    }
  }, { repeat: [1, 1] })),

  painting: (seed) => cached('paint' + seed, () => canvasTex(256, 200, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, seed ? '#f2a65a' : '#7fb3c9'); gr.addColorStop(1, seed ? '#6b2d5c' : '#244a5e');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = seed ? '#2a1330' : '#13303d';
    g.beginPath(); g.moveTo(0, h); g.lineTo(w * 0.3, h * 0.45); g.lineTo(w * 0.55, h * 0.75); g.lineTo(w * 0.8, h * 0.35); g.lineTo(w, h); g.fill();
    g.fillStyle = seed ? '#ffe7b0' : '#f0f7ff'; g.beginPath(); g.arc(w * 0.7, h * 0.25, 18, 0, Math.PI * 2); g.fill();
  })),

  web: () => cached('web', () => canvasTex(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(235,240,255,0.85)'; g.lineWidth = 1.6;
    const cx = w / 2, cy = h / 2, n = 14;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * w * 0.5, cy + Math.sin(a) * h * 0.5); g.stroke();
    }
    g.lineWidth = 1;
    for (let r = 14; r < w * 0.48; r += 11 + r * 0.04) {
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = i / n * Math.PI * 2;
        const rr = r * (0.92 + 0.08 * Math.sin(i * 3.1));
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
  }, { srgb: true })),

  grid: () => cached('grid', () => canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(230,230,230,0.9)'; g.lineWidth = 1.2;
    for (let i = 0; i <= w; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, { repeat: [3, 3], srgb: true })),

  label: (text, color = '#fff', bg = null, size = 96) => canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 40); g.fill(); }
    g.font = `900 ${size}px "Bungee", "Noto Sans TC", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(text, w / 2, h / 2 + 4);
    g.fillStyle = color; g.fillText(text, w / 2, h / 2 + 4);
  }, { repeat: [1, 1] }),
};

// Animated screen (TV / monitor)
export class ScreenTex {
  constructor(kind) {
    this.kind = kind;
    this.c = document.createElement('canvas');
    this.c.width = 256; this.c.height = 144;
    this.g = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.t = 0; this.acc = 0; this.scene = 0; this.bright = 1;
  }
  update(dt) {
    this.t += dt; this.acc += dt;
    if (this.acc < 1 / 15) return;
    this.acc = 0;
    const g = this.g, w = 256, h = 144, t = this.t;
    if (this.kind === 'tv') {
      const sc = Math.floor(t / 3.5) % 4;
      const pal = [['#2a6fdb', '#f5c542'], ['#d9443c', '#2b1d3a'], ['#38b26b', '#f0f0e0'], ['#f08a24', '#203040']][sc];
      g.fillStyle = pal[1]; g.fillRect(0, 0, w, h);
      g.fillStyle = pal[0];
      g.beginPath(); g.arc(w * 0.35 + Math.sin(t * 1.3) * 30, h * 0.55, 34 + Math.sin(t * 3) * 4, 0, Math.PI * 2); g.fill();
      g.fillRect(w * 0.6, h * 0.3 + Math.sin(t * 2) * 6, 50, 70);
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(14, h - 26, w - 28, 14);
      g.fillStyle = '#111'; g.font = '11px sans-serif'; g.fillText('第 ' + (sc + 12) + ' 集  ▶  精彩回顧', 20, h - 15);
      this.bright = 0.6 + 0.4 * Math.abs(Math.sin(t * 0.7 + sc));
    } else {
      g.fillStyle = '#0b0f1a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1b2a44'; g.fillRect(0, h * 0.62, w, h * 0.38);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = `hsl(${(i * 60 + t * 40) % 360},80%,55%)`;
        g.fillRect((i * 47 + t * 60) % w, h * 0.62 - 20 - (i % 3) * 14, 18, 20 + (i % 3) * 14);
      }
      g.fillStyle = '#ff3b5c'; g.fillRect(12, 10, 80 * (0.5 + 0.5 * Math.sin(t)), 6);
      g.fillStyle = '#3bd1ff'; g.fillRect(12, 20, 60, 6);
      g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.fillText('VICTORY ' + Math.floor(t * 7) % 100, w - 92, 18);
      g.strokeStyle = '#fff'; g.beginPath(); g.arc(w / 2, h / 2, 8, 0, Math.PI * 2); g.stroke();
      this.bright = 0.8 + 0.2 * Math.sin(t * 5);
    }
    this.tex.needsUpdate = true;
  }
}
