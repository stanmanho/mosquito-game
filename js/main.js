import { UI } from './ui.js';
import { Game } from './game.js';
import { SPECIES, STAGES, MISSIONS, MISSION_TEXT, RANKS } from './data.js';
import { Faces, FAMILY, KIDS } from './faces.js';

const $ = (id) => document.getElementById(id);
const ui = new UI();
let game;
let spIdx = 0, stIdx = 0;
let mode = ('ontouchstart' in window && window.DeviceOrientationEvent) ? 'tilt' : 'touch';
const params = new URLSearchParams(location.search);

async function boot() {
  try {
    game = new Game(ui);
  } catch (e) {
    $('ldText').textContent = '此裝置不支援 WebGL，無法執行遊戲。';
    console.error(e);
    return;
  }
  window.__game = game;
  Faces.kid = KIDS.includes(game.save.face) ? game.save.face : null;
  const hot = window.claude?.hot;
  if (hot) {
    hot.snapshot?.(() => ({ save: game.save }));
    hot.ready?.((d) => { if (d?.save) { game.save = { ...game.save, ...d.save }; } });
  }
  ui.onStamp = () => game.audio.sfx('stamp');
  // browsers only allow sound after a touch: start audio (and the menu music) on the first one
  const unlockAudio = () => game.audio.init();
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(ev, unlockAudio, { passive: true });
  document.addEventListener('visibilitychange', () => game.audio.suspend(document.hidden));
  game.showAttract(0, 0);
  setTimeout(() => $('loading').classList.add('done'), 300);
  ui.show('title');
  $('rotateHint').classList.add('allow');
  wire();
  // debug / deep links: ?stage=1&species=2&play=1
  if (params.has('play')) {
    spIdx = +params.get('species') || 0;
    stIdx = +params.get('stage') || 0;
    mode = 'touch';
    document.body.classList.remove('tilt');
    game.input.mode = 'touch';
    ui.show(null);
    game.startStage(stIdx, spIdx);
  }
}

function wire() {
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
    game.audio.init();
    game.audio.sfx('ui');
    const to = b.dataset.go;
    if (to === 'back') return goBack();
    go(to);
  }));
  $('rotOk').addEventListener('click', () => $('rotateHint').classList.remove('allow'));

  // species
  $('spGo').addEventListener('click', () => {
    game.audio.sfx('ui2');
    go('stage');
  });

  // ready
  document.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; syncReady(); game.audio.sfx('ui'); }));
  $('rdSens').addEventListener('input', (e) => { game.save.settings.sens = +e.target.value; game.applySettings(); game.writeSave(); });
  $('rdGo').addEventListener('click', async () => {
    game.audio.init();
    const btn = $('rdGo');
    btn.disabled = true;
    let m = mode;
    if (m === 'tilt') {
      const ok = await game.input.enableSensors();
      if (!ok) { m = 'touch'; ui.toast('無法使用體感 (需 HTTPS 並允許「動作與方向」)，改用觸控'); }
    } else {
      game.input.enableSensors(); // still try: shake-to-dodge works in touch mode too
    }
    if ($('rdMic').checked) {
      const ok = await game.input.enableMic();
      if (!ok) ui.toast('無法使用麥克風');
    }
    btn.disabled = false;
    game.input.mode = m;
    document.body.classList.toggle('tilt', m === 'tilt');
    game.input.calibrate();
    ui.show(null);
    game.startStage(stIdx, spIdx);
  });

  // pause
  ui.pause = (on) => {
    if (on) { game.state = 'paused'; game.audio.setBuzz(0); game.audio.setHeart(0); game.audio.setMusicVolume((game.save.settings.musicVol ?? 0.7) * 0.4); ui.show('pause'); }
    else { game.state = 'playing'; game.input.clear(); game.audio.setMusicVolume(game.save.settings.musicVol ?? 0.7); ui.show(null); }
  };
  $('psResume').addEventListener('click', () => ui.pause(false));
  $('psCalib').addEventListener('click', () => { game.input.calibrate(); ui.toast('已將目前角度設為水平'); ui.pause(false); });
  $('psRestart').addEventListener('click', () => { ui.show(null); game.startStage(stIdx, spIdx); });
  $('psSettings').addEventListener('click', () => go('settings'));
  $('psQuit').addEventListener('click', () => { game.showAttract(stIdx, spIdx); go('title'); });

  // results
  $('rsMenu').addEventListener('click', () => { game.showAttract(stIdx, spIdx); go('title'); });
  $('rsRetry').addEventListener('click', () => { ui.show(null); game.startStage(stIdx, spIdx); });
  $('rsNext').addEventListener('click', () => { stIdx = Math.min(STAGES.length - 1, stIdx + 1); ui.show(null); game.startStage(stIdx, spIdx); });

  // settings
  const s = () => game.save.settings;
  $('stSens').addEventListener('input', (e) => { s().sens = +e.target.value; apply(); });
  $('stInvert').addEventListener('change', (e) => { s().invert = e.target.checked; apply(); });
  $('stQuality').addEventListener('change', (e) => {
    s().quality = +e.target.value;
    game.quality = s().quality >= 0 ? s().quality : game.autoQuality();
    game.dynScale = 1; game.resize(); apply();
  });
  $('stVol').addEventListener('input', (e) => { s().volume = +e.target.value; apply(); });
  $('stMusic').addEventListener('change', (e) => { s().music = e.target.checked; apply(); });
  $('stMusVol').addEventListener('input', (e) => { s().musicVol = +e.target.value; apply(); });
  $('stTut').addEventListener('change', (e) => { s().tutorial = e.target.checked; apply(); });
  $('stBack').addEventListener('click', () => { game.audio.sfx('ui'); goBack(); });
  const apply = () => { game.applySettings(); game.writeSave(); };
}

