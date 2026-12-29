// velocity-lane: 音のある場所に棒を置き、縦のドラッグで強さを決める(横になぞると続けて決められる)
import { h } from '../core/dom.js';
import { CELLS_PER_BEAT, VEL_MAX, colorOf, midi, quantVel } from '../core/music.js';

export function velocityLane(app, t) {   // 音程つき: t.notes の 4 番目、ドラム: t.hits の 2 番目
  const S = app.s, RCW = S.RCW;
  const drum = t.kind === 'drum', VI = drum ? 1 : 3, evs = () => drum ? t.hits : t.notes;
  const kc = colorOf(t), UH = 70, PAD = 10, HT = UH + PAD * 2, W = 48 + app.totalCells() * RCW;
  const lane = h('div', { id: 'vlane', class: drum ? 'sc' : '', style: `height:${HT + (drum ? 14 : 0)}px` });
  const inner = h('div', { id: 'vlin', style: `width:${W}px;height:${HT}px` });
  const y = v => PAD + UH - v / VEL_MAX * UH;
  inner.append(h('div', { class: 'vlab', title: 'ベロシティ(音の高さではなく、強さ)' }, ...[120, 100, 80, 60, 40, 20].map(v => h('span', { style: `top:${y(v) - 6}px` }, String(v)))));
  for (const v of [20, 40, 60, 80, 100, 120]) inner.append(h('div', { class: 'vline', style: `top:${y(v)}px` }));
  const bars = h('div', { style: 'position:absolute;left:48px;top:0;right:0;bottom:0' }), tip = h('div', { class: 'vtip', style: 'display:none' });
  inner.append(bars, tip);
  let hit = [], els = new Map();
  const isSel = e => drum ? S.dsel.tid === t.id && S.dsel.cells.has(Math.round(e[0] * CELLS_PER_BEAT)) : S.nsel.has(e);
  const paint = (e, el) => { el.style.height = e[VI] / VEL_MAX * UH + 'px'; el.style.top = y(e[VI]) + 'px'; el.title = 'velocity ' + e[VI]; };
  const draw = () => {
    bars.textContent = ''; hit = []; els = new Map();
    const groups = new Map();
    for (const e of evs()) { if (!groups.has(e[0])) groups.set(e[0], []); groups.get(e[0]).push(e); }
    for (const e of evs()) bars.append(h('div', { class: 'vband' + (isSel(e) ? ' sel' : ''), style: `left:${e[0] * CELLS_PER_BEAT * RCW}px;width:${Math.max(3, e[2] * CELLS_PER_BEAT * RCW - 1)}px;background:${kc}30` }));
    for (const [beat, g] of groups) {
      if (!drum) g.sort((a, b) => midi(a[1]) - midi(b[1]));
      const bw = Math.max(3, Math.min(10, Math.floor((RCW - 2) / g.length)));
      g.forEach((e, k) => {
        const x = beat * CELLS_PER_BEAT * RCW + k * bw, el = h('div', { class: 'vbar', style: `left:${x}px;width:${bw - 1}px;background:${kc}` });
        paint(e, el); bars.append(el); els.set(e, el); hit.push({ e, x0: x, x1: x + bw });
      });
    }
  };
  const velAt = ev => quantVel((PAD + UH - (ev.clientY - inner.getBoundingClientRect().top)) / UH * VEL_MAX);
  const pick = ev => { const x = ev.clientX - bars.getBoundingClientRect().left; return hit.find(o => x >= o.x0 && x < o.x1); };
  let painting = false;
  const apply = ev => {
    const o = pick(ev); if (!o) return;
    const d = velAt(ev) - o.e[VI];
    for (const x of isSel(o.e) ? evs().filter(isSel) : [o.e]) { x[VI] = quantVel(x[VI] + d); if (els.has(x)) paint(x, els.get(x)); }   // 選択中の音は、同じだけまとめて動かす
    S.lastVel = o.e[VI];
    const el = els.get(o.e); tip.textContent = o.e[VI]; tip.style.display = 'block'; tip.style.left = o.x0 + 48 + 'px'; tip.style.top = Math.max(0, y(o.e[VI]) - 16) + 'px'; if (el) el.title = 'velocity ' + o.e[VI];
  };
  inner.onpointerdown = ev => { if (ev.button !== 0 || ev.target.closest('.vlab')) return; painting = true; inner.setPointerCapture(ev.pointerId); apply(ev); };
  inner.onpointermove = ev => { if (painting) apply(ev); };
  const end = () => { if (!painting) return; painting = false; tip.style.display = 'none'; app.dirty(); if (S.curRoll && !drum) S.curRoll.drawNotes(); app.render(); };
  inner.onpointerup = end; inner.onpointercancel = end;
  S.curVel = { draw };
  draw(); lane.append(inner);
  return lane;
}
