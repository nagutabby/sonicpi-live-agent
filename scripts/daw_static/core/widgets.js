// 複数の部品で使う小さな UI(つまみ・フェーダー・音色の選択・エフェクトの入力欄・ポップアップ)
import { $, h, clamp } from './dom.js';
import { DB_MIN, DB_MAX, VEL_STEP, colorOf, dbText, fromDb, toDb } from './music.js';

export const closePop = () => document.querySelectorAll('.pop').forEach(p => p.remove());
document.addEventListener('pointerdown', e => { if (!e.target.closest('.pop') && !e.target.closest('.cb')) closePop(); });

export const edgeW = w => Math.min(14, w * .4);   // 音の右端の、長さを変えるつかみしろ(px)

/* 音の上のスクロールは、ふつうは画面の移動。⌥ を押しているときだけベロシティを変える。トラックパッドは細かい信号が続くので、40px 分ためて 1 段 */
let wheelAcc = 0;
export function velWheel(ev) {
  if (!ev.altKey || ev.ctrlKey || ev.metaKey) return 0;
  ev.preventDefault(); wheelAcc += ev.deltaY;
  if (Math.abs(wheelAcc) < 40) return 0;
  const d = wheelAcc < 0 ? VEL_STEP : -VEL_STEP; wheelAcc = 0; return d;
}

export function panKnob(app, t) {
  const k = h('div', { class: 'knob' }, h('i'));
  const paint = () => { const v = t.voice.pan ?? 0; k.style.setProperty('--a', v * 135 + 'deg'); k.title = `pan(左右の位置) ${v}。上下にドラッグ、ダブルクリックで中央`; };
  const set = v => { t.voice.pan = Math.round(clamp(v, -1, 1) * 100) / 100; paint(); app.dirty(); };
  k.onclick = ev => ev.stopPropagation();
  k.ondblclick = ev => { ev.stopPropagation(); set(0); app.renderBottom(); };
  k.onpointerdown = ev => {
    if (ev.button !== 0) return; ev.stopPropagation(); ev.preventDefault(); k.setPointerCapture(ev.pointerId);
    const y0 = ev.clientY, v0 = t.voice.pan ?? 0; let moved = false;
    k.onpointermove = e2 => { if (!moved && Math.abs(e2.clientY - y0) < 3) return; moved = true; set(v0 + (y0 - e2.clientY) / 80); };
    k.onpointerup = k.onpointercancel = () => { k.onpointermove = k.onpointerup = k.onpointercancel = null; if (moved) app.renderBottom(); };
  };
  paint(); return k;
}

export function ampFader(app, t) {   // 曲のトラックの音量(dB 目盛り)
  const r = h('input', { type: 'range', min: DB_MIN, max: DB_MAX, step: .1, value: toDb(t.voice.amp ?? 1), onclick: ev => ev.stopPropagation() });
  const paint = () => { r.title = `音量 ${dbText(t.voice.amp ?? 1)}(amp ${t.voice.amp ?? 1})。音ごとの強さは、下のベロシティ編集欄`; };
  r.oninput = () => { t.voice.amp = fromDb(+r.value); paint(); app.dirty(); };
  r.onchange = () => app.renderBottom();
  paint(); return r;
}

export const colorInput = (app, t) => h('label', {}, '色', h('input', { type: 'color', value: colorOf(t), style: 'padding:0;width:34px;height:24px', oninput: ev => { t.color = ev.target.value; app.dirty(); app.render(); } }));

