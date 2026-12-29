<script lang="ts">
  // 選択中の小節の帯
  import type { App } from '../../lib/app.svelte';
  let { app, tid }: { app: App; tid: string | null } = $props();
</script>

{#if app.s.bsel.track === tid}
  {#each [...app.s.bsel.bars] as b (b)}
    <div class="selbar" style="left:calc(var(--cw)*{b * app.cellsBar()});width:calc(var(--cw)*{app.cellsBar()})"></div>
  {/each}
{/if}
