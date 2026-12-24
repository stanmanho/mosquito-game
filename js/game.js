import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { FX } from './fx.js';
import { Hazards } from './hazards.js';
import { buildStage } from './stages.js';
import { Player, applyPerk } from './player.js';
import { buildMosquito } from './mosquito.js';
import { SPECIES, PERKS, STAGES, RANKS, RANK_MULT, RANK_TITLES, MISSIONS, MISSION_TEXT } from './data.js';
import { clamp, damp, rand, pick, closestOnSegment } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _v = V(), _v2 = V();

const DEATH_MSG = {
  hand: '啪！被一巴掌拍扁了', clap: '啪！被雙手夾扁了', electric: '滋滋滋！被電焦了', spray: '吸入殺蟲劑，中毒身亡',
  smoke: '被煙燻昏了', stomp: '被一腳踩扁了', dragonfly: '被蜻蜓抓走吃掉了', queen: '被蜻蜓女王撕碎了', bat: '被蝙蝠一口吞下',
  frog: '被青蛙舌頭捲走了', jumper: '被跳蛛撲殺', flame: '被火燒焦了', hood: '被抽油煙機絞碎', fog: '在殺蟲煙霧中窒息', paper: '被黏蠅紙黏死了', gecko: '被壁虎一口吞掉', spider: '成了蜘蛛的晚餐', blade: '被電風扇葉片打爛', other: '陣亡',
};
const SAVE_KEY = 'mosquito.save.v1';

