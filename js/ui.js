import { fmtTime } from './util.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    const ids = ['hud', 'hpBar', 'stBar', 'lives', 'timer', 'alertBox', 'alertLabel', 'alertBar', 'score', 'combo', 'vial', 'vialFill', 'vialLabel', 'vialPct',
      'marker', 'arrow', 'exitMarker', 'toasts', 'big', 'warn', 'tutorial', 'stuck', 'shakeHint', 'landInfo', 'bAct', 'actLabel', 'bSkill', 'skillName', 'bDodge', 'bThermal',
      'tintSmoke', 'tintSpray', 'tintUv', 'tintDmg', 'thermalFrame', 'perks', 'perkTitle', 'loading', 'ldText'];
    this.el = {};
    for (const i of ids) this.el[i] = $(i);
    this.cache = {};
    this.screen = null;
    this.prevScreen = null;
    this.wide = innerWidth > 900;
    addEventListener('resize', () => (this.wide = innerWidth > 900));
  }

  show(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('on'));
    if (name) {
      if (this.screen && this.screen !== name) this.prevScreen = this.screen;
      $('scr-' + name).classList.add('on');
    }
    this.screen = name;
  }

  hud(on) { this.el.hud.hidden = !on; if (!on) { this.warnOff(); this.tutorial(null); this.setStuck(0, false); } }

  toast(text, kind = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    t.textContent = text;
    this.el.toasts.appendChild(t);
    while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
    setTimeout(() => t.remove(), 2900);
  }

  bigText(text, kind = '') {
    const b = this.el.big;
    b.textContent = text;
    b.className = '';
    void b.offsetWidth;
    b.className = 'show ' + kind;
  }

  warn(msg, dur) {
    const w = this.el.warn;
    w.querySelector('b').textContent = msg;
    w.classList.add('on');
    const bar = w.querySelector('i');
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(1)';
    void bar.offsetWidth;
    bar.style.transition = `transform ${Math.max(0.2, dur)}s linear`;
    bar.style.transform = 'scaleX(0)';
    clearTimeout(this._warnT);
    this._warnT = setTimeout(() => this.warnOff(), Math.max(0.5, dur) * 1000 + 250);
  }
  warnHold() { clearTimeout(this._warnT); this._warnT = setTimeout(() => this.warnOff(), 350); }
  warnOff() { this.el.warn.classList.remove('on'); }

  shakeHint(motion) {
    const s = this.el.shakeHint;
    s.textContent = motion ? '搖晃閃避！' : '快起飛！';
    s.classList.remove('on'); void s.offsetWidth; s.classList.add('on');
  }

  tutorial(msg) {
    const t = this.el.tutorial;
    if (!msg) { t.classList.remove('on'); return; }
    t.textContent = msg;
    t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
  }

  setStuck(p, on, motion) {
    const s = this.el.stuck;
    if (on === true) { s.classList.add('on'); s.querySelector('b').textContent = motion ? '用力搖晃 iPad 掙脫！' : '連按「閃避」或按住「衝刺」掙脫！'; }
    if (on === false) s.classList.remove('on');
    s.querySelector('i').style.transform = `scaleX(${Math.min(1, p)})`;
  }

  setThermal(on) {
    this.el.bThermal.classList.toggle('on', on);
    this.el.thermalFrame.classList.toggle('on', on);
  }

  missions(list) {
    const html = (list || []).map((m) => `<li class="${m.done ? 'done' : ''}">${m.text}</li>`).join('');
    const head = '<li class="mis-head">加分挑戰（不做也能過關）</li>';
    $('misList').innerHTML = head + html;
    $('psMis').innerHTML = head + html;
  }

  boss(info) {
    const el = document.getElementById('bossBar');
    el.hidden = !info;
    if (info) el.querySelector('b').textContent = info.name;
    this.cache.boss = null;
  }

  setSkill(sk) { this.el.skillName.textContent = sk.name; }

  set(key, val, fn) { if (this.cache[key] !== val) { this.cache[key] = val; fn(val); } }

  updateHUD(s) {
    const e = this.el;
    this.set('hp', Math.round(s.hp * 100), (v) => { e.hpBar.firstElementChild.style.transform = `scaleX(${Math.max(0, v) / 100})`; e.hpBar.classList.toggle('low', v < 30); });
    this.set('st', Math.round(s.stamina * 50), (v) => (e.stBar.firstElementChild.style.transform = `scaleX(${v / 50})`));
    this.set('lives', s.lives, (v) => (e.lives.innerHTML = [0, 1, 2].map((i) => `<i class="${i < v ? '' : 'lost'}"></i>`).join('')));
    this.set('time', Math.ceil(s.time), (v) => { e.timer.textContent = fmtTime(v); e.timer.classList.toggle('low', v <= 20); });
    this.set('alert', Math.round(s.alert * 100), (v) => (e.alertBar.firstElementChild.style.transform = `scaleX(${v / 100})`));
    const lbl = s.asleep ? (s.alert > 0.55 ? '睡不安穩…' : '熟睡中 Zzz') : s.alert > 0.7 ? '獵殺模式！' : s.alert > 0.4 ? '警戒中' : '沒注意到你';
    this.set('alertL', lbl, (v) => { e.alertLabel.textContent = '人類：' + v; e.alertBox.classList.toggle('hot', s.alert > 0.6); });
    this.set('score', s.score, (v) => (e.score.textContent = v.toLocaleString()));
    this.set('combo', s.combo.toFixed(2), (v) => { e.combo.textContent = '連擊 ×' + v; e.combo.classList.toggle('on', s.combo > 1); });
    const pct = Math.round(s.blood * 100);
    this.set('blood', pct, (v) => { e.vialFill.style.height = `calc(${Math.min(100, v)}% - 6px)`; e.vialPct.textContent = v + '%'; e.vial.classList.toggle('full', v >= 100); });
    this.set('lvl', s.level, (v) => (e.vialLabel.textContent = 'Lv.' + v));
    const landed = s.state === 'landed';
    this.set('act', landed ? (s.sucking ? 'sucking' : 'suck') : 'boost', (v) => {
      e.actLabel.textContent = v === 'boost' ? '衝刺' : v === 'suck' ? '按住吸血' : '吸血中…';
      e.bAct.classList.toggle('suck', v !== 'boost');
    });
    this.set('dodgeLbl', landed ? '起飛' : '閃避', (v) => (e.bDodge.textContent = v));
    this.set('dodgeCd', s.dodgeCd > 0 && !landed, (v) => e.bDodge.classList.toggle('cd', v));
    const sc = Math.round(s.skillCd * 100);
    this.set('skill', sc + (s.skillOn ? 'a' : ''), () => {
      const c = e.bSkill.querySelector('circle');
      c.style.strokeDashoffset = String(289 * (sc / 100));
      e.bSkill.classList.toggle('ready', sc === 0 && !s.skillOn);
      e.bSkill.classList.toggle('active', s.skillOn);
      e.bSkill.classList.toggle('cd', sc > 0);
    });
    this.set('land', landed ? (s.landedPart || '') + (s.hot ? '｜血管熱點 ×2' : '') : '', (v) => { e.landInfo.textContent = v ? '停在：' + v : ''; e.landInfo.classList.toggle('hot', !!s.hot); });
    if (s.boss != null) this.set('boss', Math.round(s.boss * 200) + '/' + s.phase, () => {
      const el = document.getElementById('bossBar');
      el.querySelector('i').style.transform = `scaleX(${s.boss})`;
      el.querySelector('em').textContent = '第 ' + s.phase + ' 階段';
      el.dataset.phase = s.phase;
    });
    this.set('suck', s.suckPow == null ? -1 : Math.round(s.suckPow * 20), () => {
      const el = $('suckMeter');
      el.hidden = s.suckPow == null;
      if (s.suckPow == null) return;
      const k = Math.max(0, Math.min(1, (s.suckPow - 0.55) / 1.35));
      $('suckNeedle').style.left = (k * 100).toFixed(1) + '%';
      const greedy = s.suckPow > 1.3, gentle = s.suckPow < 0.85;
      el.className = greedy ? 'greedy' : gentle ? 'gentle' : '';
      $('suckLabel').textContent = greedy ? '貪吸！吸得快但很痛' : gentle ? '輕吸：慢慢吸、不易察覺' : '普通吸血 (前傾貪吸／後仰輕吸)';
    });
    this.placeMarker(e.marker, s.marker, true);
    this.placeMarker(e.exitMarker, s.exitMarker, false);
  }

  placeMarker(el, m, useArrow) {
    const arrow = this.el.arrow;
    if (!m) { el.style.display = 'none'; if (useArrow) arrow.style.display = 'none'; return; }
    const W = innerWidth, H = innerHeight;
    let x = m.x, y = m.y;
    if (m.behind) { x = -x; y = -y; }
    const on = !m.behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.88;
    if (on) {
      el.style.display = 'block';
      el.style.left = ((x * 0.5 + 0.5) * W) + 'px';
      el.style.top = ((1 - (y * 0.5 + 0.5)) * H) + 'px';
      if (useArrow) arrow.style.display = 'none';
    } else {
      el.style.display = 'none';
      if (!useArrow) return;
      const ang = Math.atan2(-y, x);
      const r = Math.min(W, H) * 0.36;
      arrow.style.display = 'block';
      arrow.style.left = (W / 2 + Math.cos(ang) * r - 14) + 'px';
      arrow.style.top = (H / 2 + Math.sin(ang) * r - 13) + 'px';
      arrow.style.transform = `rotate(${ang + Math.PI / 2}rad)`;
    }
  }

  showPerks(level, choices, cb) {
    this.el.perkTitle.textContent = `進化！ Lv.${level}`;
    const box = this.el.perks;
    box.innerHTML = '';
    for (const p of choices) {
      const b = document.createElement('button');
      b.className = 'perk';
      b.innerHTML = `<div class="pi"></div><b></b><span></span>`;
      b.querySelector('.pi').textContent = p.icon;
      b.querySelector('b').textContent = p.name;
      b.querySelector('span').textContent = p.desc;
      b.addEventListener('click', () => { this.show(null); cb(p); });
      box.appendChild(b);
    }
    this.show('perk');
  }

  showResults(r) {
    $('resStage').textContent = r.stageName;
    $('resTitle').textContent = r.escaped ? '成功逃脫！' : r.cleared ? '任務完成' : '任務失敗';
    $('resSp').textContent = `${r.species.name}｜最高連擊 ${r.maxCombo}`;
    const tb = $('resRows');
    tb.innerHTML = '';
    for (const [a, b, c] of r.rows) {
      const tr = document.createElement('tr');
      for (const v of [a, b, (c >= 0 ? '+' : '') + c.toLocaleString()]) { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); }
      tb.appendChild(tr);
    }
    const tot = $('resTotal');
    const rankEl = $('rank');
    rankEl.className = 'rank';
    rankEl.textContent = r.rank;
    $('rankTitle').textContent = '';
    $('resBest').textContent = '';
    $('resUnlock').innerHTML = '';
    $('resMis').innerHTML = (r.missions || []).map((m) => `<li class="${m.done ? 'done' : ''}">${m.text}</li>`).join('');
    $('rsNext').hidden = !r.hasNext;
    if (!r.cleared && r.short > 0) {
      const d = document.createElement('div'); d.className = 'unl soft';
      d.textContent = `只差 ${r.short} μL 就過關了！` + (r.helpNext ? '再試一次會多給你 20 秒、目標也會降低。' : '');
      $('resUnlock').appendChild(d);
    }
    this.show('result');
    // count up
    const t0 = performance.now(), dur = 1400;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      tot.textContent = Math.round(r.total * (1 - Math.pow(1 - k, 3))).toLocaleString();
      if (k < 1) requestAnimationFrame(step);
      else {
        rankEl.classList.add('stamp', 'r-' + r.rank);
        $('rankTitle').textContent = `你是 ${r.rank} 級蚊子：${r.title}`;
        if (r.newBest) $('resBest').textContent = '新紀錄！';
        for (const u of r.unlocks) {
          const d = document.createElement('div'); d.className = 'unl';
          d.textContent = `解鎖新蚊種：${u.name}（${u.tag}）`;
          $('resUnlock').appendChild(d);
        }
        this.onStamp?.();
      }
    };
    requestAnimationFrame(step);
  }
}
