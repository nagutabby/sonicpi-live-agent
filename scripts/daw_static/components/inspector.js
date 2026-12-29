// inspector: 選んだトラックの音色・音量・パン・エフェクトの設定
import { h } from '../core/dom.js';
import { dbText } from '../core/music.js';
import { ampFader, colorInput, fxFields, soundPicker } from '../core/widgets.js';

export function inspector(app, t) {
  const S = app.s, el = h('div', { class: 'settings' });
  if (t.kind === 'fx') {
    el.append(h('b', {}, t.name), colorInput(app, t));
    fxFields(app, el, t.voice, app.dirty, v => { t.voice = v; if (v.name === 'sidechain') t.steps ??= '.'.repeat(app.totalCells()); else delete t.steps; app.dirty(); app.render(); app.renderBottom(); }, app.render);
    const tg = h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, h('span', { class: 'hint' }, '対象(何も選ばなければ全トラック):'));
    for (const x of S.P.tracks.filter(x => x.kind !== 'fx')) tg.append(h('label', { style: 'display:flex;gap:3px;align-items:center' }, h('input', { type: 'checkbox', checked: t.targets.includes(x.id), onchange: ev => { t.targets = ev.target.checked ? [...t.targets, x.id] : t.targets.filter(i => i !== x.id); app.dirty(); app.render(); } }), x.name));
    el.append(tg, h('small', { class: 'hint' }, 'エフェクトの効果は、▶ で曲を鳴らして確認します(音色の試聴では鳴りません)。'));
    return el;
  }
  const snd = soundPicker(app, t.kind, t.voice.name, n => { t.voice.name = n; app.dirty(); app.render(); }, n => app.audio.audition({ ...t, voice: { ...t.voice, name: n } }));
  el.append(h('b', {}, t.name), colorInput(app, t), h('label', {}, '音色', snd));
  const sl = (label, key, min, max, step) => { const v = h('span', {}, String(t.voice[key])); const r = h('input', { type: 'range', min, max, step, value: t.voice[key], oninput: () => { t.voice[key] = +r.value; v.textContent = r.value; app.dirty(); }, onchange: () => app.render() }); el.append(h('label', {}, label, r, v)); };
  { const v = h('span', {}, dbText(t.voice.amp ?? 1)), r = ampFader(app, t), old = r.oninput; r.oninput = () => { old(); v.textContent = dbText(t.voice.amp); }; r.onchange = () => app.render(); el.append(h('label', {}, '音量', r, v)); }
  sl('定位 pan', 'pan', -1, 1, .1);
  if (t.kind !== 'drum') sl('明るさ cutoff', 'cutoff', 20, 130, 1);
  if (t.kind !== 'drum') { const e = h('select', {}); [['pluck', 'pluck(短く)'], ['stab', 'stab(ふつう)'], ['pad', 'pad(ゆっくり)'], ['swell', 'swell(膨らむ)']].forEach(([k, l]) => e.append(new Option(l, k))); e.value = t.voice.env; e.onchange = () => { t.voice.env = e.value; app.dirty(); }; el.append(h('label', {}, '音の形', e)); }
  return el;
}
