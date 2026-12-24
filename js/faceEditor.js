// 惡搞換臉 screen: pick a photo, find faces, adjust them, assign them to characters.
import { Faces, SLOTS, cropFace, detectFaces } from './faces.js';

const $ = (id) => document.getElementById(id);
const AUTO_ORDER = ['h1', 'mosquito', 'h2', 'boss', 'queen'];
const MAX_FACES = 8;

export function initFaceEditor(game) {
  const cv = $('fzCanvas'), g = cv.getContext('2d');
  let photo = null;            // canvas holding the (downscaled) photo
  const edit = new Map();      // face id -> {cx, cy, s, a} for faces cut from the current photo
  let sel = null;
  let view = { x: 0, y: 0, k: 1 };
  let recropT = 0;

  const status = (t, cls = '') => { const el = $('fzStatus'); el.textContent = t; el.className = 'fz-status ' + cls; };

  function fit() {
    const box = cv.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.max(10, box.width * dpr); cv.height = Math.max(10, box.height * dpr);
    cv.style.width = box.width + 'px'; cv.style.height = box.height + 'px';
    if (photo) {
      const k = Math.min(cv.width / photo.width, cv.height / photo.height);
      view = { k, x: (cv.width - photo.width * k) / 2, y: (cv.height - photo.height * k) / 2 };
    }
    draw();
  }

  function draw() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    $('fzEmpty').style.display = photo ? 'none' : '';
    if (!photo) return;
    g.setTransform(view.k, 0, 0, view.k, view.x, view.y);
    g.drawImage(photo, 0, 0);
    let n = 0;
    for (const f of Faces.data.faces) {
      const e = edit.get(f.id);
      n++;
      if (!e) continue;
      const on = f.id === sel;
      g.save();
      g.translate(e.cx, e.cy); g.rotate(e.a);
      const s = e.s, lw = 2.5 / view.k;
      g.lineWidth = on ? lw * 1.6 : lw;
      g.strokeStyle = on ? '#ffd54a' : 'rgba(255,255,255,0.75)';
      g.setLineDash(on ? [] : [8 / view.k, 6 / view.k]);
      g.beginPath(); g.ellipse(0, -0.12 * s, 1.1 * s, 1.5 * s, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      // eye + mouth guides
      g.fillStyle = on ? '#ffd54a' : 'rgba(255,255,255,0.8)';
      for (const sx of [-1, 1]) { g.beginPath(); g.arc(sx * 0.48 * s, -0.5 * s, 0.07 * s, 0, Math.PI * 2); g.fill(); }
      g.beginPath(); g.moveTo(-0.28 * s, 0.5 * s); g.lineTo(0.28 * s, 0.5 * s); g.stroke();
      g.rotate(-e.a);
      g.font = `900 ${Math.max(14 / view.k, 0.45 * s)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.lineWidth = 4 / view.k; g.strokeStyle = 'rgba(0,0,0,0.7)';
      g.strokeText(n, 0, -1.75 * s); g.fillText(n, 0, -1.75 * s);
      g.restore();
    }
  }

  function renderList() {
    const list = $('fzList');
    list.innerHTML = '';
    if (!Faces.data.faces.length) list.innerHTML = '<p class="fz-none">還沒有臉。先選一張照片吧！</p>';
    Faces.data.faces.forEach((f, i) => {
      const card = document.createElement('div');
      card.className = 'fz-card' + (f.id === sel ? ' sel' : '') + (edit.has(f.id) ? '' : ' saved');
      card.innerHTML = '<div class="fz-thumb"><img alt=""><b></b></div><div class="fz-slots"></div><button class="fz-x" title="刪除">×</button>';
      card.querySelector('img').src = f.url;
      card.querySelector('b').textContent = i + 1;
      const slots = card.querySelector('.fz-slots');
      for (const sl of SLOTS) {
        const c = document.createElement('button');
        c.className = 'fz-chip' + (Faces.data.assign[sl.id] === f.id ? ' on' : '');
        c.textContent = sl.name; c.title = sl.desc;
        c.addEventListener('click', (ev) => { ev.stopPropagation(); Faces.setSlot(sl.id, f.id); game.audio.sfx('ui'); changed(); });
        slots.appendChild(c);
      }
      card.querySelector('.fz-x').addEventListener('click', (ev) => {
        ev.stopPropagation(); Faces.remove(f.id); edit.delete(f.id); if (sel === f.id) sel = null; game.audio.sfx('ui2'); changed();
      });
      card.addEventListener('click', () => { if (edit.has(f.id)) { sel = f.id; syncSliders(); renderList(); draw(); } });
      list.appendChild(card);
    });
    $('fzDel').disabled = !sel; $('fzSize').disabled = !sel || !edit.has(sel); $('fzRot').disabled = $('fzSize').disabled;
    $('fzAdd').disabled = !photo || Faces.data.faces.length >= MAX_FACES;
  }

  function changed() { renderList(); draw(); game.refreshFaces(); }

  function syncSliders() {
    const e = sel && edit.get(sel); if (!e) return;
    const base = photo ? Math.min(photo.width, photo.height) : 1000;
    $('fzSize').value = Math.round((e.s / base) * 1000);
    $('fzRot').value = Math.round((e.a * 180) / Math.PI);
  }

  function scheduleRecrop(id) {
    clearTimeout(recropT);
    recropT = setTimeout(async () => {
      const e = edit.get(id); if (!e || !photo) return;
      const c = cropFace(photo, e);
      await Faces.update(id, c.url, c.skin);
      renderList(); game.refreshFaces();
    }, 220);
  }

  async function addFace(e) {
    if (Faces.data.faces.length >= MAX_FACES) return null;
    const c = cropFace(photo, e);
    const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    try { await Faces.add({ id, url: c.url, skin: c.skin }); } catch { status('裝置儲存空間不足，請先刪掉幾張臉。', 'err'); return null; }
    edit.set(id, { ...e });
    return id;
  }

  async function loadPhoto(file) {
    status('讀取照片中…');
    const url = URL.createObjectURL(file);
    const img = new Image();
    try { await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; }); }
    catch { status('無法讀取這張照片，請換一張。', 'err'); return; }
    const k = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
    photo = document.createElement('canvas');
    photo.width = Math.round(img.naturalWidth * k); photo.height = Math.round(img.naturalHeight * k);
    photo.getContext('2d').drawImage(img, 0, 0, photo.width, photo.height);
    URL.revokeObjectURL(url);
    edit.clear(); sel = null;
    fit(); renderList();
    status('正在找照片裡的臉…（在你的裝置上處理，不會上傳）');
    let found = [];
    try { found = await detectFaces(photo); }
    catch (err) { console.warn(err); status('自動找臉失敗，請按「＋ 手動加臉」自己放上去。', 'err'); return; }
    if (!found.length) { status('沒找到臉，請按「＋ 手動加臉」，再拖到臉上調整。', 'err'); return; }
    const ids = [];
    for (const f of found) { const id = await addFace(f); if (id) ids.push(id); }
    // fill empty character slots so the result shows up right away
    const free = AUTO_ORDER.filter((s) => !Faces.data.assign[s]);
    ids.forEach((id, i) => { if (free[i]) Faces.data.assign[free[i]] = id; });
    Faces.save();
    sel = ids[0] || null; syncSliders();
    status(`找到 ${ids.length} 張臉！拖曳黃框可以微調位置，雙指縮放、旋轉。下方選擇每張臉要當誰。`, 'ok');
    changed();
  }

  // --- pointer: drag to move, pinch to scale/rotate
  const ptrs = new Map();
  let gest = null;
  const toImg = (ev) => {
    const r = cv.getBoundingClientRect();
    const sx = cv.width / r.width;
    return { x: ((ev.clientX - r.left) * sx - view.x) / view.k, y: ((ev.clientY - r.top) * sx - view.y) / view.k };
  };
  cv.addEventListener('pointerdown', (ev) => {
    if (!photo) return;
    cv.setPointerCapture(ev.pointerId);
    const p = toImg(ev);
    ptrs.set(ev.pointerId, p);
    if (ptrs.size === 1) {
      let best = null, bd = Infinity;
      for (const [id, e] of edit) { const d = Math.hypot(p.x - e.cx, p.y - e.cy) / e.s; if (d < 1.8 && d < bd) { bd = d; best = id; } }
      if (best) { sel = best; syncSliders(); renderList(); }
      const e = sel && edit.get(sel);
      gest = e && best ? { type: 'drag', ox: p.x - e.cx, oy: p.y - e.cy } : null;
      draw();
    } else if (ptrs.size === 2 && sel && edit.get(sel)) {
      const [a, b] = [...ptrs.values()]; const e = edit.get(sel);
      gest = { type: 'pinch', d0: Math.hypot(b.x - a.x, b.y - a.y), a0: Math.atan2(b.y - a.y, b.x - a.x), s0: e.s, r0: e.a };
    }
  });
  cv.addEventListener('pointermove', (ev) => {
    if (!ptrs.has(ev.pointerId)) return;
    ptrs.set(ev.pointerId, toImg(ev));
    const e = sel && edit.get(sel); if (!e || !gest) return;
    if (gest.type === 'drag' && ptrs.size === 1) { const p = ptrs.get(ev.pointerId); e.cx = p.x - gest.ox; e.cy = p.y - gest.oy; }
    else if (gest.type === 'pinch' && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      e.s = Math.max(6, gest.s0 * Math.hypot(b.x - a.x, b.y - a.y) / (gest.d0 || 1));
      e.a = gest.r0 + Math.atan2(b.y - a.y, b.x - a.x) - gest.a0;
      syncSliders();
    }
    draw(); scheduleRecrop(sel);
  });
  const up = (ev) => { ptrs.delete(ev.pointerId); if (ptrs.size < 2 && gest?.type === 'pinch') gest = null; if (!ptrs.size) gest = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (ev) => {
    const e = sel && edit.get(sel); if (!e) return;
    ev.preventDefault(); e.s = Math.max(6, e.s * Math.exp(-ev.deltaY * 0.001)); syncSliders(); draw(); scheduleRecrop(sel);
  }, { passive: false });

  $('fzFile').addEventListener('change', (ev) => { const f = ev.target.files?.[0]; if (f) loadPhoto(f); ev.target.value = ''; });
  $('fzAdd').addEventListener('click', async () => {
    if (!photo) return;
    const s = Math.min(photo.width, photo.height) * 0.08;
    const id = await addFace({ cx: photo.width / 2, cy: photo.height / 2, s, a: 0 });
    if (id) { sel = id; syncSliders(); status('把黃框拖到臉上：兩個點對準眼睛、橫線對準嘴巴。', 'ok'); changed(); }
  });
  $('fzDel').addEventListener('click', () => { if (!sel) return; Faces.remove(sel); edit.delete(sel); sel = null; changed(); });
  $('fzSize').addEventListener('input', (ev) => {
    const e = sel && edit.get(sel); if (!e || !photo) return;
    e.s = Math.max(6, (+ev.target.value / 1000) * Math.min(photo.width, photo.height)); draw(); scheduleRecrop(sel);
  });
  $('fzRot').addEventListener('input', (ev) => {
    const e = sel && edit.get(sel); if (!e) return;
    e.a = (+ev.target.value * Math.PI) / 180; draw(); scheduleRecrop(sel);
  });
  $('fzClear').addEventListener('click', () => {
    if (!confirm('確定要清除所有臉？')) return;
    Faces.clear(); edit.clear(); sel = null; changed(); status('已清除。');
  });
  $('fzPeek').addEventListener('click', () => {
    const scr = $('scr-faces');
    const on = !scr.classList.contains('peek');
    scr.classList.toggle('peek', on);
    game.faceCam = on;
    $('fzPeek').textContent = on ? '‹ 回到編輯' : '看看效果';
  });
  addEventListener('resize', () => { if ($('scr-faces').classList.contains('on')) fit(); });

  return {
    open() {
      $('scr-faces').classList.remove('peek'); $('fzPeek').textContent = '看看效果'; game.faceCam = false;
      requestAnimationFrame(fit); renderList();
      if (!photo) status(Faces.data.faces.length ? '已儲存的臉會一直保留。可以再選一張照片加更多臉。' : '選一張清楚、正面的合照或自拍。');
    },
    close() { game.faceCam = false; },
  };
}
