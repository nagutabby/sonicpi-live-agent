// control-bar: 再生系・LCD・道具の切り替え・ズーム・☰ メニュー
import { $, h, clamp } from '../core/dom.js';
import { PCN } from '../core/music.js';
import { applyPreset, newProject, saveAs, savePreset, sortTracks, toStart } from '../core/edits.js';

const TEMPLATE = `
  <div class="tg side">
    <button id="menubtn" title="曲・プリセット・並べ替え・ショートカット">☰ <span id="songname"></span></button>
    <button id="fs" title="下のエディタを出し入れする(E または F)">エディタ</button>
    <span class="seg">
      <button id="tsel" title="選択ツール(T で切り替え): クリックで選ぶ・ドラッグで移動・空白のドラッグで範囲選択">↖ 選択</button>
      <button id="tpen" title="鉛筆ツール(T で切り替え): 空白をクリックして音を置く">✎ 鉛筆</button>
    </span>
  </div>
  <div class="tg">
    <button id="rew" title="先頭(ループ範囲があればその頭)へ戻る(Return)">⏮</button>
    <button id="stop" title="停止。止まっているときは先頭へ戻る">■</button>
    <button id="play" title="再生/停止(スペース)。再生位置から Sonic Pi の本物の音で鳴ります(スピーカーから音が出ます)">▶</button>
    <button id="cycle" title="サイクル(繰り返し再生)の入り切り(C)">↻</button>
    <input id="loop" type="checkbox" checked hidden>
    <button id="lrange" hidden title="ループ範囲を解除(⇧+クリックで小節を 2 つ選ぶと範囲になります)"></button>
    <div id="lcd">
      <div class="f"><div id="time">1.1.1</div><small>小節.拍.16分</small></div>
      <div class="f"><input id="bpm" type="number" min="40" max="240" title="クリックで入力、上下にドラッグで変更"><small>BPM</small></div>
      <div class="f"><div id="meter">4/4</div><small>拍子</small></div>
      <div class="f"><div class="kk"><select id="kroot"></select><select id="kscale"><option value="major">メジャー</option><option value="minor">マイナー</option></select></div><small>キー</small></div>
    </div>
  </div>
  <div class="tg side right">
    <span id="msg"></span>
    <select id="snap" title="スナップ(音を置く・動かす単位)"><option value="4">1拍</option><option value="2">1/2拍</option><option value="1" selected>1/4拍</option></select>
    <button id="zout" title="縮小(ピンチでも)">－</button><button id="zin" title="拡大(ピンチでも)">＋</button>
  </div>
  <div id="menu" hidden>
    <label>曲 <select id="proj"></select></label>
    <button id="new">新規の曲…</button>
    <button id="saveas" title="いまの曲を、新しい名前で複製する(元の曲は残る)">別名で保存…</button>
    <label>プリセット <select id="preset"></select></label>
    <button id="psave" title="いまの曲を、トラックの音色・パターン・コード進行ごと保存">プリセット保存…</button>
    <div class="two"><button id="sortasc" title="ドラム → ベース → コード → メロディ → エフェクトの順に固定して、名前の昇順に並べ替える">▲ 名前の昇順</button><button id="sortdesc" title="ドラム → ベース → コード → メロディ → エフェクトの順に固定して、名前の降順に並べ替える">▼ 降順</button></div>
    <button id="help">ショートカット一覧</button>
  </div>`;

const SHORTCUTS = [['Space', '再生 / 停止'], ['Return', '先頭へ戻る'], ['C', 'サイクル(繰り返し)の入り切り'], ['E・F', '下のエディタを出し入れ'], ['T', '選択ツール / 鉛筆ツールの切り替え'],
  ['選択ツール', 'クリックで選択(⇧ で追加)/ ドラッグで移動 / 空白のドラッグで範囲選択'], ['鉛筆ツール', '空白をクリックして音を置く(そのままドラッグで長さ)'], ['D', 'ポインタの下の音を削除(押したままなぞると続けて消す)'], ['Delete', '選んだ音を削除'], ['2本指クリック(音)', 'その音を削除(選択中の音なら選択ごと)'], ['ダブルクリック(音)', 'その音を削除'], ['⌥+スクロール(音の上)', 'ベロシティを変える'], ['⌘Z / ⌘⇧Z・⌘Y', '元に戻す / やり直す'], ['⌘+クリック(小節)', '小節を複数選択(ルーラー = 全トラック、行 = そのトラック)'], ['⌘C / ⌘V', '小節(音を選んでいるときは音)をコピー / 貼り付け'], ['Esc', '重ねた画面を閉じる / 選択を解除'],
  ['ルーラーをクリック', '小節を選んで再生位置を移動'], ['⇧+クリック 2 回', 'ループ範囲(上の「範囲 … ×」で解除)'], ['ダブルクリック(ルーラー)', 'セクション名'], ['ピンチ・Ctrl+ホイール', '指の位置を中心に拡大 / 縮小'],
  ['ドラム: ⌘A / ← →', 'このトラックの音をすべて選択 / 選んだ音を移動'], ['ドラム: ⌘D', '選んだ音を後ろに複製(次の拍にそろえる)'], ['ピアノロール: ⌘A', 'このトラックの音をすべて選択'], ['ピアノロール: ⌘D', '選んだ音を、すぐ後ろに複製'], ['ピアノロール: ← → ↑ ↓', '選んだ音を移動(⇧+↑↓ でオクターブ)'], ['トラックを右クリック', '名前の変更・削除']];

