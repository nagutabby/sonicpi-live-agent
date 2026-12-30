<script lang="ts">
  // テンポトラック: 曲の途中で速さを変える点。鉛筆で置き、上下で BPM・左右で拍、右クリック / ダブルクリック / D で消す
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { clamp } from '../lib/dom';
  import { CELLS_PER_BEAT } from '../lib/music';
  import { MAX_BPM, MIN_BPM, tempoAt } from '../lib/tempo';
  let { app }: { app: App } = $props();
  const s = untrack(() => app.s);
  type Point = [number, number];
  const points = $derived((s.P.tempo ?? []) as Point[]);
  const beats = $derived(s.P.bars * s.P.meter);

  // 同じ拍の 2 点は、前の点を左へずらして、両方つかめるようにする
  const shift = (i: number) => points[i + 1]?.[0] === points[i]![0] ? -7 : 0;
  // 速さの線(上が速い)。最初の点までは曲の BPM
  const y = (bpm: number) => 34 - (bpm - MIN_BPM) / (MAX_BPM - MIN_BPM) * 32;
  const line = $derived.by(() => {
    if (!points.length) return `0,${y(s.P.bpm)} ${beats},${y(s.P.bpm)}`;
    const head: Point[] = [[0, s.P.bpm], [points[0]![0], s.P.bpm]];
    return [...head, ...points, [beats, points[points.length - 1]![1]]].map(([b, v]) => `${b},${y(v!)}`).join(' ');
  });

  const snapBeat = (cell: number) => clamp(Math.floor(cell / s.snapC) * s.snapC, 0, beats * CELLS_PER_BEAT) / CELLS_PER_BEAT;

  function add(ev: PointerEvent) {
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || s.tool !== 'pencil') return;
    const beat = snapBeat((ev.clientX - (ev.currentTarget as HTMLElement).getBoundingClientRect().left) / app.cw());
    const list = [...points], i = list.findIndex(p => p[0] > beat);
    list.splice(i < 0 ? list.length : i, 0, [beat, Math.round(tempoAt(s.P, beat))]);   // 置いた直後は今の速さ(曲は変わらない)
    s.P.tempo = list; app.dirty();
  }

  function drag(ev: PointerEvent, p: Point) {
    if (ev.metaKey || ev.ctrlKey) return;
    ev.stopPropagation(); if (ev.button !== 0) return;
    const x0 = ev.clientX, y0 = ev.clientY, [b0, v0] = p;
    const move = (e: PointerEvent) => {
      const d = Math.round((e.clientX - x0) / app.cw() / s.snapC) * s.snapC / CELLS_PER_BEAT;
      p[0] = clamp(b0 + d, 0, beats);
      p[1] = clamp(Math.round(v0 + (y0 - e.clientY)), MIN_BPM, MAX_BPM);   // 1px = 1 BPM
      s.P.tempo = [...points].sort((a, b) => a[0] - b[0]);
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); app.dirty(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }

  function remove(p: Point) { s.P.tempo = points.filter(x => x !== p); app.dirty(); }
</script>

<div class="row2">
  <div class="hd plain tempohd"><span class="nm">テンポ</span></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="lane tl" title="鉛筆(T)でクリックして点を置く / 上下にドラッグで BPM(1px = 1)/ 左右で拍 / 右クリックか D で消す" onpointerdown={add} oncontextmenu={ev => ev.preventDefault()}>
    <svg class="tline" viewBox="0 0 {beats} 36" preserveAspectRatio="none" style="width:calc(var(--cw)*{beats * CELLS_PER_BEAT})"><polyline points={line} /></svg>
    {#each points as p, i (p)}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="tp" style="left:calc(var(--cw)*{p[0] * CELLS_PER_BEAT} - {5 - shift(i)}px)" title="{p[1]} BPM"
        onpointerdown={ev => drag(ev, p)}
        oncontextmenu={ev => { ev.preventDefault(); ev.stopPropagation(); remove(p); }}
        ondblclick={ev => { ev.stopPropagation(); remove(p); }}
        {@attach el => { (el as HTMLElement & { erase?: () => void }).erase = () => remove(p); }}><i></i><b>{p[1]}</b></div>
    {/each}
  </div>
</div>
