<script lang="ts">
  import type { App } from '../../lib/app.svelte';
  import { clamp, track } from '../../lib/dom';
  import type { Track } from '../../lib/types';
  let { app, t }: { app: App; t: Track } = $props();
  const v = $derived(t.voice.pan ?? 0);
  const set = (x: number) => { t.voice.pan = Math.round(clamp(x, -1, 1) * 100) / 100; app.dirty(); };

  function down(ev: PointerEvent) {
    if (ev.button !== 0) return; ev.stopPropagation(); ev.preventDefault();
    const y0 = ev.clientY, v0 = v; let moved = false;
    track(e2 => { if (!moved && Math.abs(e2.clientY - y0) < 3) return; moved = true; set(v0 + (y0 - e2.clientY) / 80); }, () => {});
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="knob" style="--a:{v * 135}deg" title="pan(左右の位置) {v}。上下にドラッグ、ダブルクリックで中央"
  onclick={ev => ev.stopPropagation()} ondblclick={ev => { ev.stopPropagation(); set(0); }} onpointerdown={down}><i></i></div>
