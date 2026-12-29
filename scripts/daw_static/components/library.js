// library: stem(音色の雛形)とプリセットの一覧・追加・編集・削除、「トラックを追加」の一覧
import { h, clamp } from '../core/dom.js';
import { KIND, chordName } from '../core/music.js';
import { addStem, applyPreset } from '../core/edits.js';
import { fxFields, fxVoice, soundPicker } from '../core/widgets.js';

const STEM_FILTERS = [['', 'すべて'], ['drum', 'ドラム'], ['bass', 'ベース'], ['chord', 'コード'], ['melody', 'メロディ'], ['fx', 'エフェクト']];
const KINDS = [['drum', 'ドラム(サンプル)'], ['bass', 'ベース'], ['chord', 'コード'], ['melody', 'メロディ'], ['fx', 'エフェクト(fx・サイドチェイン)']];
// AI が作った stem だけを表示する。AI 以外(手作り)は既定で非表示
const matcher = S => st => (S.showUserStems || st.source === 'ai') && (!S.stemK || st.kind === S.stemK) && (!S.stemQ || (st.name + ' ' + st.description + ' ' + st.voice.name).toLowerCase().includes(S.stemQ));

export function stemMenu(app, btn) {   // トラック追加メニュー: 選ぶと空のトラックが追加される
  const S = app.s;
  document.querySelectorAll('.spop').forEach(x => x.remove());
  const search = h('input', { type: 'text', placeholder: 'stem を検索(名前・説明・音色)', value: S.stemQ }), chips = h('div', { class: 'chips' }), list = h('div', { class: 'list' });
  const draw = () => {
    chips.textContent = ''; STEM_FILTERS.forEach(([k, l]) => chips.append(h('button', { class: k === S.stemK ? 'on' : '', onclick: () => { S.stemK = k; draw(); } }, l)));
    list.textContent = '';
    for (const st of S.stems.filter(matcher(S))) list.append(h('div', { class: 'srow', style: `border-left-color:${KIND[st.kind][1]}`, onclick: () => { pop.remove(); addStem(app, st); } }, h('b', { style: 'font-family:inherit' }, st.name), h('small', {}, `${st.voice.name} / ${st.description || KIND[st.kind][0]}`)));
    if (!list.children.length) list.append(h('div', { class: 'hint', style: 'padding:8px' }, '見つかりません'));
  };
  search.oninput = () => { S.stemQ = search.value.trim().toLowerCase(); draw(); };
  const r = btn.getBoundingClientRect();
  const pop = h('div', { class: 'spop', style: `left:${clamp(r.left, 8, innerWidth - 396)}px;top:${Math.max(8, r.top - 448)}px` }, search, chips, list, h('small', { class: 'hint' }, '選ぶと、音色だけが入った空のトラックが追加されます(AI が作った stem のみ表示。手作りの stem は「ライブラリ」で表示を切り替え)'));
  document.body.append(pop); draw(); search.focus();
  const away = ev => { if (!ev.target.closest('.spop') && ev.target !== btn) { pop.remove(); document.removeEventListener('pointerdown', away); } };
  setTimeout(() => document.addEventListener('pointerdown', away), 0);
}

async function deleteStem(app, st, after) {
  if (!confirm(`stem「${st.name}」を削除しますか?(曲のトラックは消えません)`)) return;
  try { await app.api('/api/stem/delete', { id: st.id }); await app.loadStems(); after?.(); app.render(); app.renderBottom(); app.say('stem を削除しました'); } catch (e) { app.say(e.message, 1); }
}

