<script lang="ts">
  // 「トラックを追加」の一覧: 選ぶと空のトラックが追加される
  import { untrack } from 'svelte';
  import type { App } from '../../lib/app.svelte';
  import { clamp } from '../../lib/dom';
  import { addStem } from '../../lib/edits';
  import { KIND } from '../../lib/music';
  import { STEM_FILTERS, matcher } from '../../lib/stems';
  import type { Stem } from '../../lib/types';
  let { app, rect, close }: { app: App; rect: DOMRect; close: () => void } = $props();
  const s = untrack(() => app.s);
  const found = $derived(s.stems.filter(matcher(s)));
  const style = untrack(() => `left:${clamp(rect.left, 8, innerWidth - 396)}px;top:${Math.max(8, rect.top - 448)}px`);
  const focus = (node: HTMLElement) => node.focus();
  function add(st: Stem) { const a = app; close(); addStem(a, st); }
</script>

<div class="spop" {style}>
  <input type="text" placeholder="stem を検索(名前・説明・音色)" value={untrack(() => s.stemQ)} {@attach focus} oninput={ev => { s.stemQ = ev.currentTarget.value.trim().toLowerCase(); }} />
  <div class="chips">{#each STEM_FILTERS as [k, l] (k)}<button class={k === s.stemK ? 'on' : ''} onclick={() => { s.stemK = k; }}>{l}</button>{/each}</div>
  <div class="list">
    {#each found as st (st.id)}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="srow" style="border-left-color:{KIND[st.kind][1]}" onclick={() => add(st)}><b style="font-family:inherit">{st.name}</b><small>{st.voice.name} / {st.description || KIND[st.kind][0]}</small></div>
    {:else}
      <div class="hint" style="padding:8px">見つかりません</div>
    {/each}
  </div>
  <small class="hint">選ぶと、音色だけが入った空のトラックが追加されます(AI が作った stem のみ表示。手作りの stem は「ライブラリ」で表示を切り替え)</small>
</div>
