<script lang="ts">
  import type { App } from '../../lib/app.svelte';
  import type { Track } from '../../lib/types';
  import { removeTrack, renameTrack } from '../../lib/tracks';
  let { app, t, x, y, close }: { app: App; t: Track; x: number; y: number; close: () => void } = $props();
</script>

<div class="pop" style="left:{Math.min(x, innerWidth - 200)}px;top:{Math.min(y, innerHeight - 130)}px">
  <small>{t.name}</small>
  <button onclick={() => { const a = app, tr = t; close(); renameTrack(a, tr); }}>名前を変更…</button>
  <button onclick={() => { const a = app, tr = t; close(); removeTrack(a, tr); }}>トラックを削除…</button>
</div>
