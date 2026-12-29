<script lang="ts">
  // コードの選択画面
  import type { App } from '../../lib/app.svelte';
  import { PCN, TYPE_LABEL, chordName } from '../../lib/music';
  import type { Chord } from '../../lib/types';
  import { chordNotes } from '../../lib/chords';
  let { app, i, x, y, close }: { app: App; i: number; x: number; y: number; close: () => void } = $props();
  const c = $derived(app.s.P.prog[i]);

  function set(k: 0 | 1, v: string) {
    const cur: Chord = app.s.P.prog[i] || [app.s.P.key.root, 'major'];
    app.s.P.prog[i] = k === 0 ? [v, cur[1]] : [cur[0], v]; app.dirty(); app.audio.chordBlip(app.s.P.prog[i]!);
  }
</script>

<div class="pop" style="left:{Math.min(x, innerWidth - 400)}px;top:{Math.min(y + 10, innerHeight - 260)}px">
  <small>{i + 1} 小節目のコード</small><small>根音</small>
  <div class="g">{#each app.roots() as r (r)}<button class={r === c?.[0] ? 'on' : ''} style="min-width:40px" onclick={() => set(0, r)}>{PCN[r]}</button>{/each}</div>
  <small>種類</small>
  <div class="g">{#each Object.keys(app.s.cat.chords) as t (t)}<button class={t === c?.[1] ? 'on' : ''} onclick={() => set(1, t)}>{TYPE_LABEL[t]}</button>{/each}</div>
  <small>{c ? `${chordName(c)} = ${chordNotes(app, c)}` : '(コードなし)'}</small>
  <div style="display:flex;gap:6px"><button onclick={() => { app.s.P.prog[i] = null; app.dirty(); }}>コードを消す</button><button onclick={close}>閉じる</button></div>
</div>
