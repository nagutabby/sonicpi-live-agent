// piano-roll: 音程のある音の編集(選択・移動・長さ・鉛筆・コピー・矢印)
import { h, clamp, $ } from '../core/dom.js';
import { CELLS_PER_BEAT, HI, LO, MAX_BARS, NAMES, PCN, RH, SCALES, colorOf, midi, noteName, quantVel, velOpacity } from '../core/music.js';
import { fitBars } from '../core/edits.js';
import { edgeW, velWheel } from '../core/widgets.js';

const sameSpot = (o, beat, m) => Math.abs(o[0] - beat) < 1e-6 && midi(o[1]) === m;   // 同じ開始位置・同じ高さ(重なると見えず、音は 2 倍)

export function pianoRoll(app, t) {
  const S = app.s, P = S.P, RCW = S.RCW;
  const wrap = h('div', { id: 'roll' }), inner = h('div', { id: 'rollin' });
  const tc = app.totalCells(), cb = app.cellsBar(), kc = colorOf(t);
  const inKey = pc => SCALES[P.key.scale].includes((pc - app.roots().indexOf(P.key.root) + 12) % 12);
  for (let m = HI; m >= LO; m--) {
    const pc = m % 12, black = [1, 3, 6, 8, 10].includes(pc), ik = inKey(pc);
    const row = h('div', { class: 'row' }, h('div', { class: 'key', style: `background:${black ? '#9aa1b0' : '#e6e8ee'}`, onclick: () => app.audio.blip(m, t) }, pc === 0 ? 'C' + (Math.floor(m / 12) - 1) : (ik ? PCN[NAMES[pc]] : '')));
    const bg = black ? '#27272a' : '#303033', bgk = ik ? (pc === app.roots().indexOf(P.key.root) ? '#3b4454' : '#36383f') : bg;
    row.append(h('div', { class: 'rcell', style: `width:${tc * RCW}px;background:${bgk};background-image:linear-gradient(90deg,#ffffff0d 1px,transparent 1px),linear-gradient(90deg,#ffffff22 1px,transparent 1px);background-size:${RCW}px 100%,${RCW * CELLS_PER_BEAT}px 100%` }));
    inner.append(row);
  }
  inner.style.width = (48 + tc * RCW) + 'px';
  // コードトーンのガイド: 各小節のコードの構成音の行を、その小節の幅だけ黄色く薄く塗る
  const guide = h('div', { style: `position:absolute;left:48px;top:0;width:${tc * RCW}px;height:${(HI - LO + 1) * RH}px;pointer-events:none` });
  P.prog.forEach((c, b) => { if (!c) return; const pcs = S.cat.chords[c[1]].map(i => (app.roots().indexOf(c[0]) + i) % 12); for (let m = LO; m <= HI; m++) if (pcs.includes(m % 12)) guide.append(h('div', { style: `position:absolute;left:${b * cb * RCW}px;width:${cb * RCW}px;top:${(HI - m) * RH}px;height:${RH}px;background:#ffd16622;border-top:1px solid #ffd16633` })); });
  inner.append(guide);
  const layer = h('div', { class: 'rlayer', style: `position:absolute;left:48px;top:0;width:${tc * RCW}px;height:${(HI - LO + 1) * RH}px` });
  S.nsel = new Set([...S.nsel].filter(n => t.notes.includes(n)));
  const total = () => S.P.bars * S.P.meter, sn = c => Math.floor(c / S.snapC) * S.snapC;
  const place = (e, n) => { e.style.left = n[0] * CELLS_PER_BEAT * RCW + 'px'; e.style.top = (HI - midi(n[1])) * RH + 'px'; e.style.width = n[2] * CELLS_PER_BEAT * RCW - 1 + 'px'; };
  // グライド(voice.glide)とベンド(音の 5 番目の値)の線: 音の高さが動く区間を、斜めの線で見せる(daw_codegen.bend_rows と同じ規則)
  const glideSvg = () => {
    const glide = t.voice.name === 'piano' ? 0 : (t.voice.glide || 0), W = tc * RCW, H = (HI - LO + 1) * RH, cy = m => (HI - m) * RH + RH / 2, px = b => b * CELLS_PER_BEAT * RCW;
    const lines = [];   // [x0, y0, x1, y1]
    for (const n of t.notes) {
      if (n.length > 4 && n[4]) { lines.push([px(n[0]), cy(midi(n[1])), px(n[0] + n[2]), cy(midi(n[1]) + n[4])]); continue; }
      if (!glide) continue;
      const nxt = t.notes.filter(m => m !== n && Math.abs(m[0] - (n[0] + n[2])) < 0.01);
      if (!nxt.length) continue;
      const d = nxt.map(m => midi(m[1]) - midi(n[1])).reduce((a, b) => Math.abs(b) < Math.abs(a) ? b : a);
      if (d !== 0 && Math.abs(d) <= 7) lines.push([px(n[0] + n[2] - Math.min(glide, n[2])), cy(midi(n[1])), px(n[0] + n[2]), cy(midi(n[1]) + d)]);
    }
    if (!lines.length) return null;
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
    for (const [x0, y0, x1, y1] of lines) {
      const l = document.createElementNS(NS, 'line');
      for (const [k, v] of Object.entries({ x1: x0, y1: y0, x2: x1, y2: y1, stroke: '#ffffff', 'stroke-width': 2.5, 'stroke-linecap': 'round', opacity: .9 })) l.setAttribute(k, v);
      const tt = document.createElementNS(NS, 'title'); tt.textContent = 'グライド / ベンド(音程が滑る)'; l.append(tt); svg.append(l);
    }
    return svg;
  };
  const drawNotes = () => { layer.textContent = ''; for (const n of t.notes) layer.append(noteEl(n)); const gs = glideSvg(); if (gs) layer.append(gs); if (S.curVel) S.curVel.draw(); };
  const changed = () => { app.dirty(); drawNotes(); app.render(); };
  const markSel = () => { layer.querySelectorAll('.nt').forEach((el, i) => el.classList.toggle('sel', S.nsel.has(t.notes[i]))); if (S.curVel) S.curVel.draw(); };   // 要素は作り直さない(ダブルクリックを受けるため)
  const noteEl = n => {
    const e = h('div', { class: 'nt' + (S.nsel.has(n) ? ' sel' : ''), style: `background:${kc};opacity:${velOpacity(n[3])}`, title: 'velocity ' + n[3] + '(⌥+スクロールで変更。選択中の音はまとめて)' }); place(e, n);
    e.onwheel = ev => { const d = velWheel(ev); if (!d) return; for (const x of S.nsel.has(n) ? [...S.nsel] : [n]) x[3] = quantVel(x[3] + d); S.lastVel = n[3]; app.audio.blip(midi(n[1]), t); changed(); };
    e.onpointerdown = ev => {
      if (ev.button === 2 || ev.altKey || ev.metaKey || ev.ctrlKey) return; ev.stopPropagation();
      app.clearLaneSel();
      if (ev.shiftKey) { S.nsel.has(n) ? S.nsel.delete(n) : S.nsel.add(n); markSel(); return; }   // ⇧+クリック: 選択に追加 / 外す
      if (!S.nsel.has(n)) { S.nsel = new Set([n]); markSel(); }
      const r = e.getBoundingClientRect(); drag(ev, n, ev.clientX > r.right - edgeW(r.width) ? 'resize' : 'move', e);
    };
    const remove = gone => { t.notes = t.notes.filter(x => !gone.includes(x)); for (const x of gone) S.nsel.delete(x); app.dirty(); drawNotes(); app.render(); };
    e.oncontextmenu = ev => { ev.preventDefault(); remove(S.nsel.has(n) ? [...S.nsel] : [n]); };   // D と同じ規則: 選択中の音を指したら、選択ごと
    e.ondblclick = ev => { ev.preventDefault(); remove([n]); };
    e.erase = () => remove([n]);
    return e;
  };
  function pos(ev) { const r = layer.getBoundingClientRect(); return [clamp(Math.floor((ev.clientX - r.left) / RCW), 0, tc - 1), clamp(HI - Math.floor((ev.clientY - r.top) / RH), LO, HI)]; }
  function drag(ev, n, mode, el, fresh = false) {
    let moved = false;
    const group = mode === 'move' && S.nsel.has(n) ? [...S.nsel] : [n];
    const start = new Map(group.map(x => [x, [x[0], midi(x[1])]])), startLen = n[2];
    const mv = e2 => {
      if (Math.abs(e2.clientX - ev.clientX) > 3 || Math.abs(e2.clientY - ev.clientY) > 3) moved = true;
      const [c] = pos(e2);
      if (mode === 'move') {
        let db = Math.round((e2.clientX - ev.clientX) / RCW / S.snapC) * S.snapC / CELLS_PER_BEAT, dm = -Math.round((e2.clientY - ev.clientY) / RH);
        const m0 = start.get(n)[1];
        for (const [x, [b0, m00]] of start) { db = clamp(db, -b0, total() - x[2] - b0); dm = clamp(dm, LO - m00, HI - m00); }   // 全部が範囲内に収まるように
        const others = t.notes.filter(o => !start.has(o));
        if ([...start.values()].some(([b0, m00]) => others.some(o => sameSpot(o, b0 + db, m00 + dm)))) return;   // ほかの音の上には重ねない
        for (const [x, [b0, m00]] of start) { x[0] = Math.round((b0 + db) * 8) / 8; const nn = noteName(m00 + dm); if (x === n && nn !== x[1]) app.audio.blip(m0 + dm, t); x[1] = nn; }   // 位置は 0.125 拍刻み(溜めを保つ)
        group.forEach(x => { const el2 = x === n ? el : [...layer.children][t.notes.indexOf(x)]; if (el2) place(el2, x); });
      } else {
        const to = fresh ? Math.max(S.snapC, Math.round((c - Math.floor(n[0] * CELLS_PER_BEAT) + 1) / S.snapC) * S.snapC) / CELLS_PER_BEAT : startLen + Math.round((e2.clientX - ev.clientX) / RCW / S.snapC) * S.snapC / CELLS_PER_BEAT;
        n[2] = clamp(to, Math.min(.25, startLen), total() - n[0]); S.lastLen = n[2] * CELLS_PER_BEAT; place(el, n);
      }
    };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      const edited = fresh || n[2] !== startLen || group.some(x => x[0] !== start.get(x)[0] || midi(x[1]) !== start.get(x)[1]);
      if (edited) { app.dirty(); drawNotes(); app.render(); }
      else if (!moved) { S.nsel = new Set([n]); markSel(); }   // 動かさずに離した: この音だけを選ぶ(消さない)
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  function box(ev) {   // 選択ツールの空白ドラッグ(鉛筆では ⇧+ドラッグ): 範囲選択。⇧ なら追加
    const r0 = layer.getBoundingClientRect(), x0 = ev.clientX - r0.left, y0 = ev.clientY - r0.top;
    if (!ev.shiftKey) { S.nsel.clear(); markSel(); }
    const el = h('div', { class: 'selbox' }); layer.append(el);
    const mv = e2 => { const x1 = e2.clientX - r0.left, y1 = e2.clientY - r0.top; Object.assign(el.style, { left: Math.min(x0, x1) + 'px', top: Math.min(y0, y1) + 'px', width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px' }); };
    const up = e2 => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); el.remove();
      const x1 = e2.clientX - r0.left, y1 = e2.clientY - r0.top, L = Math.min(x0, x1), R = Math.max(x0, x1), T = Math.min(y0, y1), B = Math.max(y0, y1);
      if (R - L < 3 && B - T < 3) return;   // ただのクリック
      for (const n of t.notes) { const nl = n[0] * CELLS_PER_BEAT * RCW, nr = nl + n[2] * CELLS_PER_BEAT * RCW, nt = (HI - midi(n[1])) * RH; if (nr >= L && nl <= R && nt + RH >= T && nt <= B) S.nsel.add(n); }
      markSel();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  layer.onpointerdown = ev => {
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey) return;
    app.clearLaneSel();
    if (S.tool === 'select' || ev.shiftKey) { box(ev); return; }
    if (S.nsel.size) { S.nsel.clear(); markSel(); }
    const [c0, m] = pos(ev), c = sn(c0), len = Math.min(Math.max(S.lastLen, S.snapC), tc - c);
    const there = t.notes.find(o => sameSpot(o, c / CELLS_PER_BEAT, m));
    if (there) { S.nsel = new Set([there]); markSel(); return; }
    const n = [c / CELLS_PER_BEAT, noteName(m), len / CELLS_PER_BEAT, S.lastVel]; t.notes.push(n); S.nsel = new Set([n]); app.audio.blip(m, t);
    drawNotes(); const els = layer.querySelectorAll('.nt'); drag(ev, n, 'resize', els[els.length - 1], true);
  };
  layer.oncontextmenu = ev => ev.preventDefault();
  S.curRoll = { t, changed, drawNotes, ensureBars: end => { const need = Math.ceil(end / S.P.meter - 1e-9); if (need > MAX_BARS) return false; if (need > S.P.bars) fitBars(app, need); return true; } };
  drawNotes();
  inner.append(layer, h('div', { id: 'rph' }));
  wrap.append(inner);
  const center = { bass: 40, chord: 62, melody: 70 }[t.kind] || 62;
  const keep = S.rollKeep; S.rollKeep = null;
  setTimeout(() => { if (keep) { wrap.scrollTop = keep[0]; wrap.scrollLeft = keep[1]; } else wrap.scrollTop = Math.max(0, (HI - center) * RH - 90); }, 0);
  return wrap;
}

/* ピアノロールのキー操作: ⌘A 全選択 / Delete 削除 / 矢印 移動 / ⌘D 複製 / ⌘C ⌘V コピー・貼り付け(再生位置へ) */
export function rollKeys(app, e) {
  const S = app.s, R = S.curRoll;
  if (!R || S.tab !== 'edit' || app.sel() !== R.t || !$('#roll')) return false;
  const t = R.t, mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase(), total = S.P.bars * S.P.meter;
  const done = () => { e.preventDefault(); return true; };
  if (mod && key === 'a') { S.nsel = new Set(t.notes); R.drawNotes(); return done(); }
  // 貼り付け・複製は、音がある場所(同じ開始位置と高さ)には置かない
  const put = add => {
    const free = add.filter(n => !t.notes.some(o => sameSpot(o, n[0], midi(n[1]))));
    if (!free.length) { app.say('同じ場所に音があるので、置きませんでした'); return 0; }
    t.notes.push(...free); t.notes.sort((a, b) => a[0] - b[0]); S.nsel = new Set(free); R.changed(); app.renderBottom(); return free.length;
  };
  const picked = t.notes.filter(n => S.nsel.has(n));
  if (mod && key === 'v' && S.lastCopy === 'notes' && S.noteClip) {
    const base = S.cursor / CELLS_PER_BEAT, end = base + Math.max(...S.noteClip.map(n => n[0] + n[2]));
    if (!R.ensureBars(end)) { app.say(`小節は最大 ${MAX_BARS} までです`, 1); return done(); }
    const add = S.noteClip.map(n => [base + n[0], n[1], Math.min(n[2], S.P.bars * S.P.meter - base - n[0]), ...n.slice(3)]).filter(n => n[2] >= .25);
    const count = put(add); if (count) app.say(`${count} 個の音を貼り付けました`); return done();
  }
  if (!picked.length) return false;
  if (key === 'delete' || key === 'backspace') { t.notes = t.notes.filter(n => !S.nsel.has(n)); S.nsel.clear(); R.changed(); return done(); }
  if (mod && key === 'c') { const b0 = Math.min(...picked.map(n => n[0])); S.noteClip = picked.map(n => [n[0] - b0, n[1], n[2], ...n.slice(3)]); S.lastCopy = 'notes'; app.say(`${picked.length} 個の音をコピーしました(再生位置へ ⌘V)`); return done(); }
  if (mod && key === 'd') {
    const b0 = Math.min(...picked.map(n => n[0])), b1 = Math.max(...picked.map(n => n[0] + n[2])), span = b1 - b0;
    if (!R.ensureBars(b1 + span)) { app.say(`小節は最大 ${MAX_BARS} までです`, 1); return done(); }
    const add = picked.map(n => [n[0] + span, n[1], Math.min(n[2], S.P.bars * S.P.meter - n[0] - span), ...n.slice(3)]).filter(n => n[2] >= .25);
    put(add); return done();
  }
  const step = S.snapC / CELLS_PER_BEAT;
  const dir = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, e.shiftKey ? 12 : 1], arrowdown: [0, e.shiftKey ? -12 : -1] }[key];
  if (dir && !mod) {
    const others = t.notes.filter(n => !S.nsel.has(n));
    const inside = k => picked.every(n => n[0] + k * dir[0] >= 0 && n[0] + n[2] + k * dir[0] <= total && midi(n[1]) + k * dir[1] >= LO && midi(n[1]) + k * dir[1] <= HI);
    const clash = k => picked.some(n => others.some(o => sameSpot(o, n[0] + k * dir[0], midi(n[1]) + k * dir[1])));
    let k = 1; while (inside(k) && clash(k)) k++;   // 音がある場所は飛び越える
    if (!inside(k)) return done();
    for (const n of picked) { n[0] += k * dir[0]; n[1] = noteName(midi(n[1]) + k * dir[1]); }
    R.changed(); if (dir[1]) app.audio.blip(midi(picked[0][1]), t); return done();
  }
  return false;
}
