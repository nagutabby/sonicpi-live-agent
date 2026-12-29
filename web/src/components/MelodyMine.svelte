<script lang="ts">
  // メロディ採掘: 素材を引く(広げる) → 1〜2 小節を拾う(絞る) → 繰り返して置く(並べる) → 仕上げ
  import { onDestroy, untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { MATERIAL_BARS, RANGE, accent, audition, clashes, draw, dropFragment, ensureState, material, originBar, pick, pitched, place, refreshAudition, resolveEnding, saveState, selected, setTarget, snapClashes, target, thin, type Scale } from '../lib/mine';
  import { HI, LO, NAMES, PCN, colorOf, midi } from '../lib/music';
  let { app }: { app: App } = $props();
  const s = untrack(() => app.s);

  ensureState(untrack(() => app));
  $effect.pre(() => {   // 曲を切り替えた・拾う先が消えた
    void [s.P.name, s.P.tracks.length];
    untrack(() => ensureState(app));
  });
  onDestroy(() => app.audio.previewStop());

  const m = $derived(s.mine!);
  const where = $derived(originBar(app) + 1);
  const t = $derived(target(app));
  const notes = $derived(material(app));
  const shelf = $derived(s.P.shelf ?? []);
  const bad = $derived(clashes(app).length);
  const picked = $derived(selected(app).length);
  const beats = $derived(MATERIAL_BARS * s.P.meter);
  const range = $derived.by(() => {   // 素材の表示の上下(音がなければ、指定の音域)
    const x = notes.map(n => midi(n[1]));
    return x.length ? { lo: Math.min(...x), hi: Math.max(...x) } : { lo: m.lo, hi: m.hi };
  });
  const top = (name: string) => (range.hi - midi(name)) / Math.max(1, range.hi - range.lo) * 92 + 4;
  const PITCHES = Array.from({ length: HI - LO + 1 }, (_, i) => LO + i);
  const label = (x: number) => PCN[NAMES[x % 12]!] + (Math.floor(x / 12) - 1);

  function set(key: 'scale' | 'lo' | 'hi' | 'density' | 'leap', v: string) {
    if (key === 'scale') m.scale = v as Scale; else m[key] = +v;
    saveState(app);
  }
  function choose(ev: MouseEvent) {   // 素材の上のクリックした小節から、枠を始める
    if (!notes.length) return;
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    m.start = Math.max(0, Math.min(MATERIAL_BARS - m.len, Math.floor((ev.clientX - r.left) / r.width * MATERIAL_BARS)));
    refreshAudition(app);
  }
  function setLen(n: 1 | 2) {
    m.len = n; if (m.start !== null) m.start = Math.min(m.start, MATERIAL_BARS - n);
    saveState(app); refreshAudition(app);
  }
  function step(d: number) { app.audio.previewStop(); m.at = Math.max(0, Math.min(m.history.length - 1, m.at + d)); saveState(app); }
</script>

<div id="mine">
  {#if !t}
    <div class="hint" style="padding:14px">音程のあるトラック(ベース・コード・メロディ)を追加すると、素材を引けます</div>
  {:else}
    <div class="settings">
      <label>拾う先<select id="mtarget" value={m.tid} onchange={ev => setTarget(app, ev.currentTarget.value)}>{#each s.P.tracks.filter(pitched) as x (x.id)}<option value={x.id}>{x.name}</option>{/each}</select></label>
      <label>音階<select id="mscale" value={m.scale} onchange={ev => set('scale', ev.currentTarget.value)}><option value="key">キーの音階</option><option value="penta">ペンタトニック</option><option value="chord">コードの音</option></select></label>
      <label>低い音<select id="mlo" value={String(m.lo)} onchange={ev => set('lo', ev.currentTarget.value)}>{#each PITCHES as x (x)}<option value={String(x)}>{label(x)}</option>{/each}</select></label>
      <label>高い音<select id="mhi" value={String(m.hi)} onchange={ev => set('hi', ev.currentTarget.value)}>{#each PITCHES as x (x)}<option value={String(x)}>{label(x)}</option>{/each}</select></label>
      <label>密度<select id="mdensity" value={String(m.density)} onchange={ev => set('density', ev.currentTarget.value)}><option value="1">少ない</option><option value="2">ふつう</option><option value="3">多い</option></select></label>
      <label>跳躍<select id="mleap" value={String(m.leap)} onchange={ev => set('leap', ev.currentTarget.value)}><option value="1">小さい</option><option value="2">ふつう</option><option value="3">大きい</option></select></label>
      <button id="mdraw" onclick={() => { app.audio.previewStop(); draw(app); }} title="ルールの中で、16 小節の素材を引く。曲は変わりません">引く</button>
      <div id="mwhere" class="hint" title="ルーラーをクリックすると変えられます">曲の {where} 小節目から(コード・土台・置く場所)</div>
      <div class="mctl" title="前に引いた素材に戻れます">
        <button id="mprev" disabled={m.at <= 0} onclick={() => step(-1)}>◀ 前の素材</button>
        <span id="mcount">{m.history.length ? `${m.at + 1}/${m.history.length}` : '-'}</span>
        <button id="mnext" disabled={m.at >= m.history.length - 1} onclick={() => step(1)}>次 ▶</button>
      </div>
    </div>
    <div class="mmain">
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="mroll" onclick={choose}>
        {#if !notes.length}<div class="hint" style="padding:22px 14px">「引く」で素材を作ります。素材の上をクリックすると、そこから枠ができます</div>{/if}
        {#each { length: MATERIAL_BARS } as _, i}<span class="mbarno" style="left:{i / MATERIAL_BARS * 100}%">{i + 1}</span>{/each}
        {#each notes as n (n)}
          <div class="mnt" style="left:{n[0] / beats * 100}%;width:calc({n[2] / beats * 100}% - 1px);top:{top(n[1])}%;background:{colorOf(t)}"></div>
        {/each}
        {#if m.start !== null && notes.length}<div class="mwin" style="left:{m.start / MATERIAL_BARS * 100}%;width:{m.len / MATERIAL_BARS * 100}%"></div>{/if}
      </div>
      <div class="mctl">
        <span style="color:var(--dim)">枠の長さ</span>
        <button class={m.len === 1 ? 'on' : ''} onclick={() => setLen(1)}>1小節</button>
        <button class={m.len === 2 ? 'on' : ''} onclick={() => setLen(2)}>2小節</button>
        <button id="mplay" disabled={m.start === null || !notes.length} onclick={() => audition(app, 'window')} title="枠の中を繰り返し鳴らします(ブラウザの簡易音)">{m.playing === 'window' ? '■ 停止' : '▶ 試聴'}</button>
        <label title="曲のドラムとベースを重ねて聴く"><input type="checkbox" id="mbacking" checked={m.backing} onchange={ev => { m.backing = ev.currentTarget.checked; saveState(app); refreshAudition(app); }}> 土台(ドラム・ベース)</label>
        <button id="mpick" disabled={m.start === null || !notes.length} onclick={() => pick(app)}>拾う</button>
      </div>
    </div>
    <div class="mside">
      <b>棚</b>
      {#if !shelf.length}<div class="hint">拾った断片が、ここに並びます(曲と一緒に保存されます)</div>{/if}
      {#each shelf as f, i (f.name)}
        <div class="frag">
          <span title="素材の {f.from + 1} 小節目から">{f.name} · {f.bars}小節 · {f.notes.length}音</span>
          <button onclick={() => audition(app, `棚:${i}`)}>{m.playing === `棚:${i}` ? '停止' : '聴く'}</button>
          <button class="put" onclick={() => place(app, i)} title="再生位置の小節から、4 回繰り返して「{t.name}」に置きます">置く</button>
          <button class="del" onclick={() => dropFragment(app, i)}>消す</button>
        </div>
      {/each}
      <label>4回目の末尾
        <select id="mtail" value={m.tail} onchange={ev => { m.tail = ev.currentTarget.value; }}>
          <option value="same">そのまま</option><option value="rest">休符(2拍)</option>
          {#each shelf as f, i (f.name)}<option value={String(i)}>{f.name} の末尾(2拍)</option>{/each}
        </select>
      </label>
      <b>仕上げ <small style="color:var(--dim)">選んだ {picked} 音</small></b>
      <div class="g">
        <button id="mthin" disabled={!picked} onclick={() => thin(app)} title="拍の頭でない音を 1 つおきに消して、間を作る">間引く</button>
        <button id="maccent" disabled={!picked} onclick={() => accent(app)} title="拍の頭の音のベロシティを 20 上げる">強弱を整える</button>
        <button id="mend" disabled={!picked} onclick={() => resolveEnding(app)} title="最後の音を、コードの根音・3度・5度に寄せる">終わりを整える</button>
      </div>
      {#if bad}
        <div class="frag"><span id="mclash" style="color:#ff8a8a">コードとぶつかる音: {bad}</span><button id="msnap" onclick={() => snapClashes(app)}>コードに寄せる</button></div>
      {/if}
    </div>
  {/if}
</div>
