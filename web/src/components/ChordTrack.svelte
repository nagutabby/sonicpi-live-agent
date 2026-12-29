<script lang="ts">
  // 小節ごとのコード進行
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { chordNotes } from '../lib/chords';
  import { selectBar } from '../lib/edits';
  import { chordName } from '../lib/music';
  import { closePop, openLayer } from '../lib/popups';
  import ChordPop from './parts/ChordPop.svelte';
  import SelBars from './parts/SelBars.svelte';
  let { app }: { app: App } = $props();
  const s = untrack(() => app.s);

  function click(ev: MouseEvent, i: number) {
    if (ev.metaKey || ev.ctrlKey) return selectBar(app, i, true, null);
    closePop(); openLayer('pop', ChordPop, { app, i, x: ev.clientX, y: ev.clientY });
  }
</script>

<div class="row2">
  <div class="hd plain" style="cursor:default"><span class="nm">コード進行</span></div>
  <div class="lane chordl">
    <div class="cells">
      {#each s.P.prog as c, i (i)}
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class="cb" style="width:calc(var(--cw)*{app.cellsBar()})" onclick={ev => click(ev, i)}><b style={c ? '' : 'color:var(--dim);font-weight:400'}>{c ? chordName(c) : '＋ コード'}</b><small>{chordNotes(app, c)}</small></div>
      {/each}
    </div>
    <SelBars {app} tid={null} />
  </div>
</div>
