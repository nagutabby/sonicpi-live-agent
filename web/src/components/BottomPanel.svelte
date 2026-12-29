<script lang="ts">
  // 下のパネル(タブ)
  import type { App } from '../lib/app.svelte';
  import CodePane from './CodePane.svelte';
  import Library from './Library.svelte';
  import MelodyMine from './MelodyMine.svelte';
  import EditorPane from './parts/EditorPane.svelte';
  let { app }: { app: App } = $props();
  const TABS = [['edit', 'エディタ'], ['stems', 'ライブラリ(stem・プリセット)'], ['code', 'Sonic Pi コード'], ['mine', 'メロディ採掘']] as const;
</script>

<div id="tabs">
  {#each TABS as [k, l] (k)}<button class={app.s.tab === k ? 'on' : ''} onclick={() => { app.s.tab = k; }}>{l}</button>{/each}
</div>
<div id="pane">
  {#if app.s.P}
    {#if app.s.tab === 'stems'}<Library {app} />
    {:else if app.s.tab === 'code'}<CodePane {app} />
    {:else if app.s.tab === 'mine'}<MelodyMine {app} />
    {:else}<EditorPane {app} />{/if}
  {/if}
</div>
