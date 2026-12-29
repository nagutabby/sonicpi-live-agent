<script lang="ts">
  // エディタのタブ: inspector + piano-roll / velocity-lane を組み立てる
  import type { App } from '../../lib/app.svelte';
  import Inspector from '../Inspector.svelte';
  import PianoRoll from '../PianoRoll.svelte';
  import VelocityLane from '../VelocityLane.svelte';
  let { app }: { app: App } = $props();
  const t = $derived(app.sel());
  let scrollLeft = $state(0);

  const HINT_FX = 'エフェクトは曲全体にかかります。対象を選ぶと、そのトラックだけにかかります。';
  const HINT_SC = 'サイドチェイン: 鉛筆ツール(T)でタイムラインをクリックして、対象の音量を下げる位置を置きます(キックと同じ位置にすると、キックに合わせて他の音が息をします)。';
  const HINT_DRUM = 'ドラムは、鉛筆ツール(T)でタイムラインをクリックして音を置きます。選択ツールではクリックで選択、ドラッグで移動、空白のドラッグで範囲選択。右端をドラッグで長さ。削除は D(ポインタの下の音。押したままなぞると続けて消す)・Delete・2本指クリック・ダブルクリック。音の強さ(ベロシティ)は、下の編集欄で棒を縦にドラッグして決めます。';
</script>

{#if !t}
  <div class="hint" style="padding:14px">トラックを選ぶか、追加してください</div>
{:else}
  {#key t}
    <Inspector {app} {t} />
    {#if t.kind === 'fx'}
      <div style="padding:14px;color:var(--dim);flex:1">{t.steps != null ? HINT_SC : HINT_FX}</div>
    {:else if t.kind !== 'drum'}
      <div id="rcol"><PianoRoll {app} {t} onscroll={x => { scrollLeft = x; }} /><VelocityLane {app} {t} {scrollLeft} /></div>
    {:else}
      <div id="rcol"><div style="padding:14px;color:var(--dim);flex:1">{HINT_DRUM}</div><VelocityLane {app} {t} /></div>
    {/if}
  {/key}
{/if}