// stem 編集画面: 名前・説明・種類・音色をフォームで直す。右の「コード(JSON)」は stem の定義そのもの
function stemEditor(app, st) {
  const S = app.s, isNew = !st;
  const e = st ? JSON.parse(JSON.stringify(st)) : { name: '新しい stem', kind: 'melody', description: '', source: 'user', voice: { name: 'prophet', amp: 1, pan: 0, cutoff: 100, env: 'stab' } };
  const id = st ? st.id : null;
  const close = () => ov.remove();
  const fm = h('div', { class: 'fm' }), ta = h('textarea', { spellcheck: false });
  const clean = () => { const o = { name: e.name, kind: e.kind, description: e.description, source: e.source, voice: { ...e.voice } }; if (e.kind === 'drum') { delete o.voice.cutoff; delete o.voice.env; } return o; };
  const sync = () => { ta.value = JSON.stringify(clean(), null, 2); };
  const audition = name => app.audio.audition({ kind: e.kind, voice: { pan: 0, cutoff: 100, env: 'stab', ...e.voice, ...(name ? { name } : {}) } });
  const build = () => {
    fm.textContent = '';
    const nm = h('input', { type: 'text', value: e.name, maxLength: 24, oninput: () => { e.name = nm.value; sync(); } });
    const ds = h('input', { type: 'text', value: e.description || '', maxLength: 120, oninput: () => { e.description = ds.value; sync(); } });
    const kd = h('select', {}); KINDS.forEach(([k, l]) => kd.append(new Option(l, k))); kd.value = e.kind;
    kd.onchange = () => { const was = e.kind; e.kind = kd.value; if (e.kind === 'fx') e.voice = fxVoice(app, 'reverb'); else { if (was === 'fx') e.voice = { name: e.kind === 'drum' ? 'bd_haus' : 'prophet' }; else if ((e.kind === 'drum') !== (was === 'drum')) e.voice.name = e.kind === 'drum' ? 'bd_haus' : 'prophet'; e.voice = { amp: 1, pan: 0, cutoff: 100, env: 'stab', ...e.voice }; } build(); sync(); };
    if (e.kind === 'fx') {
      fm.append(h('label', {}, '名前', nm), h('label', {}, '説明', ds), h('label', {}, '種類', kd));
      fxFields(app, fm, e.voice, sync, v => { e.voice = v; build(); sync(); });
      return;
    }
    const snd = soundPicker(app, e.kind, e.voice.name, n => { e.voice.name = n; sync(); }, audition);
    fm.append(h('label', {}, '名前', nm), h('label', {}, '説明', ds), h('label', {}, '種類', kd), h('label', {}, '音色', snd));
    const sl = (label, key, min, max, step) => { const v = h('span', { style: 'width:34px;text-align:right' }, String(e.voice[key])); const r = h('input', { type: 'range', min, max, step, value: e.voice[key], style: 'width:150px', oninput: () => { e.voice[key] = +r.value; v.textContent = r.value; sync(); } }); fm.append(h('label', {}, label, h('span', {}, r, v))); };
    sl('音量 amp', 'amp', 0, 32, .05); sl('定位 pan', 'pan', -1, 1, .1);
    if (e.kind !== 'drum') {
      sl('明るさ cutoff', 'cutoff', 20, 130, 1);
      const en = h('select', {}); [['pluck', 'pluck(短く)'], ['stab', 'stab(ふつう)'], ['pad', 'pad(ゆっくり)'], ['swell', 'swell(膨らむ)']].forEach(([k, l]) => en.append(new Option(l, k))); en.value = e.voice.env || 'stab';
      en.onchange = () => { e.voice.env = en.value; sync(); }; fm.append(h('label', {}, '音の形', en));
    }
    fm.append(h('button', { onclick: () => audition() }, '♪ 試聴'));
  };
  const applyJson = () => {
    try { const o = JSON.parse(ta.value); Object.assign(e, { name: String(o.name ?? e.name), kind: o.kind, description: String(o.description ?? ''), source: o.source === 'ai' ? 'ai' : 'user', voice: o.kind === 'fx' ? { ...fxVoice(app, S.cat.fx_info[o.voice?.name] ? o.voice.name : 'reverb'), ...o.voice } : { amp: 1, pan: 0, cutoff: 100, env: 'stab', ...o.voice } }); build(); sync(); app.say('JSON を反映しました(保存はまだです)'); }
    catch (err) { app.say('JSON が読めません: ' + err.message, 1); }
  };
  const save = async () => {
    try {
      const body = { stem: clean(), overwrite: !isNew }; if (id) body.id = id;
      const r = await app.api('/api/stem', body); await app.loadStems(); if (e.source !== 'ai' && !S.showUserStems) app.setShowUser(true); app.say(`stem「${e.name}」を保存しました(stems/${r.id}.json)`); close(); app.render(); app.renderBottom();
    } catch (err) { app.say(err.message, 1); }
  };
  const bt = h('div', { class: 'bt' });
  if (!isNew) bt.append(h('button', { onclick: () => deleteStem(app, st, close) }, '削除'));
  bt.append(h('button', { onclick: close }, 'キャンセル'), h('button', { class: 'on', onclick: save }, '保存'));
  const right = h('div', { class: 'fm' }, h('label', { style: 'justify-content:flex-start' }, 'コード(JSON)  音色の定義そのもの'), ta, h('button', { onclick: applyJson }, 'JSON を反映'));
  const ov = h('div', { class: 'ov', onpointerdown: ev => { if (ev.target === ov) close(); } }, h('div', { class: 'ovp' }, h('h2', {}, isNew ? '新しい stem' : 'stem を編集', h('small', { style: 'color:var(--dim);font-weight:400' }, id ? `stems/${id}.json` : '保存すると stems/ に追加されます')), fm, right, bt));
  document.body.append(ov); build(); sync();
}

const CARD = 'background:var(--panel2);border:1px solid var(--line);border-radius:6px;padding:8px;display:flex;flex-direction:column;gap:4px;border-left:3px solid ';
const DIM = { style: 'color:var(--dim)' };

