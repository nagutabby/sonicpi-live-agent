<script lang="ts">
  // 音色 noise_eq の設定: ホワイトノイズから取り出す帯域(並列)、仕上げの EQ(直列)、ドラムの長さ、EQ の曲線
  import { untrack } from 'svelte';
  import type { App } from '../../lib/app.svelte';
  import { clamp } from '../../lib/dom';
  import { curve } from '../../lib/noise';
  import type { NoiseBand, NoiseFilter, Voice } from '../../lib/types';
  let { app, v, drum, onchange }: { app: App; v: Voice; drum: boolean; onchange: () => void } = $props();
  const spec = untrack(() => app.s.cat.noise);

  const bands = $derived((v.bands ?? []) as NoiseBand[]), eq = $derived((v.eq ?? []) as NoiseFilter[]);
  const points = $derived(curve(v, drum ? null : 261.63, 220, 60));
  const unit = $derived(drum ? 'hz' : 'mult') as 'hz' | 'mult';

  /** 数値の欄: 範囲に収めて書き戻す。空欄などは、元の値に戻す */
  function set(ev: Event, key: string, now: number, apply: (x: number) => void) {
    const el = ev.currentTarget as HTMLInputElement, [lo, hi] = spec.limits[key]!;
    if (el.value === '' || !Number.isFinite(+el.value)) { el.value = String(now); return; }
    const x = clamp(+el.value, lo, hi);
    el.value = String(x); apply(x); onchange();
  }
  function addBand() { v.bands = [...bands, { freq: drum ? 1000 : bands.length + 1, q: drum ? 4 : 40, gain: 0 }]; onchange(); }
  function addFilter() { v.eq = [...eq, { type: 'peak', freq: 1000, q: 1, gain: 6 }]; onchange(); }
  function remove(key: 'bands' | 'eq', i: number) { v[key] = (v[key] as unknown[]).filter((_, k) => k !== i); onchange(); }
</script>

{#snippet num(label: string, key: string, value: number, apply: (x: number) => void)}
  <input type="number" aria-label={label} title={label} step="any" {value} onchange={ev => set(ev, key, value, apply)} />
{/snippet}

<div class="noise">
  <svg viewBox="0 0 220 60" preserveAspectRatio="none" role="img" aria-label="EQ の曲線"><polyline {points} /></svg>
  <small class="hint">曲線: 20Hz〜20kHz{drum ? '' : '(C4 を鳴らすとき)'}</small>

  <b>抽出する帯域(足し合わせる)</b>
  <div class="nr head"><span>{drum ? 'Hz' : '倍率'}</span><span>Q</span><span>dB</span></div>
  {#each bands as b, i (i)}
    <div class="nr band">
      {@render num(`帯域${i + 1} ${drum ? '周波数' : '倍率'}`, unit, b.freq, x => { b.freq = x; })}
      {@render num(`帯域${i + 1} Q`, 'q', b.q, x => { b.q = x; })}
      {@render num(`帯域${i + 1} 音量`, 'gain', b.gain, x => { b.gain = x; })}
      <button title={`帯域${i + 1}を削除`} onclick={() => remove('bands', i)}>×</button>
    </div>
  {:else}
    <small class="hint">帯域なし(ノイズ全体を使う)</small>
  {/each}
  <button onclick={addBand} disabled={bands.length >= spec.max_bands}>＋ 帯域</button>

  <b>仕上げの EQ(上から順にかける)</b>
  {#each eq as f, i (i)}
    <div class="nr filter">
      <select aria-label={`EQ${i + 1} 種類`} value={f.type} onchange={ev => { f.type = ev.currentTarget.value; onchange(); }}>
        {#each Object.entries(spec.types) as [k, l] (k)}<option value={k}>{l}</option>{/each}
      </select>
      <button title={`EQ${i + 1}を削除`} onclick={() => remove('eq', i)}>×</button>
      {@render num(`EQ${i + 1} 周波数`, 'hz', f.freq, x => { f.freq = x; })}
      {@render num(`EQ${i + 1} Q`, 'q', f.q, x => { f.q = x; })}
      {@render num(`EQ${i + 1} 音量`, 'gain', f.gain, x => { f.gain = x; })}
    </div>
  {/each}
  <button onclick={addFilter} disabled={eq.length >= spec.max_eq}>＋ EQ</button>

  {#if drum}
    <label>長さ(秒)<input type="number" step="any" value={v.decay as number} onchange={ev => set(ev, 'decay', v.decay as number, x => { v.decay = x; })} /></label>
  {/if}
</div>

<style>
  .noise { display: flex; flex-direction: column; flex: none; gap: 4px; min-width: 0; }
  .noise > b { margin-top: 4px; font-size: 11px; }
  svg { width: 100%; height: 60px; flex: none; background: var(--panel2); border: 1px solid var(--line); border-radius: 4px; }
  polyline { fill: none; stroke: var(--acc); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  .nr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) 24px; gap: 4px; }
  .nr input, .nr select { width: 100%; min-width: 0; }
  .nr.head { color: var(--dim); font-size: 10px; }
  .filter select { grid-column: 1 / 4; }
  .noise button { padding: 1px 6px; }
</style>
