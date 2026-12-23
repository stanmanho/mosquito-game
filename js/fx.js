import * as THREE from 'three';
import { Tex } from './textures.js';
import { rand } from './util.js';

const VS = `
attribute float aSize;
attribute vec4 aColor;
varying vec4 vColor;
uniform float uScale;
void main(){
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = aSize * uScale / max(0.001, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform sampler2D uTex;
varying vec4 vColor;
void main(){
  vec4 t = texture2D(uTex, gl_PointCoord);
  gl_FragColor = vec4(vColor.rgb, vColor.a * t.a);
  if (gl_FragColor.a < 0.003) discard;
}`;

class Pool {
  constructor(scene, cap, additive) {
    this.cap = cap;
    this.n = 0;
    this.p = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.col = new Float32Array(cap * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uTex: { value: Tex.soft() }, uScale: { value: 600 } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
    this.g = g;
  }
  emit(o) {
    if (this.p.length >= this.cap) this.p.shift();
    this.p.push({
      x: o.pos.x, y: o.pos.y, z: o.pos.z,
      vx: o.vel?.x || 0, vy: o.vel?.y || 0, vz: o.vel?.z || 0,
      life: o.life || 1, age: 0, s0: o.size || 0.02, s1: o.size1 ?? o.size ?? 0.02,
      r: o.color?.r ?? 1, g: o.color?.g ?? 1, b: o.color?.b ?? 1, a: o.alpha ?? 1,
      drag: o.drag ?? 1, grav: o.grav ?? 0, wind: o.wind ?? 0, fade: o.fade ?? 'out',
    });
  }
  update(dt, windFn) {
    const P = this.p;
    let w = 0;
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      q.age += dt;
      if (q.age >= q.life) continue;
      const k = Math.exp(-q.drag * dt);
      q.vx *= k; q.vy = q.vy * k - q.grav * dt; q.vz *= k;
      if (q.wind && windFn) { const f = windFn(q.x, q.y, q.z); q.vx += f.x * q.wind * dt; q.vy += f.y * q.wind * dt; q.vz += f.z * q.wind * dt; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      P[w++] = q;
    }
    P.length = w;
    const n = Math.min(P.length, this.cap);
    for (let i = 0; i < n; i++) {
      const q = P[i];
      const t = q.age / q.life;
      this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.y; this.pos[i * 3 + 2] = q.z;
      this.size[i] = q.s0 + (q.s1 - q.s0) * t;
      let a = q.a;
      if (q.fade === 'out') a *= 1 - t;
      else if (q.fade === 'inout') a *= Math.sin(t * Math.PI);
      this.col[i * 4] = q.r; this.col[i * 4 + 1] = q.g; this.col[i * 4 + 2] = q.b; this.col[i * 4 + 3] = a;
    }
    this.g.setDrawRange(0, n);
    this.g.attributes.position.needsUpdate = true;
    this.g.attributes.aSize.needsUpdate = true;
    this.g.attributes.aColor.needsUpdate = true;
  }
  clear() { this.p.length = 0; this.g.setDrawRange(0, 0); }
}

const C = (h) => new THREE.Color(h);
export class FX {
  constructor(scene) {
    this.add = new Pool(scene, 900, true);
    this.norm = new Pool(scene, 1400, false);
    this.thermal = false;
  }
  setScale(renderer, camera) {
    const h = renderer.domElement.height;
    const s = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.add.mat.uniforms.uScale.value = s;
    this.norm.mat.uniforms.uScale.value = s;
  }
  update(dt, windFn) { this.add.update(dt, windFn); this.norm.update(dt, windFn); }
  clear() { this.add.clear(); this.norm.clear(); }

  sparks(pos, n = 20, color = 0x9fd0ff) {
    const c = C(color);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-0.5, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(0.4, 1.6));
      this.add.emit({ pos, vel: v, life: rand(0.2, 0.5), size: 0.012, size1: 0.002, color: c, drag: 2, grav: 2.5 });
    }
    this.add.emit({ pos, life: 0.15, size: 0.25, size1: 0.05, color: c, alpha: 0.9 });
  }
  dust(pos) {
    for (let i = 0; i < 10; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0, 1), rand(-1, 1)).multiplyScalar(0.25);
      this.norm.emit({ pos, vel: v, life: rand(0.4, 0.9), size: 0.02, size1: 0.06, color: C(0xd8d0c8), alpha: 0.25, drag: 3 });
    }
  }
  blood(pos, n = 8) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0, 1.2), rand(-1, 1)).multiplyScalar(rand(0.2, 0.7));
      this.norm.emit({ pos, vel: v, life: rand(0.4, 0.8), size: 0.008, size1: 0.004, color: C(0xa0101c), alpha: 1, drag: 1, grav: 3 });
    }
  }
  co2(pos, dir) {
    const v = dir.clone().multiplyScalar(0.12).add(new THREE.Vector3(rand(-0.02, 0.02), 0.03, rand(-0.02, 0.02)));
    this.norm.emit({ pos, vel: v, life: 2.5, size: 0.03, size1: 0.16, color: this.thermal ? C(0xffd060) : C(0xcfe6ff), alpha: this.thermal ? 0.35 : 0.06, drag: 0.6, fade: 'inout', wind: 0.4 });
  }
  smoke(pos) {
    const v = new THREE.Vector3(rand(-0.02, 0.02), rand(0.12, 0.2), rand(-0.02, 0.02));
    this.norm.emit({ pos, vel: v, life: rand(5, 7), size: 0.02, size1: rand(0.25, 0.4), color: C(0xbfc4c0), alpha: 0.2, drag: 0.15, fade: 'inout', wind: 0.6 });
  }
  spray(pos, dir) {
    const v = dir.clone().multiplyScalar(rand(1.4, 2.2)).add(new THREE.Vector3(rand(-0.25, 0.25), rand(-0.2, 0.25), rand(-0.25, 0.25)));
    this.norm.emit({ pos, vel: v, life: rand(1.8, 3.2), size: 0.03, size1: rand(0.25, 0.4), color: C(0xd7f0d0), alpha: 0.28, drag: 1.6, fade: 'inout', wind: 0.5 });
  }
  glow(pos, color, size = 0.1, life = 0.3) { this.add.emit({ pos, life, size, size1: size * 0.3, color: C(color), alpha: 0.8 }); }
  trail(pos, color) { this.add.emit({ pos, life: 0.3, size: 0.004, size1: 0.0, color: C(color), alpha: 0.35 }); }
  ember(pos) {
    this.add.emit({ pos, vel: new THREE.Vector3(rand(-0.05, 0.05), rand(0.05, 0.15), rand(-0.05, 0.05)), life: rand(0.5, 1.2), size: 0.006, size1: 0.001, color: C(0xff7a20), drag: 0.5 });
  }
  puff(pos, color = 0xffffff, n = 12) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.1, 0.5));
      this.add.emit({ pos, vel: v, life: rand(0.3, 0.6), size: 0.02, size1: 0.0, color: C(color), drag: 3 });
    }
  }
}
