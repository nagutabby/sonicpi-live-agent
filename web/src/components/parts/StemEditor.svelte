<script lang="ts">
  // stem 編集画面: 名前・説明・種類・音色をフォームで直す。右の「コード(JSON)」は stem の定義そのもの
  import { untrack } from 'svelte';
  import type { App } from '../../lib/app.svelte';
  import { isNoise, withSound } from '../../lib/noise';
  import { deleteStem } from '../../lib/stems';
  import type { Kind, Stem, Voice } from '../../lib/types';
  import { fxVoice } from '../../lib/widgets';
  import FxFields from './FxFields.svelte';
  import NoiseFields from './NoiseFields.svelte';
  import SoundButton from './SoundButton.svelte';
  let { app, st, close }: { app: App; st: Stem | null; close: () => void } = $props();
  const s = untrack(() => app.s);

  const KINDS = [['drum', 'ドラム(サンプル)'], ['bass', 'ベース'], ['chord', 'コード'], ['melody', 'メロディ'], ['fx', 'エフェクト(fx・サイドチェイン)']] as const;
  const isNew = untrack(() => !st), id = untrack(() => st?.id ?? null);
  let e = $state<Omit<Stem, 'id'>>(untrack(() => st ? JSON.parse(JSON.stringify(st)) : { name: '新しい stem', kind: 'melody', description: '', source: 'user', voice: { name: 'prophet', amp: 1, pan: 0, cutoff: 100, env: 'stab' } }));
  const clean = () => {
    const o = JSON.parse(JSON.stringify({ name: e.name, kind: e.kind, description: e.description, source: e.source, voice: { ...e.voice } }));
    if (e.kind === 'drum') { delete o.voice.cutoff; delete o.voice.env; }
    return o;
  };
  let json = $state('');
  const sync = () => { json = JSON.stringify(clean(), null, 2); };
  untrack(sync);
  const audition = (name?: string) => app.audio.audition({ kind: e.kind, voice: withSound(s.cat, { pan: 0, cutoff: 100, env: 'stab', ...e.voice }, name ?? e.voice.name, e.kind === 'drum') });

  function setKind(kind: Kind) {
    const was = e.kind; e.kind = kind;
    if (kind === 'fx') e.voice = fxVoice(app, 'reverb');
    else {
      let voice: Voice = e.voice;
      if (was === 'fx') voice = { name: kind === 'drum' ? 'bd_haus' : 'prophet' };
      else if ((kind === 'drum') !== (was === 'drum')) {   // 帯域の意味(倍率と Hz)が変わるので、noise_eq の指定も捨てる
        voice.name = kind === 'drum' ? 'bd_haus' : 'prophet';
        delete voice.bands; delete voice.eq; delete voice.decay;
      }
      e.voice = { amp: 1, pan: 0, cutoff: 100, env: 'stab', ...voice };
    }
    sync();
  }
  function applyJson() {
    try {
      const o = JSON.parse(json);
      Object.assign(e, { name: String(o.name ?? e.name), kind: o.kind, description: String(o.description ?? ''), source: o.source === 'ai' ? 'ai' : 'user', voice: o.kind === 'fx' ? { ...fxVoice(app, s.cat.fx_info[o.voice?.name] ? o.voice.name : 'reverb'), ...o.voice } : { amp: 1, pan: 0, cutoff: 100, env: 'stab', ...o.voice } });
      sync(); app.say('JSON を反映しました(保存はまだです)');
    } catch (err: any) { app.say('JSON が読めません: ' + err.message, 1); }
  }
  async function save() {
    try {
      const body: { stem: unknown; overwrite: boolean; id?: string } = { stem: clean(), overwrite: !isNew }; if (id) body.id = id;
      const r = await app.api('/api/stem', body); await app.loadStems(); if (e.source !== 'ai' && !s.showUserStems) app.setShowUser(true); app.say(`stem「${e.name}」を保存しました(stems/${r.id}.json)`); close();
    } catch (err: any) { app.say(err.message, 1); }
  }
</script>

{#snippet slider(label: string, key: 'amp' | 'pan' | 'cutoff', min: number, max: number, step: number)}
  <label>{label}<span><input type="range" {min} {max} {step} value={e.voice[key]} style="width:150px" oninput={ev => { e.voice[key] = +ev.currentTarget.value; sync(); }} /><span style="width:34px;text-align:right">{e.voice[key]}</span></span></label>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ov" onpointerdown={ev => { if (ev.target === ev.currentTarget) close(); }}>
  <div class="ovp">
    <h2>{isNew ? '新しい stem' : 'stem を編集'}<small style="color:var(--dim);font-weight:400">{id ? `stems/${id}.json` : '保存すると stems/ に追加されます'}</small></h2>
    <div class="fm">
      <label>名前<input type="text" value={e.name} maxlength="24" oninput={ev => { e.name = ev.currentTarget.value; sync(); }} /></label>
      <label>説明<input type="text" value={e.description || ''} maxlength="120" oninput={ev => { e.description = ev.currentTarget.value; sync(); }} /></label>
      <label>種類<select value={e.kind} onchange={ev => setKind(ev.currentTarget.value as Kind)}>{#each KINDS as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></label>
      {#if e.kind === 'fx'}
        <FxFields {app} v={e.voice} onchange={sync} onname={v => { e.voice = v; sync(); }} />
      {:else}
        <label>音色<SoundButton {app} kind={e.kind} value={e.voice.name} onpick={n => { e.voice = withSound(s.cat, e.voice, n, e.kind === 'drum'); sync(); }} preview={audition} /></label>
        {#if isNoise(e.voice)}<NoiseFields {app} v={e.voice} drum={e.kind === 'drum'} onchange={sync} />{/if}
        {@render slider('音量 amp', 'amp', 0, 32, .05)}
        {@render slider('定位 pan', 'pan', -1, 1, .1)}
        {#if e.kind !== 'drum'}
          {@render slider('明るさ cutoff', 'cutoff', 20, 130, 1)}
          <label>音の形<select value={e.voice.env || 'stab'} onchange={ev => { e.voice.env = ev.currentTarget.value; sync(); }}>
            <option value="pluck">pluck(短く)</option><option value="stab">stab(ふつう)</option><option value="pad">pad(ゆっくり)</option><option value="swell">swell(膨らむ)</option>
          </select></label>
        {/if}
        <button onclick={() => audition()}>♪ 試聴</button>
      {/if}
    </div>
    <div class="fm">
      <!-- svelte-ignore a11y_label_has_associated_control -->
      <label style="justify-content:flex-start">コード(JSON)  音色の定義そのもの</label>
      <textarea spellcheck="false" bind:value={json}></textarea>
      <button onclick={applyJson}>JSON を反映</button>
    </div>
    <div class="bt">
      {#if !isNew}<button onclick={() => deleteStem(app, st!, close)}>削除</button>{/if}
      <button onclick={close}>キャンセル</button><button class="on" onclick={save}>保存</button>
    </div>
  </div>
</div>
