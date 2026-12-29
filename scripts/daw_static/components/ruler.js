// ruler: 小節番号・再生位置・セクション名・ループ範囲・小節の増減
import { h } from '../core/dom.js';
import { MAX_BARS } from '../core/music.js';
import { lastBarLoss, loopPick, selectBar, setBars } from '../core/edits.js';

function markerEdit(app, b) {
  const P = app.s.P, cur = (P.markers.find(m => m.bar === b) || {}).name || '';
  const v = prompt(`${b + 1} 小節目のセクション名(イントロ・サビなど。空で削除)`, cur); if (v === null) return;
  P.markers = P.markers.filter(m => m.bar !== b); if (v.trim()) P.markers.push({ bar: b, name: v.trim().slice(0, 16) });
  P.markers.sort((x, y) => x.bar - y.bar); app.dirty(); app.render();
}

function removeLastBar(app) {
  const n = app.s.P.bars, { gone, cut, marker } = lastBarLoss(app);
  const loss = [gone && `${gone} 音が消えます`, cut && `${cut} 音が短くなります`, marker && `セクション名「${marker.name}」が消えます`].filter(Boolean);
  if (loss.length && !confirm(`${n} 小節目を削除すると、${loss.join('。')}。削除しますか?`)) return;
  setBars(app, n - 1);
}

export function rulerRow(app) {
  const S = app.s, P = S.P, cb = app.cellsBar();
  const rr = h('div', { class: 'rr' });
  P.markers ||= [];
  for (let b = 0; b < P.bars; b++) {
    const mk = P.markers.find(m => m.bar === b), inLoop = S.loopR && b >= S.loopR.a && b <= S.loopR.b;
    rr.append(h('div', { class: 'bn' + (S.bsel.track === null && S.bsel.bars.has(b) ? ' sel' : '') + (inLoop ? ' lr' : '') + (mk ? ' mkb' : ''), title: 'クリック: 小節を選択して再生位置を移動 / ⌘+クリック: 複数選択 / ⇧+クリック2回: ループ範囲 / ダブルクリック: セクション名', style: `width:calc(var(--cw)*${cb})`,
      onclick: ev => { if (ev.shiftKey) return loopPick(app, b); const add = ev.metaKey || ev.ctrlKey; if (!add) S.cursor = b * cb; selectBar(app, b, add, null); if (!add && !S.playing) app.setPlayhead(S.cursor); if (!add) app.audio.seek(S.cursor); },
      ondblclick: () => markerEdit(app, b) }, String(b + 1), mk ? h('span', { class: 'mk' }, mk.name) : null));
  }
  const bb = (l, tip, dis, fn) => h('button', { title: tip, disabled: dis, onclick: fn }, l);
  rr.append(h('div', { class: 'barctl' }, bb('＋', '小節を末尾に追加', P.bars >= MAX_BARS, () => setBars(app, P.bars + 1)), bb('－', '末尾の小節を削除', P.bars <= 1, () => removeLastBar(app))));
  return h('div', { class: 'rrow' }, h('div', { class: 'rl' }, 'トラック'), rr);
}
