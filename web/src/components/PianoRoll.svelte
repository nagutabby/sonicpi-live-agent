<script lang="ts">
  // 音程のある音の編集(選択・移動・長さ・鉛筆)
  import { flushSync, onMount, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import type { App } from '../lib/app.svelte';
  import { clamp, track } from '../lib/dom';
  import { fitBars } from '../lib/edits';
  import { CELLS_PER_BEAT, HI, LO, MAX_BARS, NAMES, PCN, RH, SCALES, colorOf, midi, noteName, quantVel, velOpacity } from '../lib/music';
  import { isClash } from '../lib/mine';
  import { sameSpot } from '../lib/roll';
  import type { Note, Track } from '../lib/types';
  import { edgeW, velWheel } from '../lib/widgets';
  let { app, t, onscroll }: { app: App; t: Track; onscroll?: (left: number) => void } = $props();
  const s = untrack(() => app.s);

  const MIDIS = Array.from({ length: HI - LO + 1 }, (_, i) => HI - i);
  const RCW = $derived(s.RCW);
  const tc = $derived(app.totalCells());
  const cb = $derived(app.cellsBar());
  const kc = $derived(colorOf(t));
  const rootPc = $derived(app.roots().indexOf(s.P.key.root));
  const inKey = (pc: number) => SCALES[s.P.key.scale]!.includes((pc - rootPc + 12) % 12);
  const isBlack = (pc: number) => [1, 3, 6, 8, 10].includes(pc);
  const keyLabel = (m: number) => m % 12 === 0 ? 'C' + (Math.floor(m / 12) - 1) : (inKey(m % 12) ? PCN[NAMES[m % 12]!] : '');
  const rowBg = (pc: number) => { const bg = isBlack(pc) ? '#27272a' : '#303033'; return inKey(pc) ? (pc === rootPc ? '#3b4454' : '#36383f') : bg; };
  const left = (n: Note) => n[0] * CELLS_PER_BEAT * RCW;
  const top = (n: Note) => (HI - midi(n[1])) * RH;
  const total = () => s.P.bars * s.P.meter;
  const sn = (c: number) => Math.floor(c / s.snapC) * s.snapC;

  // コードトーンのガイド: 各小節のコードの構成音の行を、その小節の幅だけ黄色く薄く塗る
  const guide = $derived(s.P.prog.flatMap((c, b) => {
    if (!c) return [];
    const pcs = s.cat.chords[c[1]]!.map(i => (app.roots().indexOf(c[0]) + i) % 12);
    return MIDIS.filter(m => pcs.includes(m % 12)).map(m => ({ b, m }));
  }));
  // グライド(voice.glide)とベンド(音の 5 番目の値)の線: 音の高さが動く区間を、斜めの線で見せる(daw_codegen.bend_rows と同じ規則)
  const lines = $derived.by(() => {
    const glide = t.voice.name === 'piano' ? 0 : (t.voice.glide || 0), cy = (m: number) => (HI - m) * RH + RH / 2, px = (b: number) => b * CELLS_PER_BEAT * RCW;
    const out: [number, number, number, number][] = [];
    for (const n of t.notes!) {
      if (n.length > 4 && n[4]) { out.push([px(n[0]), cy(midi(n[1])), px(n[0] + n[2]), cy(midi(n[1]) + n[4])]); continue; }
      if (!glide) continue;
      const nxt = t.notes!.filter(m => m !== n && Math.abs(m[0] - (n[0] + n[2])) < 0.01);
      if (!nxt.length) continue;
      const d = nxt.map(m => midi(m[1]) - midi(n[1])).reduce((a, b) => Math.abs(b) < Math.abs(a) ? b : a);
      if (d !== 0 && Math.abs(d) <= 7) out.push([px(n[0] + n[2] - Math.min(glide, n[2])), cy(midi(n[1])), px(n[0] + n[2]), cy(midi(n[1]) + d)]);
    }
    return out;
  });

  let wrap: HTMLElement, layer: HTMLElement;
  let selbox = $state<{ left: number; top: number; width: number; height: number } | null>(null);
  const only = (n: Note) => { s.nsel = new SvelteSet([n]); };
  const remove = (gone: Note[]) => { t.notes = t.notes!.filter(x => !gone.includes(x)); for (const x of gone) s.nsel.delete(x); app.dirty(); flushSync(); };

  function pos(ev: PointerEvent): [number, number] { const r = layer.getBoundingClientRect(); return [clamp(Math.floor((ev.clientX - r.left) / RCW), 0, tc - 1), clamp(HI - Math.floor((ev.clientY - r.top) / RH), LO, HI)]; }
  function drag(ev: PointerEvent, n: Note, mode: 'move' | 'resize', fresh = false) {
    let moved = false;
    const group = mode === 'move' && s.nsel.has(n) ? [...s.nsel] : [n];
    const start = new Map(group.map(x => [x, [x[0], midi(x[1])] as const])), startLen = n[2];
    track(e2 => {
      if (Math.abs(e2.clientX - ev.clientX) > 3 || Math.abs(e2.clientY - ev.clientY) > 3) moved = true;
      const [c] = pos(e2);
      if (mode === 'move') {
        let db = Math.round((e2.clientX - ev.clientX) / RCW / s.snapC) * s.snapC / CELLS_PER_BEAT, dm = -Math.round((e2.clientY - ev.clientY) / RH);
        const m0 = start.get(n)![1];
        for (const [x, [b0, m00]] of start) { db = clamp(db, -b0, total() - x[2] - b0); dm = clamp(dm, LO - m00, HI - m00); }   // 全部が範囲内に収まるように
        const others = t.notes!.filter(o => !start.has(o));
        if ([...start.values()].some(([b0, m00]) => others.some(o => sameSpot(o, b0 + db, m00 + dm)))) return;   // ほかの音の上には重ねない
        for (const [x, [b0, m00]] of start) { x[0] = Math.round((b0 + db) * 8) / 8; const nn = noteName(m00 + dm); if (x === n && nn !== x[1]) app.audio.blip(m0 + dm, t); x[1] = nn; }   // 位置は 0.125 拍刻み(溜めを保つ)
      } else {
        const to = fresh ? Math.max(s.snapC, Math.round((c - Math.floor(n[0] * CELLS_PER_BEAT) + 1) / s.snapC) * s.snapC) / CELLS_PER_BEAT : startLen + Math.round((e2.clientX - ev.clientX) / RCW / s.snapC) * s.snapC / CELLS_PER_BEAT;
        n[2] = clamp(to, Math.min(.25, startLen), total() - n[0]); s.lastLen = n[2] * CELLS_PER_BEAT;
      }
    }, () => {
      const edited = fresh || n[2] !== startLen || group.some(x => x[0] !== start.get(x)![0] || midi(x[1]) !== start.get(x)![1]);
      if (edited) app.dirty();
      else if (!moved) only(n);   // 動かさずに離した: この音だけを選ぶ(消さない)
    });
  }
  function box(ev: PointerEvent) {   // 選択ツールの空白ドラッグ(鉛筆では ⇧+ドラッグ): 範囲選択。⇧ なら追加
    const r0 = layer.getBoundingClientRect(), x0 = ev.clientX - r0.left, y0 = ev.clientY - r0.top;
    if (!ev.shiftKey) s.nsel.clear();
    selbox = { left: x0, top: y0, width: 0, height: 0 };
    track(e2 => { const x1 = e2.clientX - r0.left, y1 = e2.clientY - r0.top; selbox = { left: Math.min(x0, x1), top: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }; }, e2 => {
      selbox = null;
      const x1 = e2.clientX - r0.left, y1 = e2.clientY - r0.top, L = Math.min(x0, x1), R = Math.max(x0, x1), T = Math.min(y0, y1), B = Math.max(y0, y1);
      if (R - L < 3 && B - T < 3) return;   // ただのクリック
      for (const n of t.notes!) { const nl = left(n), nr = nl + n[2] * CELLS_PER_BEAT * RCW, nt = top(n); if (nr >= L && nl <= R && nt + RH >= T && nt <= B) s.nsel.add(n); }
    });
  }
  function layerDown(ev: PointerEvent) {
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey) return;
    app.clearLaneSel();
    if (s.tool === 'select' || ev.shiftKey) { box(ev); return; }
    s.nsel.clear();
    const [c0, m] = pos(ev), c = sn(c0), len = Math.min(Math.max(s.lastLen, s.snapC), tc - c);
    const there = t.notes!.find(o => sameSpot(o, c / CELLS_PER_BEAT, m));
    if (there) { only(there); return; }
    t.notes!.push([c / CELLS_PER_BEAT, noteName(m), len / CELLS_PER_BEAT, s.lastVel]);
    const n = t.notes![t.notes!.length - 1]!;
    only(n); app.audio.blip(m, t);
    drag(ev, n, 'resize', true);
  }
  function noteDown(ev: PointerEvent, n: Note) {
    if (ev.button === 2 || ev.altKey || ev.metaKey || ev.ctrlKey) return; ev.stopPropagation();
    app.clearLaneSel();
    if (ev.shiftKey) { if (s.nsel.has(n)) s.nsel.delete(n); else s.nsel.add(n); return; }   // ⇧+クリック: 選択に追加 / 外す
    if (!s.nsel.has(n)) only(n);
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    drag(ev, n, ev.clientX > r.right - edgeW(r.width) ? 'resize' : 'move');
  }
  function wheel(ev: WheelEvent, n: Note) {
    const d = velWheel(ev); if (!d) return;
    for (const x of s.nsel.has(n) ? [...s.nsel] : [n]) x[3] = quantVel(x[3] + d);
    s.lastVel = n[3]; app.audio.blip(midi(n[1]), t); app.dirty();
  }

  $effect(() => {   // キー操作(lib/roll.ts)が使う、いま開いているピアノロール
    const tr = t;
    s.curRoll = { t: tr, ensureBars: (end: number) => { const need = Math.ceil(end / s.P.meter - 1e-9); if (need > MAX_BARS) return false; if (need > s.P.bars) fitBars(app, need); return true; } };
    return () => { if (s.curRoll?.t === tr) s.curRoll = null; };
  });
  onMount(() => {
    const center = ({ bass: 40, chord: 62, melody: 70 } as Record<string, number>)[t.kind] || 62;
    const timer = setTimeout(() => { wrap.scrollTop = Math.max(0, (HI - center) * RH - 90); }, 0);
    if (!s.playing) app.setPlayhead(s.cursor);
    return () => clearTimeout(timer);
  });
