<script lang="ts">
  // 曲のトラックの音量(dB 目盛り)
  import type { App } from '../../lib/app.svelte';
  import { DB_MAX, DB_MIN, dbText, fromDb, toDb } from '../../lib/music';
  import type { Track } from '../../lib/types';
  let { app, t }: { app: App; t: Track } = $props();
</script>

<input type="range" min={DB_MIN} max={DB_MAX} step="0.1" value={toDb(t.voice.amp ?? 1)}
  title="音量 {dbText(t.voice.amp ?? 1)}(amp {t.voice.amp ?? 1})。音ごとの強さは、下のベロシティ編集欄"
  onclick={ev => ev.stopPropagation()} oninput={ev => { t.voice.amp = fromDb(+ev.currentTarget.value); app.dirty(); }} />