export function library(app, pane) {
  const S = app.s, t = app.sel();
  const side = h('div', { class: 'settings' }, h('b', {}, 'stem を登録'),
    h('div', { class: 'hint' }, '選択中のトラックの音色だけを stems/ に雛形として保存します(パターン・音は保存しません。追加すると必ず空のトラックになります)。'),
    h('button', { onclick: () => stemEditor(app, null) }, '＋ 新しい stem を作る'));
  if (!t) side.append(h('div', { class: 'hint' }, 'トラックを選んでください'));
  else {
    const nm = h('input', { type: 'text', value: t.name }), ds = h('input', { type: 'text', placeholder: '一言の説明(任意)' });
    side.append(h('label', {}, '名前', nm), h('label', {}, '説明', ds), h('button', { onclick: async () => {
      const stem = { name: nm.value.trim() || t.name, kind: t.kind, voice: t.voice, description: ds.value };
      try {
        try { await app.api('/api/stem', { stem }); } catch (e) { if (!/登録済み/.test(e.message) || !confirm(e.message.replace(/。.*/, '') + '。上書きしますか?')) throw e; await app.api('/api/stem', { stem, overwrite: true }); }
        await app.loadStems(); if (!S.showUserStems) app.setShowUser(true); app.say(`stem「${stem.name}」を登録しました(手作りの stem も表示に切り替えました)`); app.render(); app.renderBottom();
      } catch (e) { app.say(e.message, 1); }
    } }, `「${t.name}」を stem に登録`));
  }
  const list = h('div', { style: 'flex:1;overflow:auto;padding:10px;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;align-content:start' });
  // 検索中は候補だけを描き直す(入力欄を作り直すと、日本語の変換が切れる)
  const count = h('small', { class: 'hint' }), cards = h('div', { style: 'display:contents' });
  const fq = h('input', { type: 'text', placeholder: 'stem を検索', value: S.stemQ, style: 'width:200px', oninput: () => { S.stemQ = fq.value.trim().toLowerCase(); drawCards(); } });
  list.append(h('div', { class: 'chips', style: 'grid-column:1/-1;display:flex;gap:4px;flex-wrap:wrap;align-items:center' }, fq, ...STEM_FILTERS.map(([k, l]) => h('button', { class: k === S.stemK ? 'on' : '', onclick: () => { S.stemK = k; app.renderBottom(); } }, l)), h('label', { style: 'display:flex;gap:4px;align-items:center;color:var(--dim)', title: 'AI が作った stem だけを表示しています' }, h('input', { type: 'checkbox', checked: S.showUserStems, onchange: ev => { app.setShowUser(ev.target.checked); app.renderBottom(); } }), 'AI 以外も表示'), count), cards);
  const drawCards = () => {
    const found = S.stems.filter(matcher(S));
    cards.textContent = ''; count.textContent = `${found.length} 件`;
    for (const st of found) {
      const [kn, kc] = KIND[st.kind];
      cards.append(h('div', { style: CARD + kc },
      h('div', { style: 'display:flex;gap:6px;align-items:center' }, h('span', { class: 'kd', style: `font-size:10px;color:#111;background:${kc};border-radius:3px;padding:0 4px;font-weight:700` }, kn), h('b', { style: 'flex:1' }, st.name)),
      h('small', DIM, `${st.kind === 'fx' ? 'fx' : st.kind === 'drum' ? 'sample' : 'synth'} :${st.voice.name}`),
      h('small', DIM, st.description || ''),
      h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, h('button', { onclick: () => addStem(app, st) }, '＋ 追加'), h('button', { onclick: () => stemEditor(app, st) }, '編集'), h('button', { onclick: () => deleteStem(app, st) }, '削除'))));
    }
    if (!found.length) cards.append(h('div', { class: 'hint', style: 'grid-column:1/-1' }, 'この条件の stem はありません。'));
  };
  drawCards();
  list.append(h('div', { style: 'grid-column:1/-1;margin-top:6px;font-weight:700' }, 'プリセット(曲まるごと)'));
  for (const pr of S.presets) {
    const q = pr.project;
    list.append(h('div', { style: CARD + 'var(--acc)' },
      h('b', {}, pr.name), h('small', DIM, `${q.bpm} BPM / ${q.bars} 小節 / ${q.tracks.length} トラック`),
      h('small', DIM, q.tracks.map(t => t.name).join('、')), h('small', DIM, q.prog.map(chordName).join(' → ')),
      h('div', { style: 'display:flex;gap:6px' }, h('button', { onclick: () => applyPreset(app, pr) }, '適用'),
        h('button', { onclick: async () => { if (!confirm(`プリセット「${pr.name}」を削除しますか?(いまの曲は変わりません)`)) return; try { await app.api('/api/preset/delete', { id: pr.id }); await app.loadPresets(); app.renderBottom(); app.say('プリセットを削除しました'); } catch (e) { app.say(e.message, 1); } } }, '削除'))));
  }
  if (!S.presets.length) list.append(h('div', { class: 'hint', style: 'grid-column:1/-1' }, 'まだありません。「☰」の「プリセット保存…」で、いまの曲(トラックの音色・パターン・コード進行ごと)を保存できます。'));
  pane.append(side, list);
}
