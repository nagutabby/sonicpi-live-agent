<script lang="ts">
  // ルーラー・コード進行・トラックの行(header + lane)・「トラックを追加」を組み立てる
  import type { App } from '../lib/app.svelte';
  import { closeSoundPop, openPicker } from '../lib/popups';
  import ChordTrack from './ChordTrack.svelte';
  import Ruler from './Ruler.svelte';
  import TempoLane from './TempoLane.svelte';
  import TrackHeader from './TrackHeader.svelte';
  import TrackLane from './TrackLane.svelte';
  import StemMenu from './parts/StemMenu.svelte';
  let { app }: { app: App } = $props();

  function addTrack(ev: MouseEvent) {
    closeSoundPop();
    const btn = ev.currentTarget as HTMLElement;
    openPicker(StemMenu, { app, rect: btn.getBoundingClientRect() }, btn);
  }
</script>

<Ruler {app} />
<TempoLane {app} />
<ChordTrack {app} />
{#each app.s.P.tracks as t (t)}
  <div class="row2"><TrackHeader {app} {t} /><TrackLane {app} {t} /></div>
{/each}
<div class="addrow"><button class="on" onclick={addTrack}>＋ トラックを追加…</button></div>
