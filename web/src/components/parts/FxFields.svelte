<script lang="ts">
  // エフェクトの入力欄(種類・mix・パラメータ)。Inspector と stem の編集画面で共有する
  import type { App } from '../../lib/app.svelte';
  import type { Voice } from '../../lib/types';
  import { fxVoice } from '../../lib/widgets';
  let { app, v, onchange, onname }: { app: App; v: Voice; onchange: () => void; onname: (v: Voice) => void } = $props();
  const info = $derived(app.s.cat.fx_info);
  const step = (lo: number, hi: number) => hi > 1000 ? 100 : hi - lo <= 2 ? .01 : hi - lo <= 20 ? .05 : 1;
</script>

{#snippet slider(label: string, get: () => number, set: (x: number) => void, lo: number, hi: number)}
  <label>{label}<input type="range" min={lo} max={hi} step={step(lo, hi)} value={get()} oninput={ev => { set(+ev.currentTarget.value); onchange(); }} /><span>{get()}</span></label>
{/snippet}

<label>エフェクト<select value={v.name} onchange={ev => onname(fxVoice(app, ev.currentTarget.value))}>
  {#each Object.entries(info) as [n, d] (n)}<option value={n}>{d.label}({n})</option>{/each}
</select></label>
<small class="hint">{info[v.name]!.desc}</small>
{#key v.name}
  {#if v.name !== 'sidechain'}{@render slider('かかり具合 mix', () => v.mix!, x => { v.mix = x; }, 0, 1)}{/if}
  {#each Object.entries(info[v.name]!.params) as [k, q] (k)}
    {@render slider(`${q[0]} ${k}`, () => v.params![k]!, x => { v.params![k] = x; }, q[1], q[2])}
  {/each}
{/key}