</script>

<div id="roll" bind:this={wrap} onscroll={() => onscroll?.(wrap.scrollLeft)}>
  <div id="rollin" style="width:{48 + tc * RCW}px">
    {#each MIDIS as m (m)}
      <div class="row">
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class="key" style="background:{isBlack(m % 12) ? '#9aa1b0' : '#e6e8ee'}" onclick={() => app.audio.blip(m, t)}>{keyLabel(m)}</div>
        <div class="rcell" style="width:{tc * RCW}px;background:{rowBg(m % 12)};background-image:linear-gradient(90deg,#ffffff0d 1px,transparent 1px),linear-gradient(90deg,#ffffff22 1px,transparent 1px);background-size:{RCW}px 100%,{RCW * CELLS_PER_BEAT}px 100%"></div>
      </div>
    {/each}
    <div style="position:absolute;left:48px;top:0;width:{tc * RCW}px;height:{(HI - LO + 1) * RH}px;pointer-events:none">
      {#each guide as g (`${g.b}:${g.m}`)}
        <div style="position:absolute;left:{g.b * cb * RCW}px;width:{cb * RCW}px;top:{(HI - g.m) * RH}px;height:{RH}px;background:#ffd16622;border-top:1px solid #ffd16633"></div>
      {/each}
    </div>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="rlayer" bind:this={layer} style="position:absolute;left:48px;top:0;width:{tc * RCW}px;height:{(HI - LO + 1) * RH}px" onpointerdown={layerDown} oncontextmenu={ev => ev.preventDefault()}>
      {#each t.notes! as n (n)}
        <div class={['nt', s.nsel.has(n) && 'sel', isClash(app, t, n) && 'clash']} style="background:{kc};opacity:{velOpacity(n[3])};left:{left(n)}px;top:{top(n)}px;width:{n[2] * CELLS_PER_BEAT * RCW - 1}px"
          title="velocity {n[3]}(⌥+スクロールで変更。選択中の音はまとめて)"
          onwheel={ev => wheel(ev, n)} onpointerdown={ev => noteDown(ev, n)}
          oncontextmenu={ev => { ev.preventDefault(); remove(s.nsel.has(n) ? [...s.nsel] : [n]); }}
          ondblclick={ev => { ev.preventDefault(); remove([n]); }}
          {@attach el => { (el as HTMLElement & { erase?: () => void }).erase = () => remove([n]); }}></div>
      {/each}
      {#if lines.length}
        <svg width={tc * RCW} height={(HI - LO + 1) * RH} style="position:absolute;left:0;top:0;pointer-events:none">
          {#each lines as [x1, y1, x2, y2], i (i)}
            <line {x1} {y1} {x2} {y2} stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.9"><title>グライド / ベンド(音程が滑る)</title></line>
          {/each}
        </svg>
      {/if}
      {#if selbox}<div class="selbox" style="left:{selbox.left}px;top:{selbox.top}px;width:{selbox.width}px;height:{selbox.height}px"></div>{/if}
    </div>
    <div id="rph"></div>
  </div>
</div>