export class Game {
  constructor(ui) {
    this.ui = ui;
    this.audio = new AudioEngine();
    this.input = new Input();
    this.save = this.loadSave();
    this.quality = this.save.settings.quality >= 0 ? this.save.settings.quality : this.autoQuality();
    this.state = 'title';
    this.timeScale = 1;
    this.assist = 1;
    this.tint = { smoke: 0, spray: 0, uv: 0, dmg: 0 };
    this.threats = new Set();
    this.camShake = 0;
    this.t = 0;
    this.initRenderer();
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x05060c, 0.12);
    this.scene.background = new THREE.Color(0x05060c);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.25;
    this.camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.004, 40);
    this.fx = new FX(this.scene);
    this.hazards = new Hazards(this);
    this.initComposer();
    this.applySettings();
    addEventListener('resize', () => this.resize());
    this.resize();
    this.clock = new THREE.Clock();
    this.fpsAcc = 0; this.fpsN = 0; this.fpsLowT = 0;
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------ setup
  autoQuality() {
    const touch = 'ontouchstart' in window;
    return touch ? 1 : 2;
  }
  initRenderer() {
    const canvas = document.getElementById('c');
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.15;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
  }
  initComposer() {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.quality >= 1 ? 4 : 0 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }
  pixelRatio() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const caps = [1, 1.5, 2];
    return Math.min(dpr, caps[this.quality]) * (this.dynScale || 1);
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.pixelRatio();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w * pr * 0.5, h * pr * 0.5);
    this.fx.setScale(this.renderer, this.camera);
  }
  applySettings() {
    const s = this.save.settings;
    this.input.sens = s.sens;
    this.input.invert = s.invert;
    this.audio.setVolume(s.volume);
    this.audio.musicOn = s.music;
    this.audio.setMusicVolume(s.musicVol ?? 0.7);
    this.bloom.enabled = this.quality >= 1;
    this.renderer.shadowMap.enabled = true;
  }

  loadSave() {
    const def = { best: {}, unlocked: SPECIES.map((x) => x.id), cleared: [], fails: {}, settings: { sens: 1, invert: false, quality: -1, volume: 0.8, music: true, tutorial: true }, plays: 0 };
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (s) { const r = { ...def, ...s, settings: { ...def.settings, ...(s.settings || {}) } }; for (const id of def.unlocked) if (!r.unlocked.includes(id)) r.unlocked.push(id); return r; }
    } catch {}
    return def;
  }
  writeSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch {}
  }

  // ------------------------------------------------------------ stage lifecycle
  unloadStage() {
    if (this.stage) {
      this.scene.remove(this.stage.group);
      this.stage.group.traverse((o) => { if (o.isMesh) { o.geometry?.dispose?.(); } });
    }
    for (const h of this.humans || []) this.scene.remove(h.icon);
    if (this.player) this.player.dispose();
    if (this.showcase) { this.scene.remove(this.showcase.root); this.showcase = null; }
    for (const h of this.hotspots || []) h.sprite.parent?.remove(h.sprite);
    this.hazards.clear();
    this.fx.clear();
    this.stage = null; this.human = null; this.humans = []; this.player = null; this.hotspots = [];
    if (this.thermal) this.setThermal(false);
  }

  loadStage(i) {
    this.unloadStage();
    this.stageIndex = i;
    this.stageDef = STAGES[i];
    this.stage = buildStage(this, i);
    this.human = this.stage.human;
    this.humans = this.stage.humans;
    this.scene.fog.density = this.stage.fog ?? 0.08;
  }

  // Title / species preview background
  showAttract(stageIdx = 0, speciesIdx = 0) {
    if (!this.stage || this.stageIndex !== stageIdx || this.state === 'playing') this.loadStage(stageIdx);
    this.state = 'title';
    this.setShowcase(speciesIdx);
    this.attractT = 0;
    this.audio.playMusic('menu');
    this.ui.hud(false);
  }
  setShowcase(idx) {
    this.showcaseIdx = idx;
    if (this.showcase) this.scene.remove(this.showcase.root);
    this.showcase = buildMosquito(SPECIES[idx]);
    this.showcase.blood = 0;
    this.scene.add(this.showcase.root);
  }

  startStage(stageIdx, speciesIdx) {
    this.loadStage(stageIdx);
    this.species = SPECIES[speciesIdx];
    this.speciesIdx = speciesIdx;
    this.player = new Player(this, this.species);
    this.player.reset(this.stage.spawn);
    this.lives = 3;
    // "never give up" helper: each failed try on this stage (max 3) adds time, lowers the
    // target a bit and slows enemy wind-ups. Clearing the stage resets it.
    this.save.fails = this.save.fails || {};
    this.helpLv = Math.min(3, this.save.fails[stageIdx] || 0);
    this.target = Math.round(this.stageDef.target * (1 - 0.07 * this.helpLv));
    this.timeLeft = this.stageDef.time + 20 * this.helpLv;
    this.overtimeUsed = false;
    this.tickSec = 99;
    this.score = { blood: 0, bites: 0, dodges: 0, deaths: 0, combo: 0, maxCombo: 0, near: 0 };
    this.comboMult = 1;
    this.levelMarks = [0.25, 0.5, 0.75];
    this.level = 1;
    this.perksTaken = [];
    this.exitOpen = false;
    this.assist = 1 + 0.08 * this.helpLv;
    this.threats.clear();
    this.nearCd = 0;
    this.hotspots = [];
    for (let k = 0; k < 3; k++) this.spawnHotspot();
    this.mis = { parts: new Set(), selfslap: 0, dew: 0, near: 0, gulp: 0, greedy: 0 };
    this.missions = (MISSIONS[stageIdx] || []).map(([k, n]) => ({ k, n, done: false, text: MISSION_TEXT[k](n) }));
    this.ui.missions(this.missions);
    this.spawnDew(3);
    this.suckTipShown = false;
    this.state = 'playing';
    this.timeScale = 1;
    this.ui.hud(true);
    this.ui.setSkill(this.species.skill);
    this.audio.init();
    this.audio.ambient(this.stageDef.ambient);
    this.audio.tension = 0;
    this.audio.playMusic(this.stageDef.boss ? (stageIdx === STAGES.length - 1 ? 'final' : 'boss') : 'stage', { shift: [0, 3, -2, 5, 2, 0, -3, 0][stageIdx] || 0 });
    this.tutorialStep = this.save.settings.tutorial && stageIdx === 0 ? 0 : 99;
    this.tutT = 0;
    this.save.plays++;
    this.writeSave();
    this.phase = 1;
    this.ui.boss(this.stage.boss || null);
    this.ui.bigText(this.stageDef.name, 'stage');
    if (this.stage.boss) { setTimeout(() => this.state === 'playing' && this.ui.toast(this.stage.boss.sub, 'exit'), 1800); this.audio.sfx('boss'); }
    if (this.helpLv) setTimeout(() => this.state === 'playing' && this.ui.toast(`第 ${this.helpLv + 1} 次挑戰：多給你 ${20 * this.helpLv} 秒，目標降到 ${this.target} μL，敵人也變慢了！`, 'skill'), this.stage.boss ? 4200 : 2000);
    this.camera.position.copy(this.player.pos).add(V(0, 0.1, 0.3));
  }

  // ------------------------------------------------------------ hotspots
  spawnHotspot() {
    const h = pick(this.humans);
    const skin = h.colliders.filter((c) => c.skin);
    let best = null, bestS = -1e9;
    for (let i = 0; i < 24; i++) {
      const c = pick(skin);
      const t = rand(0.15, 0.85);
      const a = _v.lerpVectors(c.aW, c.bW, t).clone();
      const axis = _v2.subVectors(c.bW, c.aW);
      let n = V(rand(-1, 1), rand(-1, 1), rand(-1, 1));
      if (axis.lengthSq() > 1e-6) { axis.normalize(); n.addScaledVector(axis, -n.dot(axis)); }
      n.normalize();
      const p = a.clone().addScaledVector(n, c.r);
      // reject covered / blocked
      if (this.blanketCovers(p)) continue;
      const probe = p.clone().addScaledVector(n, 0.03);
      let blocked = false;
      for (const bx of this.stage.colliders) if (bx.containsPoint(probe)) { blocked = true; break; }
      for (const o of h.colliders) {
        if (o === c) continue;
        const q = closestOnSegment(probe, o.aW, o.bW, V());
        if (q.distanceTo(probe) < o.r + 0.01) { blocked = true; break; }
      }
      if (blocked) continue;
      if (this.hotspots.some((x) => x.worldPos().distanceTo(p) < 0.15)) continue;
      const s = n.y * 0.8 + rand(0, 0.5) + (c.part === 'neck' || c.part === 'head' ? 0.2 : 0);
      if (s > bestS) { bestS = s; best = { c, p, n }; }
    }
    if (!best) return;
    const { c, p } = best;
    c.bone.updateMatrixWorld(true);
    const local = c.bone.worldToLocal(p.clone());
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fx.add.mat.uniforms.uTex.value, color: 0xff2a3a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sprite.scale.setScalar(0.06);
    sprite.position.copy(local);
    c.bone.add(sprite);
    const hs = { c, human: h, local, sprite, amount: 12 + rand(0, 6), t: rand(0, 6), worldPos: () => c.bone.localToWorld(local.clone()) };
    this.hotspots.push(hs);
  }
  hotspotMul(pos) {
    for (const h of this.hotspots) {
      if (h.worldPos().distanceTo(pos) < 0.06) {
        h.active = true;
        return 1.8;
      }
    }
    return 1;
  }
  blanketCovers(p) {
    for (const hf of this.stage.heightfields) {
      if (p.x > hf.x0 - 0.02 && p.x < hf.x1 + 0.02 && p.z > hf.z0 - 0.02 && p.z < hf.z1 + 0.02 && p.y < hf.heightAt(p.x, p.z) + 0.01) return true;
    }
    return false;
  }

  // ------------------------------------------------------------ events
  onThreat(a) {
    this.threats.add(a);
    const p = this.player;
    if (!p || p.dead) return;
    const near = a.target && a.target.distanceTo(p.pos) < 0.4;
    if (near || (a.type === 'racket' || a.type === 'spray')) {
      this.audio.sfx('warn');
      const msg = { slap: '要被拍了！快起飛！', swat: '小心！手揮過來了！', clap: '雙手合擊！快閃！', racket: '電蚊拍出動！保持距離！', spray: '殺蟲劑！快逃離噴霧！', twitch: '腳要動了！', gecko: '壁虎要吐舌頭了！', stomp: '要被踩了！快升高！', dragonfly: '蜻蜓俯衝！快閃！', queen: '女王俯衝！閃避！', bat: '蝙蝠撲過來了！', frog: '青蛙要吐舌頭！', jumper: '跳蛛要撲過來了！' }[a.type] || '危險！';
      this.ui.warn(msg, a.type === 'racket' || a.type === 'spray' ? 1.6 : a.windup);
      if (p.state === 'landed' && (a.type === 'slap' || a.type === 'twitch')) {
        this.slowmo(0.35, 0.55);
        this.ui.shakeHint(this.input.motionOK);
      }
    }
  }
  onThreatEnd(a) { this.threats.delete(a); }
  slowmo(scale, dur) { this.timeScale = scale; this.slowT = dur; }

  onLand(L) {
    this.audio.sfx('bite');
    this.ui.toast(`降落在${L.col.info.name}！按住吸血`, 'land');
    if (!this.suckTipShown) { this.suckTipShown = true; setTimeout(() => this.player?.state === 'landed' && this.ui.toast('吸血時往前傾＝貪吸 (快但很痛)，往後傾＝輕吸 (慢但安靜)', 'skill'), 1200); }
    this.landSucked = 0;
    this.landHit = false;
    this.bitStarted = false;
    if (this.tutorialStep === 1) this.nextTutorial();
  }
  onTakeoff() {
    if (this.landSucked >= 3 && !this.landHit) {
      this.score.combo++;
      this.score.maxCombo = Math.max(this.score.maxCombo, this.score.combo);
      this.comboMult = Math.min(2.5, 1 + 0.2 * this.score.combo);
      if (this.score.combo >= 1) { this.ui.toast(`成功脫身！連擊 ×${this.comboMult.toFixed(2)}`, 'combo'); this.audio.sfx('combo'); }
    }
    this.landSucked = 0;
  }
  onSuck(gained, L) {
    if (!this.bitStarted) {
      this.bitStarted = true;
      this.score.bites++;
      this.audio.sfx('slurp');
      L.human.addWelt(L.col, L.localPos.clone().addScaledVector(L.localN, -0.012 * this.player.size));
      this.mis.parts.add(L.col.part);
      this.checkMissions();
      if (this.tutorialStep === 2) this.nextTutorial();
    }
    this.landSucked += gained;
    if (this.landSucked > this.mis.gulp) { this.mis.gulp = this.landSucked; if (Math.floor(this.landSucked) !== Math.floor(this.landSucked - gained)) this.checkMissions(); }
    const over = this.player.blood > this.target;
    this.score.blood += gained * 10 * this.comboMult * (over ? 1.5 : 1);
    if (Math.random() < 0.05) this.fx.blood(this.player.pos, 1);
    for (const h of this.hotspots) if (h.active) { h.amount -= gained; h.active = false; }
    const depleted = this.hotspots.filter((h) => h.amount <= 0);
    for (const h of depleted) { h.sprite.parent?.remove(h.sprite); this.hotspots.splice(this.hotspots.indexOf(h), 1); this.spawnHotspot(); this.ui.toast('血管熱點吸乾了！新的熱點出現'); }
    const g = this.player.growth;
    if (this.levelMarks.length && g >= this.levelMarks[0]) {
      this.levelMarks.shift();
      this.levelUp();
    }
    if (this.stage.boss && this.phase < 3 && g >= this.phase / 3) {
      this.phase++;
      this.audio.sfx('boss');
      this.shakeCam(0.5);
      this.stage.onPhase?.(this.phase, this);
      this.ui.toast(`第 ${this.phase} 階段！`, 'near');
    }
    if (!this.exitOpen && g >= 1) {
      this.exitOpen = true;
      this.stage.exitMesh.visible = true;
      this.audio.sfx('clear');
      this.ui.bigText('吸飽了！', 'full');
      this.ui.toast('飛向綠色出口逃脫，或繼續吸血賺 1.5 倍分數', 'exit');
    }
  }
  greedyGain(v) {
    const before = Math.floor(this.mis.greedy);
    this.mis.greedy += v;
    if (Math.floor(this.mis.greedy) !== before) this.checkMissions();
  }
  onItch(h, at) {
    if (this.state !== 'playing') return;
    this.score.blood += 150;
    this.score.itch = (this.score.itch || 0) + 1;
    this.ui.toast('他癢到抓狂！+150｜3.5 秒內不會攻擊', 'combo');
    this.fx.puff(at, 0xc8ff5a, 8);
  }
  onSelfSlap(h, at) {
    this.mis.selfslap++;
    this.score.selfSlap = (this.score.selfSlap || 0) + 1;
    this.score.blood += 250;
    this.ui.bigText('啪！他打到自己了！', 'full');
    this.ui.toast('人類自打 +250｜他痛得停手了，趁現在！', 'combo');
    this.slowmo(0.35, 0.4);
    this.checkMissions();
  }
  missionValue(m) {
    const M = this.mis;
    switch (m.k) {
      case 'parts': return M.parts.size;
      case 'selfslap': return M.selfslap;
      case 'dew': return M.dew;
      case 'near': return M.near;
      case 'gulp': return M.gulp;
      case 'greedy': return M.greedy;
      case 'nodeath': return this.player && this.player.growth >= 1 && this.score.deaths === 0 ? 1 : 0;
    }
    return 0;
  }
  checkMissions() {
    if (!this.missions) return;
    for (const m of this.missions) {
      if (m.done) continue;
      if (this.missionValue(m) >= m.n) {
        m.done = true;
        this.audio.sfx('level');
        this.ui.toast('★ 任務達成：' + m.text, 'exit');
        this.ui.missions(this.missions);
      }
    }
  }

  // Hidden dew drops tucked near furniture: heal + mission progress.
  spawnDew(n) {
    this.dews = [];
    const S = this.stage, B = S.bounds;
    const cands = [];
    const tmp = new THREE.Box3();
    for (let i = 0; i < 500 && cands.length < 80; i++) {
      const p = V(rand(B.min.x + 0.3, B.max.x - 0.3), rand(0.12, Math.min(2.2, B.max.y - 0.3)), rand(B.min.z + 0.3, B.max.z - 0.3));
      let inside = false, near = 0;
      for (const b of S.colliders) {
        tmp.copy(b).expandByScalar(0.06);
        if (tmp.containsPoint(p)) { inside = true; break; }
        if (b.distanceToPoint(p) < 0.25) near++;
      }
      if (inside || !near) continue;
      if (this.humans.some((h) => h.chestPos(V()).distanceTo(p) < 0.8)) continue;
      if (this.hazards.list.some((h) => h.pos && h.pos.distanceTo(p) < 0.6)) continue;
      if (p.distanceTo(S.spawn.pos) < 1.0) continue;
      cands.push(p);
    }
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xbff4ff, emissive: 0x4ad8ff, emissiveIntensity: 0.9, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85 });
    const geo = new THREE.SphereGeometry(0.022, 16, 12);
    for (let k = 0; k < n && cands.length; k++) {
      // pick the candidate farthest from already chosen drops
      let best = 0, bestD = -1;
      cands.forEach((c, i) => { const d = Math.min(9, ...this.dews.map((w) => w.pos.distanceTo(c))); if (d > bestD) { bestD = d; best = i; } });
      const pos = cands.splice(best, 1)[0];
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(1, 1.25, 1);
      m.position.copy(pos);
      m.userData.heat = 0.7;
      S.group.add(m);
      this.dews.push({ pos, mesh: m, t: rand(0, 6) });
    }
  }
  updateDew(dt) {
    const p = this.player;
    for (const d of this.dews) {
      if (d.taken) continue;
      d.t += dt;
      d.mesh.position.y = d.pos.y + Math.sin(d.t * 2) * 0.015;
      d.mesh.rotation.y += dt;
      if (Math.random() < dt * 3) this.fx.glow(d.mesh.position, 0x6ae0ff, 0.05, 0.5);
      if (!p.dead && p.pos.distanceTo(d.mesh.position) < 0.07 + p.radius) {
        d.taken = true;
        d.mesh.visible = false;
        p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.35);
        this.score.blood += 100;
        this.mis.dew++;
        this.audio.sfx('dew');
        this.fx.puff(d.mesh.position, 0x9fe8ff, 14);
        this.ui.toast(`找到露珠！生命回復｜${this.mis.dew}/${this.dews.length}`, 'skill');
        this.checkMissions();
      }
    }
  }

  levelUp() {
    this.level++;
    this.audio.sfx('level');
    this.fx.puff(this.player.pos, 0xff4060, 20);
    const avail = PERKS.filter((p) => !this.perksTaken.includes(p.id) || ['armor', 'suck', 'speed'].includes(p.id));
    const choices = [];
    while (choices.length < 3 && avail.length) choices.push(avail.splice(Math.floor(Math.random() * avail.length), 1)[0]);
    this.state = 'perk';
    this.input.clear();
    this.ui.showPerks(this.level, choices, (perk) => {
      applyPerk(this.player, perk.id);
      this.audio.sfx('perk');
      this.perksTaken.push(perk.id);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 25);
      this.state = 'playing';
      this.input.clear();
      this.ui.toast(`獲得「${perk.name}」`, 'skill');
    });
  }
  onDodge() { if (this.tutorialStep === 3) this.nextTutorial(); }
  nearMiss(pos) {
    if (this.nearCd > 0 || !this.player || this.player.dead) return;
    this.nearCd = 0.6;
    this.score.dodges++;
    if (this.mis) { this.mis.near++; this.checkMissions(); }
    this.audio.sfx('near');
    this.ui.toast('驚險閃過！+150', 'near');
    this.slowmo(0.4, 0.2);
    this.fx.puff(this.player.pos, 0xffffff, 8);
  }
  hitPlayer(dmg, type, src) {
    const p = this.player;
    if (!p || p.dead || this.state !== 'playing') return;
    if (p.invuln > 0) { this.nearMiss(src); return; }
    if (p.cloaked && Math.random() < 0.5) { this.nearMiss(src); return; }
    if (p.shield && dmg >= 20) {
      p.shield = false; p.skillT = 0;
      this.ui.toast('幾丁裝甲抵擋了攻擊！', 'skill');
      this.audio.sfx('hit'); p.invuln = 1;
      if (p.state === 'landed') p.takeoff(1.4);
      return;
    }
    if (type === 'electric') dmg *= 1 - p.mods.insul;
    this.audio.sfx('hit');
    this.shakeCam(0.4);
    this.fx.blood(p.pos, 14);
    if (p.state === 'landed') { this.landHit = true; this.score.combo = 0; this.comboMult = 1; p.takeoff(1.2); }
    if (p.state === 'stuck' && type !== 'spider') this.releaseWeb(p.stuckIn);
    p.ext.addScaledVector(_v.subVectors(p.pos, src).normalize(), 1.4);
    p.invuln = 0.9;
    this.hurt(dmg, type);
  }
  hurt(dmg, type) {
    const p = this.player;
    if (!p || p.dead) return;
    p.hp -= dmg;
    this.tint.dmg = Math.min(1, this.tint.dmg + dmg / 60);
    if (p.hp <= 0) this.killPlayer(type);
  }
  knockOff(dmg) {
    const p = this.player;
    if (p.state !== 'landed') return;
    this.landHit = true;
    p.takeoff(1.8);
    this.ui.toast('被甩下來了！');
    this.hurt(dmg, 'other');
  }
  killPlayer(type) {
    const p = this.player;
    p.hp = 0;
    p.die();
    this.lives--;
    this.score.deaths++;
    this.score.combo = 0; this.comboMult = 1;
    const lost = p.blood * 0.2;
    p.blood -= lost;
    this.score.blood = Math.max(0, this.score.blood - lost * 10);
    this.audio.sfx('death');
    this.ui.bigText(DEATH_MSG[type] || DEATH_MSG.other, 'death');
    this.ui.toast(this.lives > 0 ? `剩餘 ${this.lives} 條蚊命` : '沒有蚊命了…');
    this.assist = Math.min(1.5, this.assist + 0.12);
    this.respawnT = 2.4;
    for (const hh of this.humans || []) hh.alert = Math.max(hh.o.hunter ? 40 : 0, hh.alert - 40);
    this.ui.warnOff();
  }
  stickWeb(web) {
    const p = this.player;
    if (p.state !== 'fly') return;
    p.state = 'stuck'; p.stuckIn = web; p.escape = 0;
    p.vel.set(0, 0, 0); p.ext.set(0, 0, 0);
    this.audio.sfx('stuck');
    this.ui.bigText(`黏在${web.name || '蜘蛛網'}上了！`, 'death');
    this.ui.setStuck(0, true, this.input.motionOK);
  }
  releaseWeb(web) {
    const p = this.player;
    if (!p || p.state !== 'stuck') return;
    p.state = 'fly'; p.stuckIn = null;
    p.ext.copy(web.normal).multiplyScalar(1.5);
    p.invuln = Math.max(p.invuln, 0.8);
    web.immune = 1.5;
    this.ui.setStuck(0, false);
    if (!p.dead) this.ui.toast('掙脫了！');
  }
  onHumanWake() {
    this.stage.onWake?.();
    this.ui.bigText('人類醒來了！', 'death');
    this.audio.sfx('warn');
  }
  onHumanSleep() { this.stage.onSleep?.(); this.ui.toast('人類又睡著了…'); }
  shakeCam(a) { this.camShake = Math.max(this.camShake, a); }

  nextTutorial() { this.tutorialStep++; this.tutT = 0; this.showTutorial(); }
  showTutorial() {
    const tilt = this.input.mode === 'tilt';
    const msgs = [
      tilt ? '傾斜 iPad 控制飛行方向，按住右下「衝刺」加速、左側按住可懸停' : '左側拖曳搖桿控制方向，按住右下「衝刺」加速',
      '人類的呼吸 (白色氣流) 與紅色熱點會指引你。飛到露出的皮膚上就會降落',
      '按住「吸血」吸血！頭上出現紅色「!」時，立刻放開並起飛',
      '危險時搖晃 iPad 或按「閃避」可以緊急閃避並短暫無敵',
      '吸飽血後出口會開啟。善用「技能」與「熱感」視覺！',
    ];
    if (this.tutorialStep < msgs.length) this.ui.tutorial(msgs[this.tutorialStep]);
    else { this.ui.tutorial(null); this.save.settings.tutorial = false; this.writeSave(); }
  }

  setThermal(on) {
    this.thermal = on;
    this.fx.thermal = on;
    if (!this._tmats) {
      const stops = [[0, 0x0e0838], [0.3, 0x341a86], [0.45, 0xa01f7c], [0.6, 0xff4d1a], [0.8, 0xffb000], [1, 0xfff4b0]];
      this._tmats = [];
      for (let i = 0; i <= 10; i++) {
        const h = i / 10;
        let c = new THREE.Color(stops[0][1]);
        for (let k = 1; k < stops.length; k++) {
          if (h <= stops[k][0]) { const [h0, c0] = stops[k - 1], [h1, c1] = stops[k]; c = new THREE.Color(c0).lerp(new THREE.Color(c1), (h - h0) / (h1 - h0)); break; }
        }
        this._tmats.push(new THREE.MeshBasicMaterial({ color: c, fog: true }));
      }
    }
    const skip = new Set();
    this.player?.model.root.traverse((o) => skip.add(o));
    this.scene.traverse((m) => {
      if (!m.isMesh || skip.has(m)) return;
      if (on) {
        if (m.userData.faceMask) { m.visible = false; return; }
        if (m.userData.orig) return;
        m.userData.orig = m.material;
        const h = clamp(m.userData.heat ?? (m.material.color && m.material.color.r > 0.8 && m.material.color.g < 0.5 ? 1 : 0.05), 0, 1);
        m.material = this._tmats[Math.round(h * 10)];
      } else if (m.userData.faceMask) m.visible = true;
      else if (m.userData.orig) {
        m.material = m.userData.orig; m.userData.orig = null;
      }
    });
    this.scene.background.set(on ? 0x07041c : 0x05060c);
    this.ui.setThermal(on);
  }

  // ------------------------------------------------------------ end of stage
  endStage(cleared, escaped) {
    if (this.state === 'results') return;
    this.state = 'results';
    this.audio.stopMusic();
    this.audio.setBuzz(0);
    this.audio.setHeart(0);
    this.ui.warnOff();
    const s = this.score;
    const def = this.stageDef;
    const rows = [];
    const bloodPts = Math.round(s.blood);
    const bites = s.bites * 30;
    const dodges = s.dodges * 150;
    const timeB = cleared ? Math.floor(this.timeLeft) * 5 : 0;
    const escB = escaped ? 500 : 0;
    const noDeath = cleared && s.deaths === 0 ? 500 : 0;
    const pen = s.deaths * 300;
    this.checkMissions();
    if (this.missions) for (const m of this.missions) if (m.k === 'nodeath' && cleared && s.deaths === 0) m.done = true;
    const misDone = (this.missions || []).filter((m) => m.done).length;
    const misPts = misDone * 400;
    rows.push(['吸血量 (含連擊加成)', `${Math.round(this.player.blood)} / ${this.target} μL`, bloodPts]);
    rows.push(['叮咬次數', `${s.bites} 次`, bites]);
    rows.push(['驚險閃避', `${s.dodges} 次`, dodges]);
    rows.push(['剩餘時間', cleared ? `${Math.floor(this.timeLeft)} 秒` : '—', timeB]);
    rows.push(['成功逃脫', escaped ? '是' : '否', escB]);
    rows.push(['零死亡', s.deaths === 0 ? '是' : `陣亡 ${s.deaths} 次`, noDeath - pen]);
    rows.push(['挑戰任務', `${misDone} / ${(this.missions || []).length}`, misPts]);
    const total = Math.max(0, bloodPts + bites + dodges + timeB + escB + noDeath - pen + misPts);
    const base = def.target * 10; // ranks always judged on the full target
    let ri = 0;
    for (let i = RANKS.length - 1; i >= 0; i--) if (total >= RANK_MULT[i] * base) { ri = i; break; }
    if (!cleared) ri = Math.min(ri, 1);
    const rank = RANKS[ri];
    // save
    const prev = this.save.best[this.stageIndex];
    const newBest = !prev || total > prev.score;
    if (newBest) this.save.best[this.stageIndex] = { score: total, rank, species: this.species.id };
    else if (RANKS.indexOf(rank) > RANKS.indexOf(prev.rank)) prev.rank = rank;
    if (cleared && !this.save.cleared.includes(this.stageIndex)) this.save.cleared.push(this.stageIndex);
    this.save.fails = this.save.fails || {};
    this.save.fails[this.stageIndex] = cleared ? 0 : (this.save.fails[this.stageIndex] || 0) + 1;
    this.save.missions = this.save.missions || {};
    const prevM = this.save.missions[this.stageIndex] || [];
    this.save.missions[this.stageIndex] = (this.missions || []).map((m, i) => !!(m.done || prevM[i]));
    const unlocks = [];
    const short = cleared ? 0 : Math.max(0, Math.ceil(this.target - this.player.blood));
    this.writeSave();
    this.ui.showResults({
      cleared, escaped, rows, total, rank, title: RANK_TITLES[rank], newBest, unlocks,
      stageName: def.name, short, helpNext: !cleared && this.helpLv < 3, missions: this.missions, species: this.species, maxCombo: s.maxCombo, hasNext: this.stageIndex < STAGES.length - 1 && cleared,
    });
    this.audio.sfx(cleared ? 'clear' : 'death');
    this.audio.jingle(cleared ? 'win' : 'lose');
    this.audio.playMusic('menu', { delay: 2.6 });
  }

  // ------------------------------------------------------------ main loop
  frame() {
    let rdt = Math.min(0.05, this.clock.getDelta());
    this.t += rdt;
    // adaptive resolution
    this.fpsAcc += rdt; this.fpsN++;
    if (this.fpsAcc > 2) {
      const fps = this.fpsN / this.fpsAcc;
      this.fpsAcc = 0; this.fpsN = 0;
      if (fps < 38 && (this.dynScale || 1) > 0.6) { this.dynScale = (this.dynScale || 1) - 0.15; this.resize(); }
      else if (fps > 57 && (this.dynScale || 1) < 1) { this.dynScale = Math.min(1, (this.dynScale || 1) + 0.05); this.resize(); }
    }
    if (this.slowT > 0) { this.slowT -= rdt; if (this.slowT <= 0) this.timeScale = 1; }
    const dt = rdt * (this.state === 'playing' ? this.timeScale : 1);
    this.input.update(rdt);
    if (this.input.pop('pause') && (this.state === 'playing')) this.ui.pause(true);
    if (this.input.pop('calibrate')) { this.input.calibrate(); this.ui.toast('已校正水平'); }

    if (this.state === 'playing') this.updatePlaying(dt, rdt);
    else if (this.state === 'title') this.updateAttract(rdt);
    else if (this.state === 'perk' || this.state === 'paused' || this.state === 'results') {
      // keep the scene alive but frozen-ish
      if (this.stage) for (const u of this.stage.updaters) u(rdt * 0.2, this.t);
    }
    this.updateTint(rdt);
    this.composer.render();
  }

  updateAttract(dt) {
    if (!this.stage) return;
    this.attractT += dt;
    const a = this.stage.attract;
    const t = this.attractT * 0.12;
    const cam = this.camera;
    const center = a.look;
    const off = a.pos.clone().sub(center);
    off.applyAxisAngle(V(0, 1, 0), Math.sin(t) * 0.5);
    cam.position.copy(center).add(off);
    cam.lookAt(center);
    cam.fov = 50; cam.updateProjectionMatrix();
    for (const u of this.stage.updaters) u(dt, this.t);
    this.hazards.list.forEach((h) => h.update(dt, this, this.dummyPlayer()));
    for (const hh of this.humans) hh.update(dt, null);
    this.fx.update(dt, (x, y, z) => this.hazards.windAt(V(x, y, z)));
    if (this.showcase) {
      const s = this.showcase;
      const fwd = V(); cam.getWorldDirection(fwd);
      const right = V().crossVectors(fwd, cam.up).normalize();
      const p = cam.position.clone().addScaledVector(fwd, 0.16).addScaledVector(right, this.ui.wide ? 0.055 : 0).add(V(0, -0.012 + Math.sin(this.attractT * 1.3) * 0.004, 0));
      s.root.position.copy(p);
      s.root.lookAt(cam.position.clone().addScaledVector(right, s.hasFace ? 0.12 : 0.6).add(V(0, 0.02, 0)));
      s.root.rotateY(Math.PI + Math.sin(this.attractT * 0.5) * 0.4);
      s.root.scale.setScalar(1.6);
      s.update(dt, { blood: 0.2 + Math.sin(this.attractT * 0.4) * 0.2, speed: 0.5 });
    }
  }
  dummyPlayer() {
    return this._dummy || (this._dummy = { dead: true, pos: V(0, -100, 0), vel: V(), ext: V(), mods: { resist: 0, insul: 0 }, radius: 0.01, state: 'none', slowMul: 1 });
  }

  updatePlaying(dt, rdt) {
    const p = this.player, h = this.human, inp = this.input;
    this.nearCd -= rdt;
    // timer
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      // overtime: close enough (75%+) gets one extra 25 s
      if (!this.overtimeUsed && p.blood < this.target && p.blood >= this.target * 0.75 && !p.dead) {
        this.overtimeUsed = true; this.timeLeft = 25; this.tickSec = 99;
        this.ui.bigText('延長賽！再 25 秒', 'full');
        this.ui.toast(`只差 ${Math.ceil(this.target - p.blood)} μL，衝啊！`, 'near');
        this.audio.sfx('overtime');
      } else { this.timeLeft = 0; this.endStage(p.blood >= this.target, false); return; }
    }
    if (this.timeLeft < 10.5) {
      const sec = Math.ceil(this.timeLeft);
      if (sec !== this.tickSec) { this.tickSec = sec; this.audio.sfx(sec <= 3 ? 'tick2' : 'tick'); }
    }
    if (inp.pop('thermal')) this.setThermal(!this.thermal);
    // light / visibility
    let light = this.stage.ambientLight;
    for (const s of this.stage.lightSources) {
      const d = s.pos.distanceTo(p.pos);
      if (d < s.radius) light += s.intensity * Math.pow(1 - d / s.radius, 2);
    }
    p.visibility = clamp(light * (0.55 + 0.45 * p.size), 0, 1.3) * (p.cloaked ? 0.05 : 1);

    p.update(dt, inp);
    for (const hh of this.humans) hh.update(dt, p);
    for (const u of this.stage.updaters) u(dt, this.t);
    this.hazards.update(dt);
    this.fx.update(dt, (x, y, z) => this.hazards.windAt(V(x, y, z)));

    // atmosphere: dust motes around the player, boost trail
    this._dustT = (this._dustT || 0) + dt;
    while (this._dustT > 0.06) {
      this._dustT -= 0.06;
      const q = p.pos.clone().add(V(rand(-0.8, 0.8), rand(-0.5, 0.6), rand(-0.8, 0.8)));
      this.fx.add.emit({ pos: q, vel: V(rand(-0.01, 0.01), rand(-0.004, 0.01), rand(-0.01, 0.01)), life: rand(3, 6), size: rand(0.0015, 0.003), color: new THREE.Color(0xfff1d6), alpha: 0.5, fade: 'inout', drag: 0.2, wind: 0.3 });
    }
    if (p.boosting && !p.dead) {
      const back = p.pos.clone().addScaledVector(p.dir, -0.02 * p.size);
      this.fx.trail(back, p.cloaked ? 0x9080ff : 0xffd0d8);
    }

    this.updateDew(dt);
    // hotspots pulse
    for (const hs of this.hotspots) {
      hs.t += dt;
      const s = 0.05 + Math.sin(hs.t * 4) * 0.012;
      hs.sprite.scale.setScalar(s * (this.thermal ? 1.5 : 1));
      hs.sprite.material.opacity = 0.55 + Math.sin(hs.t * 4) * 0.25;
    }

    // exit
    if (this.exitOpen) {
      const e = this.stage.exitMesh;
      e.rotation.z += dt;
      e.scale.setScalar(1 + Math.sin(this.t * 4) * 0.08);
      if (!p.dead && p.pos.distanceTo(this.stage.exit.pos) < 0.22) { this.ui.bigText('成功逃脫！', 'full'); this.endStage(true, true); return; }
    }

    // death / respawn
    if (p.dead) {
      this.respawnT -= rdt;
      if (this.respawnT <= 0) {
        if (this.lives > 0) { p.reset(this.stage.spawn); this.ui.toast('重生！'); }
        else { this.endStage(false, false); return; }
      }
    }

    // audio
    const buzz = p.dead ? 0 : p.state === 'landed' ? 0.05 : p.state === 'stuck' ? 0.9 : (0.35 + p.speed * 0.5) * (p.skillOn && p.sp.skill.id === 'silent' ? 0.15 : 1);
    this.audio.setBuzz(buzz, (1.15 / Math.sqrt(p.size)) * (p.boosting ? 1.12 : 1));
    const maxAlert = Math.max(...this.humans.map((x) => x.alert));
    this.audio.setHeart(p.sucking ? 70 + maxAlert * 0.9 : 0);
    this.audio.setTension(clamp(maxAlert / 100 + (this.threats.size ? 0.3 : 0) + (this.stage.boss ? 0.3 : 0), 0, 1));

    // tutorial pacing
    if (this.tutorialStep < 99) {
      this.tutT += rdt;
      if (this.tutorialStep === 0 && this.tutT > 0.5 && !this._tutShown) { this._tutShown = true; this.showTutorial(); }
      if (this.tutorialStep === 0 && this.tutT > 7) this.nextTutorial();
      if (this.tutorialStep === 3 && this.tutT > 9) this.nextTutorial();
      if (this.tutorialStep === 4 && this.tutT > 7) this.nextTutorial();
    }

    this.updateCamera(rdt, dt);
    this.updateHUD();
  }

  updateCamera(rdt, dt) {
    const p = this.player, cam = this.camera;
    let desired, look, fov = 68;
    if (p.state === 'landed' && !p.dead) {
      const L = p.landed;
      const n = L.normalW, f = L.fwdW;
      const threatened = [...this.threats].some((a) => a.phase === 'windup' || a.phase === 'strike');
      const side = V().crossVectors(n, f).normalize();
      const orbit = Math.sin(this.t * 0.25) * 0.5;
      const back = threatened ? 0.2 : 0.075;
      desired = p.pos.clone().addScaledVector(n, threatened ? 0.16 : 0.045).addScaledVector(f, -back * Math.cos(orbit)).addScaledVector(side, back * Math.sin(orbit));
      look = p.pos.clone().addScaledVector(n, 0.01);
      fov = threatened ? 64 : 52;
    } else if (p.state === 'stuck') {
      desired = p.pos.clone().addScaledVector(p.stuckIn.normal, 0.18).add(V(0, 0.05, 0));
      look = p.pos.clone();
      fov = 60;
    } else if (p.dead) {
      desired = p.pos.clone().add(V(0.1, 0.35, 0.1));
      look = p.pos.clone();
    } else {
      const d = p.dir.clone();
      const flat = V(d.x, d.y * 0.55, d.z).normalize();
      const back = 0.13 + p.size * 0.035;
      desired = p.pos.clone().addScaledVector(flat, -back).add(V(0, 0.04 + p.size * 0.008, 0));
      look = p.pos.clone().addScaledVector(d, 0.3);
      fov = 68 + (p.boosting ? 8 : 0);
    }
    // keep camera inside room and out of the human / furniture
    const B = this.stage.bounds;
    desired.x = clamp(desired.x, B.min.x + 0.03, B.max.x - 0.03);
    desired.y = clamp(desired.y, B.min.y + 0.03, B.max.y - 0.03);
    desired.z = clamp(desired.z, B.min.z + 0.03, B.max.z - 0.03);
    for (const c of this.humans.flatMap((x) => x.colliders)) {
      const q = closestOnSegment(desired, c.aW, c.bW, _v);
      const d = desired.distanceTo(q);
      if (d < c.r + 0.012) desired.copy(q).addScaledVector(_v2.subVectors(desired, q).normalize(), c.r + 0.012);
    }
    const lam = p.state === 'landed' ? 5 : 9;
    cam.position.lerp(desired, 1 - Math.exp(-lam * rdt));
    this._look = this._look || look.clone();
    this._look.lerp(look, 1 - Math.exp(-12 * rdt));
    cam.lookAt(this._look);
    if (this.camShake > 0) {
      const s = this.camShake * 0.02;
      cam.position.add(V(rand(-s, s), rand(-s, s), rand(-s, s)));
      this.camShake = Math.max(0, this.camShake - rdt * 1.5);
    }
    cam.fov = damp(cam.fov, fov, 4, rdt);
    cam.updateProjectionMatrix();
  }

  updateTint(dt) {
    const T = this.tint;
    const el = this.ui.el;
    el.tintSmoke.style.opacity = (T.smoke * 0.7).toFixed(3);
    el.tintSpray.style.opacity = (T.spray * 0.7).toFixed(3);
    el.tintUv.style.opacity = (T.uv * 0.55).toFixed(3);
    el.tintDmg.style.opacity = (T.dmg * 0.9).toFixed(3);
    T.smoke = Math.max(0, T.smoke - dt * 1.5);
    T.spray = Math.max(0, T.spray - dt * 1.5);
    T.uv = Math.max(0, T.uv - dt * 2);
    T.dmg = Math.max(0, T.dmg - dt * 1.2);
  }

  updateHUD() {
    const p = this.player, h = this.human;
    // marker for nearest hotspot
    let best = null, bd = 1e9;
    for (const hs of this.hotspots) {
      const w = hs.worldPos();
      const d = w.distanceTo(p.pos);
      if (d < bd) { bd = d; best = w; }
    }
    let marker = null;
    if (best && p.state === 'fly' && !p.dead) {
      const sp = best.clone().project(this.camera);
      const behind = sp.z > 1;
      marker = { x: sp.x, y: sp.y, behind, dist: bd };
    }
    let exitMarker = null;
    if (this.exitOpen && !p.dead) {
      const sp = this.stage.exit.pos.clone().project(this.camera);
      exitMarker = { x: sp.x, y: sp.y, behind: sp.z > 1 };
    }
    const threat = [...this.threats].find((a) => a.phase === 'windup' || a.phase === 'active');
    if (threat && this.ui.el.warn.classList.contains('on')) this.ui.warnHold();
    this.ui.updateHUD({
      hp: p.hp / p.maxHp, stamina: p.stamina, blood: p.growth, level: this.level, alert: Math.max(...this.humans.map((x) => x.alert)) / 100,
      asleep: this.humans.every((x) => !x.awake), suckPow: p.state === 'landed' && p.sucking ? p.suckPow : null, boss: this.stage.boss ? 1 - Math.min(1, p.growth) : null, phase: this.phase, time: this.timeLeft, score: Math.round(this.score.blood + this.score.bites * 30 + this.score.dodges * 150),
      combo: this.comboMult, lives: this.lives, skillCd: p.skillCd / (p.sp.skill.cd * p.mods.skillCd), skillOn: p.skillOn,
      dodgeCd: p.dodgeCd / (1.5 * p.mods.dodgeCd), state: p.state, sucking: p.sucking, marker, exitMarker, threat: !!threat,
      landedPart: p.landed?.col.info.name, hot: p.state === 'landed' && this.hotspotMul(p.pos) > 1,
    });
  }
}
