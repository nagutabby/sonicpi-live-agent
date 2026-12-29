<script lang="ts">
  // 番号(並べ替え)・アイコン・名前・M・S・音量・パン・右クリックのメニュー
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { moveTrack } from '../lib/edits';
  import { KIND, colorOf, isAudible } from '../lib/music';
  import { closePop, openLayer } from '../lib/popups';
  import { renameTrack } from '../lib/tracks';
  import type { Track } from '../lib/types';
  import AmpFader from './parts/AmpFader.svelte';
  import PanKnob from './parts/PanKnob.svelte';
  import TrackMenu from './parts/TrackMenu.svelte';
  let { app, t }: { app: App; t: Track } = $props();
  const s = untrack(() => app.s);

  const ICONS = {
    drum: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><ellipse cx="12" cy="10" rx="8" ry="3.5"/><path d="M4 10v7c0 2 3.600 3.500 8 3.500s8-1.500 8-3.500v-7M5 3l5 5M19 3l-5 5"/></svg>',
    bass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12c2-7 4-7 6 0s4 7 6 0 4-7 6 0"/></svg>',
    chord: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="1.500"/><path d="M9 5v14M15 5v14"/><path d="M9 5v8M15 5v8" stroke-width="4"/></svg>',
    melody: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 4l11-2v13.500a3 3 0 1 1-2-2.800V6.400L11 7.700v10.800a3 3 0 1 1-2-2.800z"/></svg>',
    fx: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11 2l2.200 6.800L20 11l-6.800 2.200L11 20l-2.200-6.800L2 11l6.800-2.200zM19 15l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/></svg>',
  };
  let dragover = $state(false);
  const fx = $derived(t.kind === 'fx');
  const gray = $derived(!isAudible(s.P, t));
  const fxTarget = $derived.by(() => {   // 選んだエフェクトの対象を見せる
    const sel = app.sel(); if (!sel || sel.kind !== 'fx') return false;
    return sel.targets!.length ? sel.targets!.includes(t.id) : t.kind !== 'fx';
  });
  const title = $derived(fx ? `${t.voice.name} → ` + (t.targets!.length ? t.targets!.map(i => s.P.tracks.find(x => x.id === i)?.name).filter(Boolean).join('、') : '全トラック') : t.voice.name);

  function menu(ev: MouseEvent) { ev.preventDefault(); closePop(); openLayer('pop', TrackMenu, { app, t, x: ev.clientX, y: ev.clientY }); }
</script>

<!-- fx の行のスライダーは mix(サイドチェインは mix を持たないので、下げる深さ depth) -->
{#snippet fxSlider(label: string, get: () => number, set: (v: number) => void)}
  <input type="range" min="0" max="1" step="0.05" value={get()} title="{label} {get()}" onclick={ev => ev.stopPropagation()} oninput={ev => { set(+ev.currentTarget.value); app.dirty(); }} />
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class={['hd', t.id === s.selId && 'sel', gray && 'gray', fxTarget && 'fxt', dragover && 'dragover']} data-tid={t.id} {title}
  ondragover={ev => { if (s.dragTid) { ev.preventDefault(); dragover = true; } }} ondragleave={() => { dragover = false; }}
  ondrop={ev => { ev.preventDefault(); dragover = false; moveTrack(app, s.dragTid, t.id); }} onclick={() => { s.selId = t.id; }} oncontextmenu={menu}>
  <span class="num" draggable="true" title="ドラッグで並べ替え" ondragstart={ev => { s.dragTid = t.id; ev.dataTransfer!.setData('text/plain', t.id); }} ondragend={() => { s.dragTid = null; }}>{s.P.tracks.indexOf(t) + 1}</span>
  <span class="ic" style="background:{colorOf(t)}" title={KIND[t.kind][0]}>{@html ICONS[t.kind]}</span>
  <div class="mid">
    <span class="nm" title="ダブルクリックで名前を変更(右クリックで削除)" ondblclick={() => renameTrack(app, t)}>{t.name}</span>
    <div class="r2">
      <button class={['m', t.mute && 'on']} title="ミュート(複数可)" onclick={ev => { ev.stopPropagation(); t.mute = !t.mute; app.dirty(); }}>M</button>
      <button class={['s', t.solo && 'on']} disabled={fx} title="ソロ(1 つだけ)" onclick={ev => { ev.stopPropagation(); const v = !t.solo; s.P.tracks.forEach(x => { x.solo = false; }); t.solo = v; app.dirty(); }}>S</button>
      {#if !fx}<AmpFader {app} {t} />
      {:else if t.voice.name === 'sidechain'}{@render fxSlider('depth(下げる深さ)', () => t.voice.params!.depth!, v => { t.voice.params!.depth = v; })}
      {:else}{@render fxSlider('mix(エフェクトのかかり具合)', () => t.voice.mix ?? 1, v => { t.voice.mix = v; })}{/if}
    </div>
  </div>
  <div class="side">{#if !fx}<PanKnob {app} {t} />{/if}</div>
</div>
