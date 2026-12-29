// chord-track: 小節ごとのコード進行と、コードの選択画面
import { h } from '../core/dom.js';
import { PCN, TYPE_LABEL, chordName } from '../core/music.js';
import { selectBar } from '../core/edits.js';
import { closePop, selOverlay } from '../core/widgets.js';

export const chordNotes = (app, c) => !c ? '' : app.s.cat.chords[c[1]].map(i => PCN[app.roots()[(app.roots().indexOf(c[0]) + i) % 12]]).join(' ');

function chordPop(app, i, ev) {
  const S = app.s, chords = S.cat.chords;
  closePop();
  const rg = h('div', { class: 'g' }), tg = h('div', { class: 'g' }), info = h('small', {}, '');
  const refresh = () => {
    const c = S.P.prog[i] || [];
    [...rg.children].forEach((b, k) => b.classList.toggle('on', app.roots()[k] === c[0]));
    [...tg.children].forEach((b, k) => b.classList.toggle('on', Object.keys(chords)[k] === c[1]));
    info.textContent = S.P.prog[i] ? `${chordName(c)} = ${chordNotes(app, c)}` : '(コードなし)';
  };
  const set = (k, v) => { const c = S.P.prog[i] || [S.P.key.root, 'major']; S.P.prog[i] = k === 0 ? [v, c[1]] : [c[0], v]; app.dirty(); app.render(); refresh(); app.audio.chordBlip(S.P.prog[i]); };
  app.roots().forEach(r => rg.append(h('button', { style: 'min-width:40px', onclick: () => set(0, r) }, PCN[r])));
  Object.keys(chords).forEach(t => tg.append(h('button', { onclick: () => set(1, t) }, TYPE_LABEL[t])));
  const p = h('div', { class: 'pop', style: `left:${Math.min(ev.clientX, innerWidth - 400)}px;top:${Math.min(ev.clientY + 10, innerHeight - 260)}px` },
    h('small', {}, `${i + 1} 小節目のコード`), h('small', {}, '根音'), rg, h('small', {}, '種類'), tg, info,
    h('div', { style: 'display:flex;gap:6px' }, h('button', { onclick: () => { S.P.prog[i] = null; app.dirty(); app.render(); refresh(); } }, 'コードを消す'), h('button', { onclick: closePop }, '閉じる')));
  document.body.append(p); refresh();
}

export function chordRow(app) {
  const cb = app.cellsBar();
  const head = h('div', { class: 'hd plain', style: 'cursor:default' }, h('span', { class: 'nm' }, 'コード進行'));
  const lane = h('div', { class: 'lane chordl' }), cells = h('div', { class: 'cells' });
  app.s.P.prog.forEach((c, i) => {
    cells.append(h('div', { class: 'cb', style: `width:calc(var(--cw)*${cb})`, onclick: ev => (ev.metaKey || ev.ctrlKey) ? selectBar(app, i, true, null) : chordPop(app, i, ev) }, h('b', { style: c ? '' : 'color:var(--dim);font-weight:400' }, c ? chordName(c) : '＋ コード'), h('small', {}, chordNotes(app, c))));
  });
  lane.append(cells); selOverlay(app, lane, null);
  return h('div', { class: 'row2' }, head, lane);
}
