// track-header: 番号(並べ替え)・アイコン・名前・M・S・音量・パン・右クリックのメニュー
import { h } from '../core/dom.js';
import { KIND, colorOf, isAudible } from '../core/music.js';
import { moveTrack } from '../core/edits.js';
import { ampFader, closePop, panKnob } from '../core/widgets.js';

const ICONS = {
  drum: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><ellipse cx="12" cy="10" rx="8" ry="3.5"/><path d="M4 10v7c0 2 3.600 3.500 8 3.500s8-1.500 8-3.500v-7M5 3l5 5M19 3l-5 5"/></svg>',
  bass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12c2-7 4-7 6 0s4 7 6 0 4-7 6 0"/></svg>',
  chord: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="1.500"/><path d="M9 5v14M15 5v14"/><path d="M9 5v8M15 5v8" stroke-width="4"/></svg>',
  melody: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 4l11-2v13.500a3 3 0 1 1-2-2.800V6.400L11 7.700v10.800a3 3 0 1 1-2-2.800z"/></svg>',
  fx: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11 2l2.200 6.800L20 11l-6.800 2.200L11 20l-2.200-6.800L2 11l6.800-2.200zM19 15l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/></svg>',
};

function renameTrack(app, t) { const v = prompt('トラック名', t.name); if (v) { t.name = v.slice(0, 24); app.dirty(); app.render(); app.renderBottom(); } }
function removeTrack(app, t) {
  // 対象が空のエフェクトは全トラックに掛かるので、対象がなくなるものはミュートする
  const orphans = app.s.P.tracks.filter(x => x !== t && x.kind === 'fx' && x.targets.length && x.targets.every(id => id === t.id));
  const note = orphans.length ? `\n対象がなくなるエフェクト(${orphans.map(x => x.name).join('、')})はミュートします。` : '';
  if (!confirm(`「${t.name}」を削除しますか?` + note)) return;
  const S = app.s;
  for (const x of orphans) x.mute = true;
  S.P.tracks = S.P.tracks.filter(x => x !== t); for (const x of S.P.tracks) if (x.targets) x.targets = x.targets.filter(id => id !== t.id);
  S.selId = S.P.tracks[0]?.id; app.clearLaneSel(); app.dirty(); app.render(); app.renderBottom();
}
function trackMenu(app, t, ev) {
  ev.preventDefault(); closePop();
  document.body.append(h('div', { class: 'pop', style: `left:${Math.min(ev.clientX, innerWidth - 200)}px;top:${Math.min(ev.clientY, innerHeight - 130)}px` },
    h('small', {}, t.name), h('button', { onclick: () => { closePop(); renameTrack(app, t); } }, '名前を変更…'), h('button', { onclick: () => { closePop(); removeTrack(app, t); } }, 'トラックを削除…')));
}

export function trackHeader(app, t) {
  const S = app.s, P = S.P;
  const sel = app.sel(), fxT = sel && sel.kind === 'fx' ? new Set(sel.targets.length ? sel.targets : P.tracks.filter(x => x.kind !== 'fx').map(x => x.id)) : null;   // 選んだエフェクトの対象を見せる
  const fx = t.kind === 'fx', gray = !isAudible(P, t);
  const hd = h('div', { class: 'hd' + (t.id === S.selId ? ' sel' : '') + (gray ? ' gray' : '') + (fxT && fxT.has(t.id) ? ' fxt' : ''),
    ondragover: ev => { if (S.dragTid) { ev.preventDefault(); hd.classList.add('dragover'); } }, ondragleave: () => hd.classList.remove('dragover'),
    ondrop: ev => { ev.preventDefault(); moveTrack(app, S.dragTid, t.id); }, onclick: () => { S.selId = t.id; app.render(); app.renderBottom(); },
    oncontextmenu: ev => trackMenu(app, t, ev) });
  hd.dataset.tid = t.id;
  const nm = h('span', { class: 'nm', title: 'ダブルクリックで名前を変更(右クリックで削除)', ondblclick: () => renameTrack(app, t) }, t.name);
  const m = h('button', { class: 'm' + (t.mute ? ' on' : ''), title: 'ミュート(複数可)', onclick: ev => { ev.stopPropagation(); t.mute = !t.mute; app.dirty(); app.render(); } }, 'M');
  const s = h('button', { class: 's' + (t.solo ? ' on' : ''), disabled: fx, title: 'ソロ(1 つだけ)', onclick: ev => { ev.stopPropagation(); const v = !t.solo; P.tracks.forEach(x => x.solo = false); t.solo = v; app.dirty(); app.render(); } }, 'S');
  // fx の行のスライダーは mix(サイドチェインは mix を持たないので、下げる深さ depth)
  const fxSlider = (label, get, set) => h('input', { type: 'range', min: 0, max: 1, step: .05, value: get(), title: label + get(), onclick: ev => ev.stopPropagation(), oninput: ev => { set(+ev.target.value); ev.target.title = label + ' ' + get(); app.dirty(); }, onchange: () => app.renderBottom() });
  const level = !fx ? ampFader(app, t)
    : t.voice.name === 'sidechain' ? fxSlider('depth(下げる深さ)', () => t.voice.params.depth, v => { t.voice.params.depth = v; })
    : fxSlider('mix(エフェクトのかかり具合)', () => t.voice.mix ?? 1, v => { t.voice.mix = v; });
  hd.append(h('span', { class: 'num', draggable: true, title: 'ドラッグで並べ替え', ondragstart: ev => { S.dragTid = t.id; ev.dataTransfer.setData('text/plain', t.id); }, ondragend: () => { S.dragTid = null; } }, String(P.tracks.indexOf(t) + 1)),
    h('span', { class: 'ic', style: `background:${colorOf(t)}`, title: KIND[t.kind][0], innerHTML: ICONS[t.kind] }),
    h('div', { class: 'mid' }, nm, h('div', { class: 'r2' }, m, s, level)),
    h('div', { class: 'side' }, fx ? null : panKnob(app, t)));
  hd.title = fx ? `${t.voice.name} → ` + (t.targets.length ? t.targets.map(i => (P.tracks.find(x => x.id === i) || {}).name).filter(Boolean).join('、') : '全トラック') : t.voice.name;
  return hd;
}