// 音色の選択画面: 検索・分類・説明つき。選ぶと鳴る(サンプルは Sonic Pi の本物の音。シンセはブラウザの簡易音)
const SYNTH_CATS = ['基本の音', 'ベース', 'リード', 'パッド', '鍵盤・ベル', 'ノイズ', '808 の打楽器', 'その他'];
export function soundPicker(app, kind, value, onPick, preview) {
  const cat = app.s.cat;
  const soundList = () => kind === 'drum' ? cat.samples.map(n => ({ n, c: cat.sample_group[n], d: '' })) : cat.synths.map(n => ({ n, c: cat.synth_info[n][0], d: cat.synth_info[n][1] }));
  const btn = h('button', { style: 'width:150px;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', title: '音色を選ぶ' }, value + ' ▾');
  btn.onclick = () => {
    document.querySelectorAll('.spop').forEach(x => x.remove());
    const items = soundList(), cats = [...new Set(items.map(i => i.c))].sort((a, b) => kind === 'drum' ? a.localeCompare(b, 'ja') : SYNTH_CATS.indexOf(a) - SYNTH_CATS.indexOf(b));
    let cur = value, catSel = '', q = '';
    const search = h('input', { type: 'text', placeholder: '検索(名前・説明・分類)' }), chips = h('div', { class: 'chips' }), list = h('div', { class: 'list' });
    const draw = () => {
      chips.textContent = '';
      for (const c of ['', ...cats]) chips.append(h('button', { class: c === catSel ? 'on' : '', onclick: () => { catSel = c; draw(); } }, c || 'すべて'));
      list.textContent = '';
      const rows = items.filter(i => (!catSel || i.c === catSel) && (!q || (i.n + ' ' + i.d + ' ' + i.c).toLowerCase().includes(q)));
      for (const i of rows) list.append(h('div', { class: 'srow' + (i.n === cur ? ' on' : ''), onclick: () => { cur = i.n; btn.textContent = i.n + ' ▾'; onPick(i.n); preview(i.n); draw(); } }, h('b', {}, i.n), h('small', {}, (i.d || i.c))));
      if (!rows.length) list.append(h('div', { class: 'hint', style: 'padding:8px' }, '見つかりません'));
    };
    search.oninput = () => { q = search.value.trim().toLowerCase(); draw(); };
    const r = btn.getBoundingClientRect();
    const pop = h('div', { class: 'spop', style: `left:${clamp(r.left, 8, innerWidth - 396)}px;top:${r.bottom + 4 + 440 > innerHeight ? Math.max(8, r.top - 444) : r.bottom + 4}px` }, search, chips, list,
      h('small', { class: 'hint' }, kind === 'drum' ? 'クリックで選択して鳴らします(Sonic Pi の本物のサンプル)' : 'クリックで選択して鳴らします(ブラウザの簡易音。本物の音は ▶ で鳴らします)'));
    document.body.append(pop); draw(); search.focus();
    const away = ev => { if (!ev.target.closest('.spop') && ev.target !== btn) { pop.remove(); document.removeEventListener('pointerdown', away); } };
    setTimeout(() => document.addEventListener('pointerdown', away), 0);
    pop.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.stopPropagation(); pop.remove(); } });
  };
  return btn;
}

export const fxVoice = (app, name) => { const d = app.s.cat.fx_info[name]; return { name, mix: d.mix, params: Object.fromEntries(Object.entries(d.params).map(([k, q]) => [k, q[3]])) }; };
// エフェクトの入力欄(種類・mix・パラメータ)。inspector と stem の編集画面で共有する
export function fxFields(app, host, v, onchange, onname, oncommit = () => {}) {
  const info = app.s.cat.fx_info;
  const sel = h('select', {}); for (const [n, d] of Object.entries(info)) sel.append(new Option(`${d.label}(${n})`, n)); sel.value = v.name;
  sel.onchange = () => onname(fxVoice(app, sel.value));
  host.append(h('label', {}, 'エフェクト', sel), h('small', { class: 'hint' }, info[v.name].desc));
  const sl = (label, get, set, lo, hi) => { const step = hi > 1000 ? 100 : hi - lo <= 2 ? .01 : hi - lo <= 20 ? .05 : 1; const x = h('span', {}, String(get())); const r = h('input', { type: 'range', min: lo, max: hi, step, value: get(), oninput: () => { set(+r.value); x.textContent = r.value; onchange(); }, onchange: () => oncommit() }); host.append(h('label', {}, label, r, x)); };
  if (v.name !== 'sidechain') sl('かかり具合 mix', () => v.mix, x => { v.mix = x; }, 0, 1);
  for (const [k, q] of Object.entries(info[v.name].params)) sl(`${q[0]} ${k}`, () => v.params[k], x => { v.params[k] = x; }, q[1], q[2]);
}

export function selOverlay(app, lane, tid) {   // 選択中の小節の帯
  const { bsel } = app.s; if (bsel.track !== tid) return;
  for (const b of bsel.bars) lane.append(h('div', { class: 'selbar', style: `left:calc(var(--cw)*${b * app.cellsBar()});width:calc(var(--cw)*${app.cellsBar()})` }));
}