function goBack() {
  const p = ui.prevScreen;
  if (p === 'pause') ui.show('pause');
  else go('title');
}

function go(name) {
  if (name === 'species') renderSpecies();
  if (name === 'stage') renderStages();
  if (name === 'ready') syncReady();
  if (name === 'settings') syncSettings();
  if (name === 'title' && game.state !== 'title') game.showAttract(stIdx, spIdx);
  ui.show(name);
}

function renderSpecies() {
  const strip = $('spStrip');
  strip.innerHTML = '';
  SPECIES.forEach((sp, i) => {
    const b = document.createElement('button');
    b.className = 'sp-card' + (i === spIdx ? ' sel' : '');
    b.innerHTML = '<i></i><b></b><span></span>';
    b.querySelector('i').style.background = `linear-gradient(90deg, #${sp.body.toString(16).padStart(6, '0')}, #${sp.accent.toString(16).padStart(6, '0')})`;
    b.querySelector('b').textContent = sp.name;
    b.querySelector('span').textContent = sp.tag;
    b.addEventListener('click', () => { spIdx = i; game.audio.sfx('ui'); renderSpecies(); });
    strip.appendChild(b);
  });
  const sp = SPECIES[spIdx];
  $('spTag').textContent = sp.tag;
  $('spName').textContent = sp.name;
  $('spLatin').textContent = sp.latin;
  $('spDesc').textContent = sp.desc;
  const st = sp.stats;
  const rows = [['速度', st.speed / 1.3], ['靈活', st.agility / 1.4], ['生命', st.hp / 170], ['隱匿', st.stealth / 1.6], ['吸血', st.suck / 1.6], ['體型', st.size / 1.5]];
  $('spStats').innerHTML = rows.map(([n, v]) => `<div class="stat"><span>${n}</span><div class="sb"><i style="width:${Math.round(Math.min(1, v) * 100)}%"></i></div></div>`).join('');
  $('spSkillName').textContent = '技能：' + sp.skill.name;
  $('spSkillDesc').textContent = sp.skill.desc + (sp.passive ? '　' + sp.passive : '');
  // face on the mosquito: the kids can ride along (台灣媽蚊 always wears mom's face)
  const fr = $('spFace');
  fr.innerHTML = '<span>蚊子的臉</span>';
  if (sp.face) fr.insertAdjacentHTML('beforeend', `<button class="fz-chip on" disabled>${FAMILY[sp.face].name}</button>`);
  else for (const id of [null, ...KIDS]) {
    const c = document.createElement('button');
    c.className = 'fz-chip' + (Faces.kid === id ? ' on' : '');
    c.textContent = id ? FAMILY[id].name : '原本';
    c.addEventListener('click', () => {
      Faces.kid = id; game.save.face = id; game.writeSave();
      game.audio.sfx('ui'); renderSpecies();
    });
    fr.appendChild(c);
  }
  game.setShowcase(spIdx);
}

