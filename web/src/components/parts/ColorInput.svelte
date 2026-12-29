<script lang="ts">
  import type { App } from '../../lib/app.svelte';
  import { colorOf } from '../../lib/music';
  import type { Track } from '../../lib/types';
  let { app, t }: { app: App; t: Track } = $props();
</script>

<label>色<input type="color" value={colorOf(t)} style="padding:0;width:34px;height:24px" oninput={ev => { t.color = ev.currentTarget.value; app.dirty(); }} /></label>
