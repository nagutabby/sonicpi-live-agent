<script lang="ts">
  // コンポーネントテスト用の土台。?component=名前 の部品だけを置く(?track= で選ぶトラック)
  import { flushSync, onMount } from 'svelte';
  import Arrangement from '../components/Arrangement.svelte';
  import BottomPanel from '../components/BottomPanel.svelte';
  import ChordTrack from '../components/ChordTrack.svelte';
  import CodePane from '../components/CodePane.svelte';
  import ControlBar from '../components/ControlBar.svelte';
  import Inspector from '../components/Inspector.svelte';
  import Library from '../components/Library.svelte';
  import MelodyMine from '../components/MelodyMine.svelte';
  import PianoRoll from '../components/PianoRoll.svelte';
  import Ruler from '../components/Ruler.svelte';
  import TempoLane from '../components/TempoLane.svelte';
  import TrackHeader from '../components/TrackHeader.svelte';
  import TrackLane from '../components/TrackLane.svelte';
  import VelocityLane from '../components/VelocityLane.svelte';
  import Sync from '../components/parts/Sync.svelte';
  import { createApp } from '../lib/app.svelte';
  import { inField } from '../lib/dom';
  import { laneKeys } from '../lib/lane';
  import { rollKeys } from '../lib/roll';
  import { mountSplitter } from '../lib/splitter';

  const q = new URLSearchParams(location.search), name = q.get('component')!;
  const app = createApp(), S = app.s;
  Object.assign(window, { daw: app });
  if (name === 'track-lane') app.keys.lanes = e => laneKeys(app, e);
  if (name === 'piano-roll') app.keys.roll = e => rollKeys(app, e);
  let ready = $state(false);

  onMount(() => {
    (async () => {
      await app.loadCatalog(); await app.loadStems();
      ready = true; flushSync();
      if (name === 'bottom-panel') mountSplitter(app);
      await app.loadPresets();
      app.setTool(S.tool);
      document.addEventListener('keydown', e => { if (!inField(e.target)) app.keys.lanes?.(e) || app.keys.roll?.(e); });
      const { projects } = await app.api<{ projects: string[] }>('/api/projects');
      await app.loadProject(projects[0]!);
      if (q.get('track')) S.selId = q.get('track');
      flushSync();
      Object.assign(window, { dawReady: true });
    })();
  });
  const selected = $derived(S.P ? app.sel() : undefined);
</script>

{#if ready}<Sync {app} />{/if}
<div id="top">{#if ready && name === 'control-bar'}<ControlBar {app} />{/if}</div>
<div id="arr"><div id="tl">
  {#if ready && S.P}
    {#if name === 'ruler'}<Ruler {app} />
    {:else if name === 'tempo-lane'}<TempoLane {app} />
    {:else if name === 'chord-track'}<ChordTrack {app} />
    {:else if name === 'track-header'}{#each S.P.tracks as t (t)}<div class="row2"><TrackHeader {app} {t} /></div>{/each}
    {:else if name === 'track-lane'}{#each S.P.tracks as t (t)}<div class="row2"><TrackLane {app} {t} /></div>{/each}
    {:else if name === 'arrangement'}<Arrangement {app} />{/if}
  {/if}
</div><div id="ph"><i></i></div></div>
<div id="split"></div>
<div id="bot">
  {#if ready && name === 'bottom-panel'}<BottomPanel {app} />
  {:else}
    <div id="tabs"></div>
    <div id="pane">
      {#if ready && S.P}
        {#if name === 'library'}<Library {app} />
        {:else if name === 'code-pane'}<CodePane {app} />
        {:else if name === 'melody-mine'}<MelodyMine {app} />
        {:else if selected}
          {#key selected}
            {#if name === 'inspector'}<Inspector {app} t={selected} />
            {:else if name === 'piano-roll'}<div id="rcol"><PianoRoll {app} t={selected} /></div>
            {:else if name === 'velocity-lane'}<div id="rcol"><VelocityLane {app} t={selected} /></div>{/if}
          {/key}
        {/if}
      {/if}
    </div>
  {/if}
</div>
