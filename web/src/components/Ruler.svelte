<script lang="ts">
  // 小節番号・再生位置・セクション名・ループ範囲・小節の増減
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { lastBarLoss, loopPick, selectBar, setBars } from '../lib/edits';
  import { MAX_BARS } from '../lib/music';
  let { app }: { app: App } = $props();
  const s = untrack(() => app.s);
  const bars = $derived(Array.from({ length: s.P.bars }, (_, i) => i));
  const marker = (b: number) => s.P.markers?.find(m => m.bar === b);

  function markerEdit(b: number) {
    const P = s.P, cur = marker(b)?.name || '';
    const v = prompt(`${b + 1} 小節目のセクション名(イントロ・サビなど。空で削除)`, cur); if (v === null) return;
    const next = (P.markers ?? []).filter(m => m.bar !== b); if (v.trim()) next.push({ bar: b, name: v.trim().slice(0, 16) });
    P.markers = next.sort((x, y) => x.bar - y.bar); app.dirty();
  }
  function removeLastBar() {
    const n = s.P.bars, { gone, cut, marker, tempo } = lastBarLoss(app);
    const loss = [gone && `${gone} 音が消えます`, cut && `${cut} 音が短くなります`, marker && `セクション名「${marker.name}」が消えます`, tempo && `テンポの点が ${tempo} 個消えます`].filter(Boolean);
    if (loss.length && !confirm(`${n} 小節目を削除すると、${loss.join('。')}。削除しますか?`)) return;
    setBars(app, n - 1);
  }
  function click(ev: MouseEvent, b: number) {
    if (ev.shiftKey) return loopPick(app, b);
    const add = ev.metaKey || ev.ctrlKey; if (!add) s.cursor = b * app.cellsBar();
    selectBar(app, b, add, null);
    if (!add && !s.playing) app.setPlayhead(s.cursor);
    if (!add) app.audio.seek(s.cursor);
  }
</script>

<div class="rrow">
  <div class="rl">トラック</div>
  <div class="rr">
    {#each bars as b (b)}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class={['bn', s.bsel.track === null && s.bsel.bars.has(b) && 'sel', s.loopR && b >= s.loopR.a && b <= s.loopR.b && 'lr', marker(b) && 'mkb']}
        title="クリック: 小節を選択して再生位置を移動 / ⌘+クリック: 複数選択 / ⇧+クリック2回: ループ範囲 / ダブルクリック: セクション名" style="width:calc(var(--cw)*{app.cellsBar()})"
        onclick={ev => click(ev, b)} ondblclick={() => markerEdit(b)}>{b + 1}{#if marker(b)}<span class="mk">{marker(b)!.name}</span>{/if}</div>
    {/each}
    <div class="barctl">
      <button title="小節を末尾に追加" disabled={s.P.bars >= MAX_BARS} onclick={() => setBars(app, s.P.bars + 1)}>＋</button>
      <button title="末尾の小節を削除" disabled={s.P.bars <= 1} onclick={removeLastBar}>－</button>
    </div>
  </div>
</div>
