<script lang="ts">
  // 音色の選択画面: 検索・分類・説明つき。選ぶと鳴る(サンプルは Sonic Pi の本物の音。シンセはブラウザの簡易音)
  import { untrack } from 'svelte';
  import type { App } from '../../lib/app.svelte';
  import { clamp } from '../../lib/dom';
  import type { Kind } from '../../lib/types';
  let { app, kind, value, onpick, preview, rect, close }: { app: App; kind: Kind; value: string; onpick: (n: string) => void; preview: (n: string) => void; rect: DOMRect; close: () => void } = $props();

  const SYNTH_CATS = ['基本の音', 'ベース', 'リード', 'パッド', '鍵盤・ベル', 'ノイズ', '808 の打楽器', 'その他'];
  const { items, cats, style } = untrack(() => {
    const cat = app.s.cat;
    const items = kind === 'drum' ? cat.samples.map(n => ({ n, c: cat.sample_group[n]!, d: '' })) : cat.synths.map(n => ({ n, c: cat.synth_info[n]![0], d: cat.synth_info[n]![1] }));
    const cats = [...new Set(items.map(i => i.c))].sort((a, b) => kind === 'drum' ? a.localeCompare(b, 'ja') : SYNTH_CATS.indexOf(a) - SYNTH_CATS.indexOf(b));
    const style = `left:${clamp(rect.left, 8, innerWidth - 396)}px;top:${rect.bottom + 4 + 440 > innerHeight ? Math.max(8, rect.top - 444) : rect.bottom + 4}px`;
    return { items, cats, style };
  });
  let cur = $state(untrack(() => value)), catSel = $state(''), q = $state('');
  const rows = $derived(items.filter(i => (!catSel || i.c === catSel) && (!q || (i.n + ' ' + i.d + ' ' + i.c).toLowerCase().includes(q))));
  const escape = (node: HTMLElement) => {
    const on = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
    node.addEventListener('keydown', on); return () => node.removeEventListener('keydown', on);
  };
  const focus = (node: HTMLElement) => node.focus();
</script>

<div class="spop" {style} {@attach escape}>
  <input type="text" placeholder="検索(名前・説明・分類)" {@attach focus} oninput={ev => { q = ev.currentTarget.value.trim().toLowerCase(); }} />
  <div class="chips">
    {#each ['', ...cats] as c (c)}<button class={c === catSel ? 'on' : ''} onclick={() => { catSel = c; }}>{c || 'すべて'}</button>{/each}
  </div>
  <div class="list">
    {#each rows as i (i.n)}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class={['srow', i.n === cur && 'on']} onclick={() => { cur = i.n; onpick(i.n); preview(i.n); }}><b>{i.n}</b><small>{i.d || i.c}</small></div>
    {:else}
      <div class="hint" style="padding:8px">見つかりません</div>
    {/each}
  </div>
  <small class="hint">{kind === 'drum' ? 'クリックで選択して鳴らします(Sonic Pi の本物のサンプル)' : 'クリックで選択して鳴らします(ブラウザの簡易音。本物の音は ▶ で鳴らします)'}</small>
</div>
