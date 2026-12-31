<script lang="ts">
  // 選んだトラックの音色・音量・パン・エフェクトの設定
  import type { App } from '../lib/app.svelte';
  import { dbText } from '../lib/music';
  import { isNoise, withSound } from '../lib/noise';
  import type { Track, Voice } from '../lib/types';
  import AmpFader from './parts/AmpFader.svelte';
  import ColorInput from './parts/ColorInput.svelte';
  import FxFields from './parts/FxFields.svelte';
  import NoiseFields from './parts/NoiseFields.svelte';
  import SoundButton from './parts/SoundButton.svelte';
  let { app, t }: { app: App; t: Track } = $props();

  function changeFx(v: Voice) {
    t.voice = v;
    if (v.name === 'sidechain') t.steps ??= '.'.repeat(app.totalCells()); else delete t.steps;
    app.dirty();
  }
  function target(id: string, on: boolean) { t.targets = on ? [...t.targets!, id] : t.targets!.filter(i => i !== id); app.dirty(); }
</script>

{#snippet slider(label: string, key: 'pan' | 'cutoff', min: number, max: number, step: number)}
  <label>{label}<input type="range" {min} {max} {step} value={t.voice[key]} oninput={ev => { t.voice[key] = +ev.currentTarget.value; app.dirty(); }} /><span>{t.voice[key]}</span></label>
{/snippet}

<div class="settings">
  <b>{t.name}</b><ColorInput {app} {t} />
  {#if t.kind === 'fx'}
    <FxFields {app} v={t.voice} onchange={app.dirty} onname={changeFx} />
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <span class="hint">対象(何も選ばなければ全トラック):</span>
      {#each app.s.P.tracks.filter(x => x.kind !== 'fx') as x (x.id)}
        <label style="display:flex;gap:3px;align-items:center"><input type="checkbox" checked={t.targets!.includes(x.id)} onchange={ev => target(x.id, ev.currentTarget.checked)} />{x.name}</label>
      {/each}
    </div>
    <small class="hint">エフェクトの効果は、▶ で曲を鳴らして確認します(音色の試聴では鳴りません)。</small>
  {:else}
    <label>音色<SoundButton {app} kind={t.kind} value={t.voice.name} onpick={n => { t.voice = withSound(app.s.cat, t.voice, n, t.kind === 'drum'); app.dirty(); }} preview={n => app.audio.audition({ kind: t.kind, voice: withSound(app.s.cat, t.voice, n, t.kind === 'drum') })} /></label>
    <label>音量<AmpFader {app} {t} /><span>{dbText(t.voice.amp ?? 1)}</span></label>
    {@render slider('定位 pan', 'pan', -1, 1, .1)}
    {#if t.kind !== 'drum'}
      {@render slider('明るさ cutoff', 'cutoff', 20, 130, 1)}
      <label>音の形<select value={t.voice.env} onchange={ev => { t.voice.env = ev.currentTarget.value; app.dirty(); }}>
        <option value="pluck">pluck(短く)</option><option value="stab">stab(ふつう)</option><option value="pad">pad(ゆっくり)</option><option value="swell">swell(膨らむ)</option>
      </select></label>
    {/if}
    {#if isNoise(t.voice)}
      <NoiseFields {app} v={t.voice} drum={t.kind === 'drum'} onchange={app.dirty} />
      <button onclick={() => app.audio.audition(t)}>♪ 試聴</button>
    {/if}
  {/if}
</div>