function showHelp() {
  const ov = h('div', { class: 'ov', onpointerdown: ev => { if (ev.target === ov) ov.remove(); } }, h('div', { class: 'ovp', style: 'max-width:640px;display:block' }, h('h2', {}, 'ショートカット'), h('div', { class: 'kbd' }, ...SHORTCUTS.flatMap(([k, d]) => [h('b', {}, k), h('span', {}, d)])), h('div', { style: 'margin-top:12px' }, h('button', { onclick: () => ov.remove() }, '閉じる'))));
  document.body.append(ov);
}

const options = (sel, list, value) => {   // 中身が変わったときだけ作り直す(開いている一覧を閉じない)
  const key = JSON.stringify(list); if (sel.dataset.key !== key) { sel.textContent = ''; for (const [label, v] of list) sel.append(new Option(label, v)); sel.dataset.key = key; }
  sel.value = value;
};

export function mountControlBar(app) {
  const S = app.s;
  $('#top').innerHTML = TEMPLATE;
  for (const r of S.cat.roots) $('#kroot').append(new Option(PCN[r], r));
  const update = () => {
    if (S.P) {
      $('#bpm').value = S.P.bpm; $('#kroot').value = S.P.key.root; $('#kscale').value = S.P.key.scale;
      $('#meter').textContent = `${S.P.meter}/4`; $('#songname').textContent = S.P.name;
    }
    options($('#proj'), S.projects.map(n => [n, n]), S.P?.name);
    options($('#preset'), [['プリセットを読み込む…', ''], ...S.presets.map(p => [p.name, p.id])], '');
    $('#tsel').classList.toggle('on', S.tool === 'select'); $('#tpen').classList.toggle('on', S.tool === 'pencil');
    $('#fs').classList.toggle('on', !document.body.classList.contains('fs'));
    $('#loop').checked = S.loop; $('#cycle').classList.toggle('on', S.loop);
    $('#play').disabled = S.waiting; $('#play').classList.toggle('wait', S.waiting); $('#play').classList.toggle('on', S.playing);
    const x = $('#lrange'); x.hidden = !S.loopR; if (S.loopR) x.textContent = `範囲 ${S.loopR.a + 1}〜${S.loopR.b + 1} 小節 ×`;
  };

  $('#play').onclick = () => S.playing ? app.audio.stop() : app.audio.start();
  $('#stop').onclick = () => { const was = S.playing || S.waiting; app.audio.stop(); if (!was) toStart(app); };
  $('#rew').onclick = () => toStart(app);
  $('#cycle').onclick = () => app.setLoop(!S.loop);
  $('#lrange').onclick = () => { S.loopR = null; S.loopPend = null; app.render(); update(); };
  $('#fs').onclick = () => app.setFs(!document.body.classList.contains('fs'));
  $('#tsel').onclick = () => app.setTool('select');
  $('#tpen').onclick = () => app.setTool('pencil');
  $('#zin').onclick = () => app.zoomAt(S.zoom * 1.25);
  $('#zout').onclick = () => app.zoomAt(S.zoom / 1.25);
  $('#snap').onchange = e => { S.snapC = +e.target.value; };
  $('#bpm').onchange = e => { const v = e.target.value.trim(); if (v !== '') S.P.bpm = clamp(+v, 40, 240); e.target.value = S.P.bpm; app.dirty(); };   // 空は取り消し
  $('#kroot').onchange = e => { S.P.key.root = e.target.value; app.dirty(); app.render(); app.renderBottom(); };
  $('#kscale').onchange = e => { S.P.key.scale = e.target.value; app.dirty(); app.render(); app.renderBottom(); };
  {   // BPM は、上下のドラッグでも変えられる
    const b = $('#bpm');
    b.onpointerdown = ev => {
      if (ev.button !== 0) return;
      const y0 = ev.clientY, v0 = +b.value; let moved = false;
      const mv = e2 => { if (!moved && Math.abs(e2.clientY - y0) < 4) return; moved = true; e2.preventDefault(); b.value = clamp(Math.round(v0 + (y0 - e2.clientY) / 2), 40, 240); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (moved) { b.blur(); b.onchange({ target: b }); } };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    };
  }
  $('#menubtn').onclick = () => { $('#menu').hidden = !$('#menu').hidden; };
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#menu') && !e.target.closest('#menubtn')) $('#menu').hidden = true; });
  $('#proj').onchange = e => app.loadProject(e.target.value);
  $('#new').onclick = () => { const n = prompt('新しい曲の名前(英数字・_・-)', 'song_' + (Date.now() % 10000)); if (n) newProject(app, n); };
  $('#saveas').onclick = () => { const n = prompt('別名で保存する名前(英数字・_・-)', S.P.name + '_copy'); if (n) saveAs(app, n); };
  $('#psave').onclick = () => savePreset(app);
  $('#preset').onchange = e => { const pr = S.presets.find(x => x.id === e.target.value); e.target.value = ''; if (pr) applyPreset(app, pr); };
  $('#sortasc').onclick = () => sortTracks(app, 1);
  $('#sortdesc').onclick = () => sortTracks(app, -1);
  $('#help').onclick = showHelp;
  return { update };
}
