// arrangement: ルーラー・コード進行・トラックの行(header + lane)・「トラックを追加」を組み立てる
import { $, h } from '../core/dom.js';
import { rulerRow } from './ruler.js';
import { chordRow } from './chord-track.js';
import { trackHeader } from './track-header.js';
import { trackLane } from './track-lane.js';
import { stemMenu } from './library.js';

export function renderArrangement(app) {
  const tl = $('#tl'); tl.textContent = '';
  tl.append(rulerRow(app), chordRow(app));
  for (const t of app.s.P.tracks) tl.append(h('div', { class: 'row2' }, trackHeader(app, t), trackLane(app, t)));
  const btn = h('button', { class: 'on', onclick: () => stemMenu(app, btn) }, '＋ トラックを追加…');
  tl.append(h('div', { class: 'addrow' }, btn));
}