function renderStages() {
  const list = $('stageList');
  list.innerHTML = '';
  STAGES.forEach((st, i) => {
    const unlocked = true; // every stage is open from the start
    const best = game.save.best[i];
    const b = document.createElement('button');
    b.className = 'st-card' + (unlocked ? '' : ' locked') + (st.boss ? ' boss' : '');
    b.innerHTML = `<div class="num"></div><div class="badge"></div><h3></h3><div class="stars"></div><p></p><div class="meta"></div><ul class="mis"></ul><div class="chips"></div><div class="best"></div>`;
    b.querySelector('.badge').textContent = st.boss ? 'BOSS 魔王關' : st.practice ? '練習' : '挑戰';
    b.querySelector('.stars').textContent = '危險 ' + '●'.repeat(st.difficulty + 1) + '○'.repeat(Math.max(0, 7 - st.difficulty));
    b.querySelector('.num').textContent = String(i + 1).padStart(2, '0');
    b.querySelector('h3').textContent = st.name;
    b.querySelector('p').textContent = unlocked ? st.sub : '通關上一關後解鎖';
    b.querySelector('.meta').textContent = `目標 ${st.target} μL｜限時 ${Math.floor(st.time / 60)}:${String(st.time % 60).padStart(2, '0')}` + (best ? `｜最佳 ${best.score.toLocaleString()}` : '');
    b.querySelector('.chips').innerHTML = st.hazards.map((h) => `<span>${h}</span>`).join('');
    const ms = (game.save.missions || {})[i] || [];
    b.querySelector('.mis').innerHTML = unlocked ? '<li class="mis-head">加分挑戰（不做也能過關）</li>' + (MISSIONS[i] || []).map(([k, n], j) => `<li class="${ms[j] ? 'done' : ''}">${MISSION_TEXT[k](n)}</li>`).join('') : '';
    const be = b.querySelector('.best');
    if (best) { be.textContent = best.rank; be.style.color = RANKS.indexOf(best.rank) >= 6 ? '#ffcf4a' : RANKS.indexOf(best.rank) >= 4 ? '#e3263f' : '#f6efe9'; }
    b.addEventListener('click', () => {
      if (!unlocked) { game.audio.sfx('ui2'); return; }
      stIdx = i;
      game.audio.sfx('ui2');
      game.showAttract(stIdx, spIdx);
      go('ready');
    });
    list.appendChild(b);
  });
}

function syncReady() {
  document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('sel', b.dataset.mode === mode));
  $('rdSens').value = game.save.settings.sens;
  $('rdNote').textContent = mode === 'tilt'
    ? '體感模式：以舒適的角度握住 iPad，按下開始時會以當下角度為水平。iOS 會詢問「動作與方向」權限，請允許。'
    : '觸控模式：左半邊拖曳控制方向，右下角按鈕衝刺/吸血、閃避、技能。仍可搖晃 iPad 閃避。';
}

function syncSettings() {
  const s = game.save.settings;
  $('stSens').value = s.sens;
  $('stInvert').checked = s.invert;
  $('stQuality').value = String(s.quality);
  $('stVol').value = s.volume;
  $('stMusic').checked = s.music;
  $('stMusVol').value = s.musicVol ?? 0.7;
  $('stTut').checked = s.tutorial;
}

boot();
