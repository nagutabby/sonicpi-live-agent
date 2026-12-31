<script lang="ts">
  // stem(音色の雛形)とプリセットの一覧・追加・編集・削除
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { addStem, applyPreset } from '../lib/edits';
  import { KIND, chordName } from '../lib/music';
  import { openLayer } from '../lib/popups';
  import { STEM_FILTERS, deleteStem, matcher } from '../lib/stems';
  import type { Preset, Stem, Track } from '../lib/types';
  import StemEditor from './parts/StemEditor.svelte';
  let { app }: { app: App } = $props();
  const s = untrack(() => app.s);
  const t = $derived(app.sel());
  const found = $derived(s.stems.filter(matcher(s)));
  const CARD = 'background:var(--panel2);border:1px solid var(--line);border-radius:6px;padding:8px;display:flex;flex-direction:column;gap:4px;border-left:3px solid ';
  let name = $state(''), desc = $state('');
  $effect.pre(() => { const tr = t; untrack(() => { name = tr?.name ?? ''; desc = ''; }); });   // 選んだトラックが変わったら、入力欄を入れ直す

  async function register(tr: Track) {
    const stem = { name: name.trim() || tr.name, kind: tr.kind, voice: tr.voice, description: desc };
    try {
      try { await app.api('/api/stem', { stem }); } catch (e: any) { if (!/登録済み/.test(e.message) || !confirm(e.message.replace(/。.*/, '') + '。上書きしますか?')) throw e; await app.api('/api/stem', { stem, overwrite: true }); }
      await app.loadStems(); if (!s.showUserStems) app.setShowUser(true); app.say(`stem「${stem.name}」を登録しました(手作りの stem も表示に切り替えました)`);
    } catch (e: any) { app.say(e.message, 1); }
  }
  async function removePreset(pr: Preset) {
    if (!confirm(`プリセット「${pr.name}」を削除しますか?(いまの曲は変わりません)`)) return;
    try { await app.api('/api/preset/delete', { id: pr.id }); await app.loadPresets(); app.say('プリセットを削除しました'); } catch (e: any) { app.say(e.message, 1); }
  }
  const edit = (st: Stem | null) => openLayer('ov', StemEditor, { app, st });
  const engine = (st: Stem) => st.kind === 'fx' ? 'fx' : st.voice.name === 'noise_eq' ? 'noise' : st.kind === 'drum' ? 'sample' : 'synth';
</script>

<div class="settings">
  <b>stem を登録</b>
  <div class="hint">選択中のトラックの音色だけを stems/ に雛形として保存します(パターン・音は保存しません。追加すると必ず空のトラックになります)。</div>
  <button onclick={() => edit(null)}>＋ 新しい stem を作る</button>
  {#if !t}
    <div class="hint">トラックを選んでください</div>
  {:else}
    <label>名前<input type="text" bind:value={name} /></label>
    <label>説明<input type="text" placeholder="一言の説明(任意)" bind:value={desc} /></label>
    <button onclick={() => register(t)}>「{t.name}」を stem に登録</button>
  {/if}
</div>
<div style="flex:1;overflow:auto;padding:10px;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;align-content:start">
  <div class="chips" style="grid-column:1/-1;display:flex;gap:4px;flex-wrap:wrap;align-items:center">
    <input type="text" placeholder="stem を検索" value={untrack(() => s.stemQ)} style="width:200px" oninput={ev => { s.stemQ = ev.currentTarget.value.trim().toLowerCase(); }} />
    {#each STEM_FILTERS as [k, l] (k)}<button class={k === s.stemK ? 'on' : ''} onclick={() => { s.stemK = k; }}>{l}</button>{/each}
    <label style="display:flex;gap:4px;align-items:center;color:var(--dim)" title="AI が作った stem だけを表示しています"><input type="checkbox" checked={s.showUserStems} onchange={ev => app.setShowUser(ev.currentTarget.checked)} />AI 以外も表示</label>
    <small class="hint">{found.length} 件</small>
  </div>
  <div style="display:contents">
    {#each found as st (st.id)}
      <div style={CARD + KIND[st.kind][1]}>
        <div style="display:flex;gap:6px;align-items:center"><span class="kd" style="font-size:10px;color:#111;background:{KIND[st.kind][1]};border-radius:3px;padding:0 4px;font-weight:700">{KIND[st.kind][0]}</span><b style="flex:1">{st.name}</b></div>
        <small style="color:var(--dim)">{engine(st)} :{st.voice.name}</small>
        <small style="color:var(--dim)">{st.description || ''}</small>
        <div style="display:flex;gap:6px;flex-wrap:wrap"><button onclick={() => addStem(app, st)}>＋ 追加</button><button onclick={() => edit(st)}>編集</button><button onclick={() => deleteStem(app, st)}>削除</button></div>
      </div>
    {:else}
      <div class="hint" style="grid-column:1/-1">この条件の stem はありません。</div>
    {/each}
  </div>
  <div style="grid-column:1/-1;margin-top:6px;font-weight:700">プリセット(曲まるごと)</div>
  {#each s.presets as pr (pr.id)}
    <div style="{CARD}var(--acc)">
      <b>{pr.name}</b><small style="color:var(--dim)">{pr.project.bpm} BPM / {pr.project.bars} 小節 / {pr.project.tracks.length} トラック</small>
      <small style="color:var(--dim)">{pr.project.tracks.map(x => x.name).join('、')}</small><small style="color:var(--dim)">{pr.project.prog.map(chordName).join(' → ')}</small>
      <div style="display:flex;gap:6px"><button onclick={() => applyPreset(app, pr)}>適用</button><button onclick={() => removePreset(pr)}>削除</button></div>
    </div>
  {:else}
    <div class="hint" style="grid-column:1/-1">まだありません。「☰」の「プリセット保存…」で、いまの曲(トラックの音色・パターン・コード進行ごと)を保存できます。</div>
  {/each}
</div>
