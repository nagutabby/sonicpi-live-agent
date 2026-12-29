<script lang="ts">
  // 再生系・LCD・道具の切り替え・ズーム・☰ メニュー
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { clamp, track } from '../lib/dom';
  import { applyPreset, newProject, saveAs, savePreset, sortTracks, toStart } from '../lib/edits';
  import { PCN } from '../lib/music';
  import { openLayer } from '../lib/popups';
  import Help from './parts/Help.svelte';
  let { app }: { app: App } = $props();
  const s = untrack(() => app.s);

  function setBpm(input: HTMLInputElement) {   // 空は取り消し
    const v = input.value.trim(); if (v !== '') s.P.bpm = clamp(+v, 40, 240);
    input.value = String(s.P.bpm); app.dirty();
  }
  function dragBpm(ev: PointerEvent) {   // BPM は、上下のドラッグでも変えられる
    if (ev.button !== 0) return;
    const b = ev.currentTarget as HTMLInputElement, y0 = ev.clientY, v0 = +b.value; let moved = false;
    track(e2 => { if (!moved && Math.abs(e2.clientY - y0) < 4) return; moved = true; e2.preventDefault(); b.value = String(clamp(Math.round(v0 + (y0 - e2.clientY) / 2), 40, 240)); },
      () => { if (moved) { b.blur(); setBpm(b); } });
  }
  const away = (e: Event) => { const el = e.target as Element; if (!el.closest('#menu') && !el.closest('#menubtn')) s.menu = false; };
</script>

<svelte:document onpointerdown={away} />

<div class="tg side">
  <button id="menubtn" title="曲・プリセット・並べ替え・ショートカット" onclick={() => { s.menu = !s.menu; }}>☰ <span id="songname">{s.P?.name ?? ''}</span></button>
  <button id="fs" class={!s.fs ? 'on' : ''} title="下のエディタを出し入れする(E または F)" onclick={() => app.setFs(!s.fs)}>エディタ</button>
  <span class="seg">
    <button id="tsel" class={s.tool === 'select' ? 'on' : ''} title="選択ツール(T で切り替え): クリックで選ぶ・ドラッグで移動・空白のドラッグで範囲選択" onclick={() => app.setTool('select')}>↖ 選択</button>
    <button id="tpen" class={s.tool === 'pencil' ? 'on' : ''} title="鉛筆ツール(T で切り替え): 空白をクリックして音を置く" onclick={() => app.setTool('pencil')}>✎ 鉛筆</button>
  </span>
</div>
<div class="tg">
  <button id="rew" title="先頭(ループ範囲があればその頭)へ戻る(Return)" onclick={() => toStart(app)}>⏮</button>
  <button id="stop" title="停止。止まっているときは先頭へ戻る" onclick={() => { const was = s.playing || s.waiting; app.audio.stop(); if (!was) toStart(app); }}>■</button>
  <button id="play" class={[s.waiting && 'wait', s.playing && 'on']} disabled={s.waiting} title="再生/停止(スペース)。再生位置から Sonic Pi の本物の音で鳴ります(スピーカーから音が出ます)" onclick={() => s.playing ? app.audio.stop() : app.audio.start()}>▶</button>
  <button id="cycle" class={s.loop ? 'on' : ''} title="サイクル(繰り返し再生)の入り切り(C)" onclick={() => app.setLoop(!s.loop)}>↻</button>
  <input id="loop" type="checkbox" checked={s.loop} hidden />
  <button id="lrange" hidden={!s.loopR} title="ループ範囲を解除(⇧+クリックで小節を 2 つ選ぶと範囲になります)" onclick={() => { s.loopR = null; s.loopPend = null; }}>{s.loopR ? `範囲 ${s.loopR.a + 1}〜${s.loopR.b + 1} 小節 ×` : ''}</button>
  <div id="lcd">
    <div class="f"><div id="time">1.1.1</div><small>小節.拍.16分</small></div>
    <div class="f"><input id="bpm" type="number" min="40" max="240" title="クリックで入力、上下にドラッグで変更" value={s.P?.bpm ?? ''} onchange={ev => setBpm(ev.currentTarget)} onpointerdown={dragBpm} /><small>BPM</small></div>
    <div class="f"><div id="meter">{s.P ? `${s.P.meter}/4` : '4/4'}</div><small>拍子</small></div>
    <div class="f"><div class="kk">
      <select id="kroot" value={s.P?.key.root} onchange={ev => { s.P.key.root = ev.currentTarget.value; app.dirty(); }}>{#each s.cat.roots as r (r)}<option value={r}>{PCN[r]}</option>{/each}</select>
      <select id="kscale" value={s.P?.key.scale} onchange={ev => { s.P.key.scale = ev.currentTarget.value as 'major' | 'minor'; app.dirty(); }}><option value="major">メジャー</option><option value="minor">マイナー</option></select>
    </div><small>キー</small></div>
  </div>
</div>
<div class="tg side right">
  <span id="msg" class={s.msg.warn ? 'warn' : ''} title={s.msg.text}>{s.msg.text}</span>
  <select id="snap" title="スナップ(音を置く・動かす単位)" value={String(s.snapC)} onchange={ev => { s.snapC = +ev.currentTarget.value; }}><option value="4">1拍</option><option value="2">1/2拍</option><option value="1">1/4拍</option></select>
  <button id="zout" title="縮小(ピンチでも)" onclick={() => app.zoomAt(s.zoom / 1.25)}>－</button><button id="zin" title="拡大(ピンチでも)" onclick={() => app.zoomAt(s.zoom * 1.25)}>＋</button>
</div>
<div id="menu" hidden={!s.menu}>
  <label>曲 <select id="proj" value={s.P?.name} onchange={ev => app.loadProject(ev.currentTarget.value)}>{#each s.projects as n (n)}<option value={n}>{n}</option>{/each}</select></label>
  <button id="new" onclick={() => { const n = prompt('新しい曲の名前(英数字・_・-)', 'song_' + (Date.now() % 10000)); if (n) newProject(app, n); }}>新規の曲…</button>
  <button id="saveas" title="いまの曲を、新しい名前で複製する(元の曲は残る)" onclick={() => { const n = prompt('別名で保存する名前(英数字・_・-)', s.P.name + '_copy'); if (n) saveAs(app, n); }}>別名で保存…</button>
  <label>プリセット <select id="preset" value="" onchange={ev => { const pr = s.presets.find(x => x.id === ev.currentTarget.value); ev.currentTarget.value = ''; if (pr) applyPreset(app, pr); }}><option value="">プリセットを読み込む…</option>{#each s.presets as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
  <button id="psave" title="いまの曲を、トラックの音色・パターン・コード進行ごと保存" onclick={() => savePreset(app)}>プリセット保存…</button>
  <div class="two"><button id="sortasc" title="ドラム → ベース → コード → メロディ → エフェクトの順に固定して、名前の昇順に並べ替える" onclick={() => sortTracks(app, 1)}>▲ 名前の昇順</button><button id="sortdesc" title="ドラム → ベース → コード → メロディ → エフェクトの順に固定して、名前の降順に並べ替える" onclick={() => sortTracks(app, -1)}>▼ 降順</button></div>
  <button id="help" onclick={() => openLayer('ov', Help, {})}>ショートカット一覧</button>
</div>
