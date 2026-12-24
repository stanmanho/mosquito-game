import * as THREE from 'three';
import { Tex } from './textures.js';
import { Faces, buildFaceMask, buildHair, ellipsoidHead } from './faces.js';

// Builds a detailed procedural mosquito. Forward = -Z, up = +Y. ~3.5cm long at scale 1 (exaggerated for gameplay).
export function buildMosquito(sp) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const ghost = !!sp.ghost;
  const matOpts = (color, extra = {}) => ({
    color, roughness: sp.metallic ? 0.25 : 0.55, metalness: sp.metallic ? 0.7 : 0.08,
    transparent: ghost, opacity: ghost ? 0.55 : 1, ...extra,
  });
  const dark = new THREE.MeshStandardMaterial(matOpts(sp.body));
  const light = new THREE.MeshStandardMaterial(matOpts(sp.accent));
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x2a0a0a, roughness: 0.15, metalness: 0.3, iridescence: 1, iridescenceIOR: 1.6,
    clearcoat: 1, transparent: ghost, opacity: ghost ? 0.7 : 1,
  });
  const bellyMat = new THREE.MeshPhysicalMaterial({
    color: sp.body, roughness: 0.35, metalness: 0.0, clearcoat: 0.6, clearcoatRoughness: 0.3,
    emissive: 0x000000, transparent: ghost, opacity: ghost ? 0.6 : 1,
  });
  const S = 0.001; // mm
  const sph = new THREE.SphereGeometry(1, 20, 14);

  // thorax
  const thorax = new THREE.Mesh(sph, dark);
  thorax.scale.set(3.4 * S, 3.6 * S, 4.6 * S);
  thorax.position.set(0, 0.6 * S, 0);
  body.add(thorax);
  if (sp.stripe) {
    const st = new THREE.Mesh(sph, light);
    st.scale.set(0.5 * S, 0.6 * S, 4.0 * S);
    st.position.set(0, 4.0 * S, -0.3 * S);
    body.add(st);
    if (sp.lyre) {
      for (const sx of [-1, 1]) {
        const l = new THREE.Mesh(sph, light);
        l.scale.set(0.35 * S, 0.5 * S, 3.2 * S);
        l.position.set(sx * 1.6 * S, 3.4 * S, 0);
        l.rotation.y = sx * 0.25;
        body.add(l);
      }
    }
  }
  // head
  const head = new THREE.Group();
  head.position.set(0, 0.2 * S, -5.2 * S);
  body.add(head);
  const hm = new THREE.Mesh(sph, dark); hm.scale.set(1.9 * S, 1.8 * S, 1.8 * S); head.add(hm);
  const eyes = [];
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(sph, eyeMat); eyes.push(e);
    e.scale.set(1.35 * S, 1.6 * S, 1.4 * S);
    e.position.set(sx * 1.15 * S, 0.3 * S, -0.5 * S);
    head.add(e);
  }
  // proboscis
  const prob = new THREE.Group();
  prob.position.set(0, -0.6 * S, -1.4 * S);
  prob.rotation.x = 0.5;
  head.add(prob);
  const pm = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * S, 0.3 * S, 9 * S, 6), dark);
  pm.rotation.x = Math.PI / 2; pm.position.z = -4.5 * S;
  prob.add(pm);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18 * S, 1.2 * S, 6), light);
  tip.rotation.x = -Math.PI / 2; tip.position.z = -9.5 * S;
  prob.add(tip);
  // palps
  const palps = [], ants = [];
  for (const sx of [-1, 1]) {
    const pa = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * S, 0.22 * S, 2.6 * S, 5), dark);
    pa.position.set(sx * 0.5 * S, -0.7 * S, -2.2 * S);
    pa.rotation.x = Math.PI / 2 + 0.45;
    head.add(pa); palps.push(pa);
  }
  // antennae with whorls
  const antMat = dark;
  for (const sx of [-1, 1]) {
    const ant = new THREE.Group();
    ant.position.set(sx * 0.6 * S, 0.9 * S, -1.2 * S);
    ant.rotation.set(-0.9, sx * 0.35, 0);
    head.add(ant); ants.push([ant, sx]);
    const am = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * S, 0.18 * S, 6 * S, 4), antMat);
    am.position.y = 3 * S; ant.add(am);
    for (let i = 1; i < 6; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.9 * S - i * 0.1 * S, 0.01 * S, 0.3 * S, 6, 1, true), new THREE.MeshBasicMaterial({ color: sp.accent, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
      w.position.y = i * 1.05 * S; ant.add(w);
    }
  }

  // abdomen
  const abd = new THREE.Group();
  abd.position.set(0, 0.2 * S, 3.6 * S);
  abd.rotation.x = 0.18;
  body.add(abd);
  const segs = [];
  const N = 8;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const r = (1.0 + Math.sin(t * Math.PI) * 1.0 + (1 - t) * 0.6) * S;
    const useLight = sp.stripe && i % 2 === 1;
    const m = new THREE.Mesh(sph, useLight ? light : bellyMat);
    m.scale.set(r * 1.25, r, 1.35 * S);
    m.position.z = i * 1.75 * S;
    m.userData.base = r;
    abd.add(m); segs.push(m);
  }

  // legs: 3 pairs, 3 segments each
  const legTex = Tex.legStripes('#' + new THREE.Color(sp.body).getHexString(), sp.stripe ? '#' + new THREE.Color(sp.stripe).getHexString() : null);
  const legMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: legTex, roughness: 0.6, transparent: ghost, opacity: ghost ? 0.5 : 1 });
  const legs = [];
  const legDefs = [
    { z: -2.2, yaw: -0.55, len: [5, 6, 7] },
    { z: 0.2, yaw: 0.0, len: [5.5, 6.5, 8] },
    { z: 2.0, yaw: 0.65, len: [6.5, 8, 10] },
  ];
  const cyl = new THREE.CylinderGeometry(0.16 * S, 0.22 * S, 1, 5);
  cyl.translate(0, -0.5, 0);
  for (const d of legDefs) {
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(sx * 1.6 * S, -1.6 * S, d.z * S);
      hip.rotation.set(0, sx * d.yaw * -1, 0);
      body.add(hip);
      let parent = hip;
      const parts = [];
      const angles = [sx * 1.9, -sx * 1.3, -sx * 0.35];
      d.len.forEach((L, k) => {
        const seg = new THREE.Group();
        if (k > 0) seg.position.y = -d.len[k - 1] * S;
        seg.rotation.z = angles[k];
        const m = new THREE.Mesh(cyl, legMat);
        m.scale.set(1 - k * 0.25, L * S, 1 - k * 0.25);
        seg.add(m);
        parent.add(seg);
        parent = seg; parts.push(seg);
      });
      legs.push({ hip, parts, sx, base: angles.slice() });
    }
  }

  // wings
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.bezierCurveTo(1.2 * S, 2 * S, 1.6 * S, 8 * S, 0.6 * S, 11 * S);
  wingShape.bezierCurveTo(0, 11.6 * S, -1 * S, 10 * S, -1 * S, 6 * S);
  wingShape.bezierCurveTo(-1 * S, 3 * S, -0.5 * S, 1 * S, 0, 0);
  const wg = new THREE.ShapeGeometry(wingShape, 10);
  // remap UVs to texture
  const pos = wg.attributes.position, uv = wg.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) / S + 1.2) / 2.8, pos.getY(i) / S / 11.6);
  const wingTex = Tex.wing();
  const wingMat = new THREE.MeshBasicMaterial({
    map: wingTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.9,
    color: sp.wingSpots ? 0xd8c8b0 : sp.midge ? 0x8c8c98 : 0xffffff,
  });
  const blurMat = new THREE.MeshBasicMaterial({ color: 0xdde6ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
  const wings = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 1.2 * S, 3.0 * S, -1.0 * S);
    body.add(pivot);
    const w = new THREE.Mesh(wg, wingMat);
    w.rotation.set(-Math.PI / 2, 0, sx > 0 ? -1.9 : 1.9);
    pivot.add(w);
    const blurPivot = new THREE.Mesh(new THREE.CircleGeometry(11 * S, 16, sx > 0 ? -0.9 : Math.PI - 0.9, 1.8), blurMat);
    blurPivot.position.copy(pivot.position);
    blurPivot.visible = false;
    body.add(blurPivot);
    wings.push({ pivot, sx, blur: blurPivot });
  }
  // halteres
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(sph, light);
    h.scale.set(0.4 * S, 0.4 * S, 0.4 * S);
    h.position.set(sx * 2.2 * S, 2.6 * S, 2.6 * S);
    body.add(h);
  }

  // biting midge: hunched thorax, short proboscis/legs/abdomen, broad rounded wings
  if (sp.midge) {
    thorax.scale.set(4.0 * S, 4.6 * S, 4.4 * S); thorax.position.y = 1.5 * S;
    const hump = new THREE.Mesh(sph, dark); hump.scale.set(3.0 * S, 2.4 * S, 3.0 * S); hump.position.set(0, 4.0 * S, -1.2 * S); body.add(hump);
    head.position.set(0, -1.2 * S, -4.4 * S); head.scale.setScalar(0.95);
    prob.scale.set(1, 1, 0.28);
    head.children.forEach((c) => { if (c.isGroup && c !== prob) c.scale.setScalar(0.65); });
    abd.scale.set(1.05, 1.0, 0.62); abd.position.z = 2.8 * S;
    for (const L of legs) L.hip.scale.setScalar(0.62);
    for (const w of wings) {
      w.pivot.children[0].scale.set(1.9, 0.72, 1);
      w.pivot.position.y = 4.4 * S;
      w.blur.scale.setScalar(0.75); w.blur.position.y = 4.4 * S;
    }
  }

  let probFly = 0.5;
  // 全家出動: a big look-alike human head on the mosquito
  const face = sp.face ? Faces.byId(sp.face) : Faces.get('mosquito');
  if (face) {
    const r = [1.9 * S, 2.15 * S, 1.8 * S];
    hm.material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: Tex.skin(face.skin), roughness: 0.6, emissive: face.skin, emissiveIntensity: 0.1, transparent: ghost, opacity: ghost ? 0.7 : 1 });
    // palps would cover the face; antennae sprout from the top of the hair instead
    for (const pa of palps) pa.visible = false;
    for (const [ant, sx] of ants) { ant.position.set(sx * 0.75 * S, 1.75 * S, 0.1 * S); ant.rotation.set(-0.3, 0, -sx * 0.32); ant.scale.setScalar(0.6); }
    hm.scale.set(r[0], r[1], r[2]);
    for (const e of eyes) e.visible = false;
    head.add(buildFaceMask(face.tex, ellipsoidHead([0, 0, 0], r, -1)));
    head.add(buildHair(face, [0, 0, 0], r, -1));
    head.scale.multiplyScalar(2.3);
    prob.scale.multiplyScalar(0.55); prob.position.y = -1.3 * S;
    probFly = -0.7; // hang down from the mouth instead of across the face
  }

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.noThermal = false; } });
  for (const w of wings) w.pivot.traverse((o) => { if (o.isMesh) o.castShadow = false; });

  let t = 0;
  const bellyBase = new THREE.Color(sp.body);
  const bloodCol = new THREE.Color(0x9a0a14);
  const tmpC = new THREE.Color();
  return {
    root, body, head, prob, abd, segs, legs, wings, bellyMat, dark, hasFace: !!face,
    setOpacity(o) {
      root.traverse((m) => {
        if (!m.isMesh) return;
        m.material.transparent = true;
        if (m.material.userData.baseOpacity == null) m.material.userData.baseOpacity = m.material.opacity;
        m.material.opacity = m.material.userData.baseOpacity * o;
      });
    },
    update(dt, { flap = 1, blood = 0, landed = false, sucking = false, speed = 0 }) {
      t += dt;
      // wings
      const amp = landed ? 0.05 : 1.0;
      const f = landed ? 2 : 70 + speed * 30;
      for (const w of wings) {
        const a = Math.sin(t * f) * amp * flap;
        w.pivot.rotation.set(0, -w.sx * (landed ? 0.85 : 0.15 + a * 0.2), w.sx * (landed ? -0.1 : -a * 0.9));
        w.blur.visible = !landed && flap > 0.2;
      }
      // abdomen swell & redden
      const b = Math.min(1.6, blood);
      tmpC.copy(bellyBase).lerp(bloodCol, Math.min(1, b));
      bellyMat.color.copy(tmpC);
      bellyMat.emissive.setRGB(0.25 * Math.min(1, b) * (sucking ? 0.8 + 0.2 * Math.sin(t * 12) : 0.6), 0, 0);
      segs.forEach((m, i) => {
        const k = 1 + b * 0.9 * Math.sin((i / (segs.length - 1)) * Math.PI * 0.9 + 0.2);
        const r = m.userData.base * k;
        m.scale.x = r * 1.25; m.scale.y = r;
      });
      abd.rotation.x = 0.18 + (landed ? 0.25 : 0) + Math.sin(t * 3) * 0.03 + (sucking ? Math.sin(t * 8) * 0.04 : 0);
      prob.rotation.x = landed ? 1.1 : probFly;
      // legs dangle in flight, spread when landed
      for (const L of legs) {
        L.parts[0].rotation.z = L.base[0] * (landed ? 1.05 : 0.7);
        L.parts[1].rotation.z = L.base[1] * (landed ? 1.25 : 0.35) + (landed ? 0 : Math.sin(t * 4 + L.sx) * 0.05);
        L.parts[2].rotation.z = L.base[2] * (landed ? 0.2 : 0.6);
        L.hip.rotation.x = landed ? 0 : 0.6;
      }
    },
  };
}
