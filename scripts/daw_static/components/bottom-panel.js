// bottom-panel: 下のパネル(タブ・高さ)。エディタのタブは inspector + piano-roll / velocity-lane を組み立てる
import { $, h, clamp } from '../core/dom.js';
import { inspector } from './inspector.js';
import { pianoRoll } from './piano-roll.js';
import { velocityLane } from './velocity-lane.js';
import { library } from './library.js';
import { codePane } from './code-pane.js';

const TABS = [['edit', 'エディタ'], ['stems', 'ライブラリ(stem・プリセット)'], ['code', 'Sonic Pi コード']];
const HINT_FX = 'エフェクトは曲全体にかかります。対象を選ぶと、そのトラックだけにかかります。';
const HINT_SC = 'サイドチェイン: 鉛筆ツール(T)でタイムラインをクリックして、対象の音量を下げる位置を置きます(キックと同じ位置にすると、キックに合わせて他の音が息をします)。';
const HINT_DRUM = 'ドラムは、鉛筆ツール(T)でタイムラインをクリックして音を置きます。選択ツールではクリックで選択、ドラッグで移動、空白のドラッグで範囲選択。右端をドラッグで長さ。削除は D(ポインタの下の音。押したままなぞると続けて消す)・Delete・2本指クリック・ダブルクリック。音の強さ(ベロシティ)は、下の編集欄で棒を縦にドラッグして決めます。';

function editorPane(app, pane) {
  app.s.curVel = null;
  const t = app.sel();
  if (!t) { pane.append(h('div', { class: 'hint', style: 'padding:14px' }, 'トラックを選ぶか、追加してください')); return; }
  pane.append(inspector(app, t));
  if (t.kind === 'fx') pane.append(h('div', { style: 'padding:14px;color:var(--dim);flex:1' }, t.steps != null ? HINT_SC : HINT_FX));
  else if (t.kind !== 'drum') {
    const roll = pianoRoll(app, t), vl = velocityLane(app, t);
    roll.addEventListener('scroll', () => { vl.scrollLeft = roll.scrollLeft; });   // ベロシティ欄の横位置を、ピアノロールにそろえる
    pane.append(h('div', { id: 'rcol' }, roll, vl));
  }
  else pane.append(h('div', { id: 'rcol' }, h('div', { style: 'padding:14px;color:var(--dim);flex:1' }, HINT_DRUM), velocityLane(app, t)));
}

export function renderBottomPanel(app) {
  const S = app.s;
  const tabs = $('#tabs'); tabs.textContent = '';
  for (const [k, l] of TABS) tabs.append(h('button', { class: S.tab === k ? 'on' : '', onclick: () => { S.tab = k; app.renderBottom(); } }, l));
  const pane = $('#pane'); pane.textContent = '';
  if (S.tab === 'stems') return library(app, pane);
  if (S.tab === 'code') return codePane(app, pane);
  editorPane(app, pane);
}

export function mountSplitter(app) {   // 下のパネルの高さを、ドラッグで変える
  const bot = $('#bot'), sp = $('#split'), KEY = 'botH';
  const setH = v => { bot.style.height = clamp(v, 120, innerHeight - 220) + 'px'; };
  try { const v = +localStorage.getItem(KEY); if (v) setH(v); } catch (e) { /* 無視 */ }
  sp.onpointerdown = ev => {
    ev.preventDefault(); sp.setPointerCapture(ev.pointerId); sp.classList.add('drag');
    const y0 = ev.clientY, h0 = bot.offsetHeight;
    const mv = e2 => setH(h0 + (y0 - e2.clientY));
    const up = () => { sp.removeEventListener('pointermove', mv); sp.removeEventListener('pointerup', up); sp.classList.remove('drag'); try { localStorage.setItem(KEY, bot.offsetHeight); } catch (e) { /* 無視 */ } app.render(); };
    sp.addEventListener('pointermove', mv); sp.addEventListener('pointerup', up);
  };
  sp.ondblclick = () => { bot.style.height = '330px'; try { localStorage.removeItem(KEY); } catch (e) { /* 無視 */ } app.render(); };
}
