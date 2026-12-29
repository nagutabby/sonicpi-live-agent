// track-lane: タイムラインの 1 トラック分。ドラム・サイドチェインは音を直接編集し、ほかは中身の縮小表示
import { h, clamp } from '../core/dom.js';
import { CELLS_PER_BEAT, colorOf, isAudible, midi, quantVel, velOpacity } from '../core/music.js';
import { blocksOf, canShift, duplicateBlocks, selectBar, setBlocks } from '../core/edits.js';
import { edgeW, selOverlay, velWheel } from '../core/widgets.js';

function laneSelect(app, lane, tid) {   // ⌘+クリックは、音を置く操作より先に受けて、小節の選択にする
  const hit = ev => { if (!(ev.metaKey || ev.ctrlKey)) return false; ev.stopPropagation(); ev.preventDefault(); return true; };
  lane.addEventListener('pointerdown', ev => { if (hit(ev)) selectBar(app, clamp(Math.floor((ev.clientX - lane.getBoundingClientRect().left) / (app.cw() * app.cellsBar())), 0, app.s.P.bars - 1), true, tid); }, true);
  lane.addEventListener('click', hit, true);
}

function noteLayer(app, t, color, lane) {
  const S = app.s, tc = app.totalCells(), isDrum = t.kind === 'drum';
  let notes = blocksOf(t);
  const layer = h('div', { class: 'nlayer' }), els = new Map();
  const commit = () => { setBlocks(app, t, notes); app.dirty(); if (S.curVel) S.curVel.draw(); };
  const place = (e, n) => { e.style.left = `calc(var(--cw)*${n[0]})`; e.style.width = `calc(var(--cw)*${n[1]} - 1px)`; };
  const picked = n => S.dsel.tid === t.id && S.dsel.cells.has(n[0]);
  const paintSel = () => { for (const [n, e] of els) e.classList.toggle('sel', picked(n)); };
  const choose = list => { S.nsel.clear(); app.clearLaneSel(); S.dsel = { tid: t.id, cells: new Set(list.map(n => n[0])) }; paintSel(); };
  const focus = () => { if (S.selId !== t.id) { S.selId = t.id; app.render(); app.renderBottom(); } else if (S.curVel) S.curVel.draw(); };
  const remove = n => { notes = notes.filter(x => x !== n); els.get(n).remove(); els.delete(n); S.dsel.cells.delete(n[0]); commit(); };
  const removeSelected = () => { const gone = notes.filter(picked); notes = notes.filter(x => !gone.includes(x)); for (const x of gone) { els.get(x).remove(); els.delete(x); } app.clearLaneSel(); commit(); };
  const cellAt = ev => clamp(Math.floor((ev.clientX - lane.getBoundingClientRect().left) / app.cw()), 0, tc - 1);
  const free = (n, start, len) => start >= 0 && start + len <= tc && notes.every(o => o === n || start + len <= o[0] || o[0] + o[1] <= start);
  const addEl = n => {
    const e = h('div', { class: 'sn', style: `background:${color}${isDrum ? ';opacity:' + velOpacity(n[2]) : ''}`, title: isDrum ? 'velocity ' + n[2] + '(⌥+スクロールで変更)' : '' }); place(e, n);
    if (isDrum) e.onwheel = ev => { const d = velWheel(ev); if (!d) return; n[2] = quantVel(n[2] + d); S.lastVel = n[2]; e.style.opacity = velOpacity(n[2]); e.title = 'velocity ' + n[2] + '(⌥+スクロールで変更)'; commit(); app.audio.hit(t, n[0]); };
    e.onpointerdown = ev => {
      if (ev.metaKey || ev.ctrlKey) return; ev.stopPropagation(); if (ev.button !== 0) return;
      if (ev.shiftKey) { const list = notes.filter(picked); choose(list.includes(n) ? list.filter(x => x !== n) : [...list, n]); focus(); return; }
      const r = e.getBoundingClientRect(), mode = ev.clientX > r.right - edgeW(r.width) ? 'resize' : 'move';
      if (!picked(n)) choose([n]);
      drag(ev, n, mode, false);
    };
    e.onclick = ev => ev.stopPropagation();
    e.oncontextmenu = ev => { ev.preventDefault(); ev.stopPropagation(); if (picked(n)) removeSelected(); else remove(n); };
    e.ondblclick = ev => { ev.stopPropagation(); remove(n); };
    e.erase = () => remove(n);
    els.set(n, e); layer.append(e); paintSel();
  };
  function drag(ev, n, mode, fresh) {
    const len0 = n[1], group = mode === 'move' && picked(n) ? notes.filter(picked) : [n];
    const start = new Map(group.map(x => [x, x[0]]));
    const mv = e2 => {
      const d = Math.round((e2.clientX - ev.clientX) / app.cw() / S.snapC) * S.snapC;
      if (mode === 'move') {
        if (canShift(app, notes, group, start, d)) for (const x of group) { x[0] = start.get(x) + d; place(els.get(x), x); }
      } else {   // 置いた直後はポインタの位置まで、あとから変えるときは元の長さ + 動かした分
        let l = clamp(fresh ? Math.max(S.snapC, Math.round((cellAt(e2) - n[0] + 1) / S.snapC) * S.snapC) : len0 + d, 1, tc - n[0]); while (l > 1 && !free(n, n[0], l)) l--; n[1] = l; place(els.get(n), n);
      }
    };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      const moved = mode === 'move' ? group.some(x => x[0] !== start.get(x)) : n[1] !== len0;
      if (moved && mode === 'move') S.dsel = { tid: t.id, cells: new Set(group.map(x => x[0])) };
      if (moved || fresh) commit();
      focus();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  function box(ev) {   // 空白のドラッグ: 範囲選択(⇧ なら追加)
    const left = lane.getBoundingClientRect().left, x0 = ev.clientX - left, before = ev.shiftKey ? notes.filter(picked) : [];
    const el = h('div', { class: 'selbox', style: `top:4px;bottom:4px;left:${x0}px;width:0` }); lane.append(el);
    choose(before);
    const mv = e2 => {
      const x1 = e2.clientX - left, L = Math.min(x0, x1), R = Math.max(x0, x1), w = app.cw();
      el.style.left = L + 'px'; el.style.width = R - L + 'px';
      choose([...new Set([...before, ...(R - L > 2 ? notes.filter(n => (n[0] + n[1]) * w > L && n[0] * w < R) : [])])]);
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); el.remove(); focus(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  lane.onpointerdown = ev => {
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey) return;
    if (S.tool === 'select' || ev.shiftKey) return box(ev);
    const c = Math.floor(cellAt(ev) / S.snapC) * S.snapC;
    if (notes.some(o => c >= o[0] && c < o[0] + o[1])) return focus();
    const n = [c, 1, isDrum ? S.lastVel : 'X']; { let l = S.snapC; while (l > 1 && !free(n, c, l)) l--; n[1] = l; }
    notes.push(n); addEl(n); choose([n]); setBlocks(app, t, notes); if (!S.playing) app.audio.hit(t, c);
    drag(ev, n, 'resize', true);
  };
  lane.oncontextmenu = ev => ev.preventDefault();
  notes.forEach(addEl);
  return layer;
}

export function trackLane(app, t) {
  const S = app.s, P = S.P, kc = colorOf(t);
  const fx = t.kind === 'fx', gray = !isAudible(P, t);
  const blocks = t.steps != null || t.hits;   // タイムライン上で音を直接編集するトラック(ドラム・サイドチェイン)
  const lane = h('div', { class: 'lane' + (blocks ? ' edit' : '') + (t.id === S.selId ? ' cur' : '') + (gray ? ' gray' : '') });
  lane.dataset.tid = t.id; lane.append(h('div', { class: 'grid' + (blocks ? ' steps' : '') }));
  const openTrack = () => { S.selId = t.id; S.tab = 'edit'; app.render(); app.renderBottom(); };
  if (blocks) lane.append(noteLayer(app, t, kc, lane));
  else if (fx) {   // 通常のエフェクトは曲全体にかかる(帯で示す)
    lane.onclick = openTrack;
    lane.append(h('div', { class: 'mini' }, h('i', { style: `left:0;width:calc(var(--cw)*${app.totalCells()});top:18px;height:10px;background:${kc};opacity:.45` })));
  } else {
    lane.onclick = openTrack;
    const mini = h('div', { class: 'mini' });
    const lo = Math.min(60, ...t.notes.map(n => midi(n[1]))), hi = Math.max(72, ...t.notes.map(n => midi(n[1])));
    for (const n of t.notes) { const y = (hi - midi(n[1])) / Math.max(hi - lo, 1) * 46; mini.append(h('i', { style: `left:calc(var(--cw)*${n[0] * CELLS_PER_BEAT});width:calc(var(--cw)*${n[2] * CELLS_PER_BEAT});top:${y}px;background:${kc}` })); }
    lane.append(mini);
  }
  selOverlay(app, lane, t.id); laneSelect(app, lane, t.id);
  return lane;
}

/* ドラム・サイドチェインの音のキー操作: ⌘A 全選択 / Delete 削除 / ←→ 移動 */
export function laneKeys(app, e) {
  const S = app.s, mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase(), cur = app.sel();
  const done = () => { e.preventDefault(); return true; };
  const redraw = () => { app.dirty(); app.render(); app.renderBottom(); };
  if (mod && key === 'a' && cur && (cur.steps != null || cur.hits)) { S.nsel.clear(); S.dsel = { tid: cur.id, cells: new Set(blocksOf(cur).map(n => n[0])) }; app.render(); app.renderBottom(); return done(); }
  if (mod && key === 'd') return duplicateBlocks(app) ? done() : false;
  const t = S.P.tracks.find(x => x.id === S.dsel.tid);
  if (!t || mod) return false;
  const notes = blocksOf(t), group = notes.filter(n => S.dsel.cells.has(n[0]));
  if (!group.length) return false;
  if (key === 'delete' || key === 'backspace') { setBlocks(app, t, notes.filter(n => !group.includes(n))); app.clearLaneSel(); redraw(); return done(); }
  if (key === 'arrowleft' || key === 'arrowright') {
    const d = key === 'arrowleft' ? -S.snapC : S.snapC, start = new Map(group.map(n => [n, n[0]]));
    if (canShift(app, notes, group, start, d)) { for (const n of group) n[0] += d; S.dsel.cells = new Set(group.map(n => n[0])); setBlocks(app, t, notes); redraw(); }
    return done();
  }
  return false;
}
