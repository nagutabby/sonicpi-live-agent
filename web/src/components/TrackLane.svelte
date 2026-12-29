<script lang="ts">
  // タイムラインの 1 トラック分。ドラム・サイドチェインは音を直接編集し、ほかは中身の縮小表示
  import { flushSync, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import type { App } from '../lib/app.svelte';
  import { clamp, track } from '../lib/dom';
  import { blocksOf, canShift, selectBar, setBlocks } from '../lib/edits';
  import { CELLS_PER_BEAT, colorOf, isAudible, midi, quantVel, velOpacity } from '../lib/music';
  import type { Block, Track } from '../lib/types';
  import { edgeW, velWheel } from '../lib/widgets';
  import SelBars from './parts/SelBars.svelte';
  let { app, t }: { app: App; t: Track } = $props();
  const s = untrack(() => app.s);

  const fx = $derived(t.kind === 'fx');
  const isDrum = $derived(t.kind === 'drum');
  const blocks = $derived(t.steps != null || !!t.hits);   // タイムライン上で音を直接編集するトラック(ドラム・サイドチェイン)
  const gray = $derived(!isAudible(s.P, t));
  const kc = $derived(colorOf(t));
  let draft = $state.raw<Block[] | null>(null);   // ドラッグ中の見た目(離したときに曲へ書く)
  const notes = $derived(draft ?? (blocks ? blocksOf(t) : []));
  let selbox = $state<{ x: number; w: number } | null>(null);
  let lane: HTMLElement;

  const copy = () => notes.map(n => [...n] as Block);
  const picked = (n: Block) => s.dsel.tid === t.id && s.dsel.cells.has(n[0]);
  const select = (cells: number[]) => { s.dsel = { tid: t.id, cells: new SvelteSet(cells) }; };
  const choose = (list: Block[]) => { s.nsel.clear(); select(list.map(n => n[0])); };
  const focus = () => { if (s.selId !== t.id) s.selId = t.id; };
  const commit = (list: Block[]) => { setBlocks(app, t, list); draft = null; app.dirty(); };
  function remove(cell: number) { s.dsel.cells.delete(cell); commit(copy().filter(n => n[0] !== cell)); flushSync(); }
  function removeSelected() { const rest = copy().filter(n => !picked(n)); app.clearLaneSel(); commit(rest); }

  const cellAt = (ev: PointerEvent) => clamp(Math.floor((ev.clientX - lane.getBoundingClientRect().left) / app.cw()), 0, app.totalCells() - 1);
  const free = (list: Block[], n: Block, start: number, len: number) => start >= 0 && start + len <= app.totalCells() && list.every(o => o === n || start + len <= o[0] || o[0] + o[1] <= start);

  function drag(ev: PointerEvent, cell: number, mode: 'move' | 'resize', fresh: boolean) {
    const list = copy(), n = list.find(x => x[0] === cell)!;
    const len0 = n[1], group = mode === 'move' && picked(n) ? list.filter(picked) : [n];
    const start = new Map(group.map(x => [x, x[0]]));
    let changed = false;
    track(e2 => {
      const d = Math.round((e2.clientX - ev.clientX) / app.cw() / s.snapC) * s.snapC;
      if (mode === 'move') {
        if (!canShift(app, list, group, start, d)) return;
        for (const x of group) x[0] = start.get(x)! + d;
        changed = group.some(x => x[0] !== start.get(x));
        select(group.map(x => x[0]));
      } else {   // 置いた直後はポインタの位置まで、あとから変えるときは元の長さ + 動かした分
        let l = clamp(fresh ? Math.max(s.snapC, Math.round((cellAt(e2) - n[0] + 1) / s.snapC) * s.snapC) : len0 + d, 1, app.totalCells() - n[0]);
        while (l > 1 && !free(list, n, n[0], l)) l--;
        n[1] = l; changed = l !== len0;
      }
      draft = list.map(x => [...x] as Block);
    }, () => {
      if (changed || fresh) commit(list); else draft = null;
      focus();
    });
  }
  function box(ev: PointerEvent) {   // 空白のドラッグ: 範囲選択(⇧ なら追加)
    const left = lane.getBoundingClientRect().left, x0 = ev.clientX - left, before = ev.shiftKey ? notes.filter(picked) : [];
    selbox = { x: x0, w: 0 };
    choose(before);
    track(e2 => {
      const x1 = e2.clientX - left, L = Math.min(x0, x1), R = Math.max(x0, x1), w = app.cw();
      selbox = { x: L, w: R - L };
      choose([...new Set([...before, ...(R - L > 2 ? notes.filter(n => (n[0] + n[1]) * w > L && n[0] * w < R) : [])])]);
    }, () => { selbox = null; focus(); });
  }
  function laneDown(ev: PointerEvent) {
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey) return;
    if (s.tool === 'select' || ev.shiftKey) return box(ev);
    const c = Math.floor(cellAt(ev) / s.snapC) * s.snapC;
    if (notes.some(o => c >= o[0] && c < o[0] + o[1])) return focus();
    const list = copy(), n: Block = [c, 1, isDrum ? s.lastVel : 'X'];
    { let l = s.snapC; while (l > 1 && !free(list, n, c, l)) l--; n[1] = l; }
    list.push(n); choose([n]); setBlocks(app, t, list); if (!s.playing) app.audio.hit(t, c);
    flushSync();
    drag(ev, c, 'resize', true);
  }
  function noteDown(ev: PointerEvent, n: Block) {
    if (ev.metaKey || ev.ctrlKey) return; ev.stopPropagation(); if (ev.button !== 0) return;
    if (ev.shiftKey) { const list = notes.filter(picked); choose(picked(n) ? list.filter(x => x[0] !== n[0]) : [...list, n]); focus(); return; }
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(), mode = ev.clientX > r.right - edgeW(r.width) ? 'resize' : 'move';
    if (!picked(n)) choose([n]);
    drag(ev, n[0], mode, false);
  }
  function wheel(ev: WheelEvent, cell: number) {
    const d = velWheel(ev); if (!d) return;
    const list = copy(), n = list.find(x => x[0] === cell)!;
    n[2] = quantVel((n[2] as number) + d); s.lastVel = n[2]; commit(list); app.audio.hit(t, cell);
  }
  // ⌘+クリックは、音を置く操作より先に受けて、小節の選択にする
  const barSelect = (node: HTMLElement) => {
    const hit = (ev: MouseEvent) => { if (!(ev.metaKey || ev.ctrlKey)) return false; ev.stopPropagation(); ev.preventDefault(); return true; };
    const down = (ev: PointerEvent) => { if (hit(ev)) selectBar(app, clamp(Math.floor((ev.clientX - node.getBoundingClientRect().left) / (app.cw() * app.cellsBar())), 0, s.P.bars - 1), true, t.id); };
    node.addEventListener('pointerdown', down, true); node.addEventListener('click', hit, true);
    return () => { node.removeEventListener('pointerdown', down, true); node.removeEventListener('click', hit, true); };
  };
  const openTrack = () => { s.selId = t.id; s.tab = 'edit'; };
  const range = $derived.by(() => {
    const pitches = (t.notes ?? []).map(n => midi(n[1]));
    return { lo: Math.min(60, ...pitches), hi: Math.max(72, ...pitches) };
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class={['lane', blocks && 'edit', t.id === s.selId && 'cur', gray && 'gray']} data-tid={t.id} bind:this={lane} {@attach barSelect}
  onclick={blocks ? undefined : openTrack} onpointerdown={blocks ? laneDown : undefined} oncontextmenu={blocks ? ev => ev.preventDefault() : undefined}>
  <div class={['grid', blocks && 'steps']}></div>
  {#if blocks}
    <div class="nlayer">
      {#each notes as n (n[0])}
        <div class={['sn', picked(n) && 'sel']} style="background:{kc}{isDrum ? `;opacity:${velOpacity(n[2] as number)}` : ''};left:calc(var(--cw)*{n[0]});width:calc(var(--cw)*{n[1]} - 1px)"
          title={isDrum ? `velocity ${n[2]}(⌥+スクロールで変更)` : ''}
          onwheel={isDrum ? ev => wheel(ev, n[0]) : undefined} onpointerdown={ev => noteDown(ev, n)} onclick={ev => ev.stopPropagation()}
          oncontextmenu={ev => { ev.preventDefault(); ev.stopPropagation(); if (picked(n)) removeSelected(); else remove(n[0]); }}
          ondblclick={ev => { ev.stopPropagation(); remove(n[0]); }}
          {@attach el => { (el as HTMLElement & { erase?: () => void }).erase = () => remove(n[0]); }}></div>
      {/each}
    </div>
    {#if selbox}<div class="selbox" style="top:4px;bottom:4px;left:{selbox.x}px;width:{selbox.w}px"></div>{/if}
  {:else if fx}
    <!-- 通常のエフェクトは曲全体にかかる(帯で示す) -->
    <div class="mini"><i style="left:0;width:calc(var(--cw)*{app.totalCells()});top:18px;height:10px;background:{kc};opacity:.45"></i></div>
  {:else}
    <div class="mini">
      {#each t.notes ?? [] as n (n)}
        <i style="left:calc(var(--cw)*{n[0] * CELLS_PER_BEAT});width:calc(var(--cw)*{n[2] * CELLS_PER_BEAT});top:{(range.hi - midi(n[1])) / Math.max(range.hi - range.lo, 1) * 46}px;background:{kc}"></i>
      {/each}
    </div>
  {/if}
  <SelBars {app} tid={t.id} />
</div>
