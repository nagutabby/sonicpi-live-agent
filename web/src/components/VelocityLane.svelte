<script lang="ts">
  // 音のある場所に棒を置き、縦のドラッグで強さを決める(横になぞると続けて決められる)
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { CELLS_PER_BEAT, VEL_MAX, colorOf, midi, quantVel } from '../lib/music';
  import type { Track } from '../lib/types';
  let { app, t, scrollLeft = 0 }: { app: App; t: Track; scrollLeft?: number } = $props();
  const s = untrack(() => app.s);

  const UH = 70, PAD = 10, HT = UH + PAD * 2;
  const RCW = $derived(s.RCW);
  const drum = $derived(t.kind === 'drum');
  const VI = $derived(drum ? 1 : 3);   // 音程つき: t.notes の 4 番目、ドラム: t.hits の 2 番目
  const evs = () => (drum ? t.hits! : t.notes!) as any[][];
  const kc = $derived(colorOf(t));
  const W = $derived(48 + app.totalCells() * RCW);
  const y = (v: number) => PAD + UH - v / VEL_MAX * UH;
  const isSel = (e: any) => drum ? s.dsel.tid === t.id && s.dsel.cells.has(Math.round(e[0] * CELLS_PER_BEAT)) : s.nsel.has(e);

  const hits = $derived.by(() => {
    const groups = new Map<number, any[][]>();
    for (const e of evs()) { if (!groups.has(e[0]!)) groups.set(e[0]!, []); groups.get(e[0]!)!.push(e); }
    const out: { e: any[]; x0: number; x1: number; w: number }[] = [];
    for (const [beat, g] of groups) {
      if (!drum) g.sort((a, b) => midi(a[1]) - midi(b[1]));
      const bw = Math.max(3, Math.min(10, Math.floor((RCW - 2) / g.length)));
      g.forEach((e, k) => { const x = beat * CELLS_PER_BEAT * RCW + k * bw; out.push({ e, x0: x, x1: x + bw, w: bw - 1 }); });
    }
    return out;
  });

  let lane: HTMLElement, inner: HTMLElement, barsEl: HTMLElement;
  let tip = $state<{ text: number; left: number; top: number } | null>(null);
  let painting = false;
  const velAt = (ev: PointerEvent) => quantVel((PAD + UH - (ev.clientY - inner.getBoundingClientRect().top)) / UH * VEL_MAX);
  function apply(ev: PointerEvent) {
    const x = ev.clientX - barsEl.getBoundingClientRect().left, o = hits.find(h => x >= h.x0 && x < h.x1); if (!o) return;
    const d = velAt(ev) - o.e[VI];
    for (const e of isSel(o.e) ? evs().filter(isSel) : [o.e]) e[VI] = quantVel(e[VI] + d);   // 選択中の音は、同じだけまとめて動かす
    s.lastVel = o.e[VI];
    tip = { text: o.e[VI], left: o.x0 + 48, top: Math.max(0, y(o.e[VI]) - 16) };
  }
  function down(ev: PointerEvent) { if (ev.button !== 0 || (ev.target as Element).closest('.vlab')) return; painting = true; inner.setPointerCapture(ev.pointerId); apply(ev); }
  const end = () => { if (!painting) return; painting = false; tip = null; app.dirty(); };
  $effect(() => { if (!drum) lane.scrollLeft = scrollLeft; });   // ベロシティ欄の横位置を、ピアノロールにそろえる
</script>

<div id="vlane" class={drum ? 'sc' : ''} style="height:{HT + (drum ? 14 : 0)}px" bind:this={lane}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div id="vlin" style="width:{W}px;height:{HT}px" bind:this={inner} onpointerdown={down} onpointermove={ev => { if (painting) apply(ev); }} onpointerup={end} onpointercancel={end}>
    <div class="vlab" title="ベロシティ(音の高さではなく、強さ)">{#each [120, 100, 80, 60, 40, 20] as v (v)}<span style="top:{y(v) - 6}px">{v}</span>{/each}</div>
    {#each [20, 40, 60, 80, 100, 120] as v (v)}<div class="vline" style="top:{y(v)}px"></div>{/each}
    <div style="position:absolute;left:48px;top:0;right:0;bottom:0" bind:this={barsEl}>
      {#each evs() as e (e)}
        <div class={['vband', isSel(e) && 'sel']} style="left:{e[0]! * CELLS_PER_BEAT * RCW}px;width:{Math.max(3, e[2]! * CELLS_PER_BEAT * RCW - 1)}px;background:{kc}30"></div>
      {/each}
      {#each hits as h (h.e)}
        <div class="vbar" style="left:{h.x0}px;width:{h.w}px;background:{kc};height:{h.e[VI] / VEL_MAX * UH}px;top:{y(h.e[VI])}px" title="velocity {h.e[VI]}"></div>
      {/each}
    </div>
    <div class="vtip" style={tip ? `display:block;left:${tip.left}px;top:${tip.top}px` : 'display:none'}>{tip?.text}</div>
  </div>
</div>
