<script lang="ts">
  // 画面全体の組み立て。部品を置き、キー操作・自動リロード・録画モードをつなぐ
  import { flushSync, onMount } from 'svelte';
  import { createApp } from '../lib/app.svelte';
  import { starter } from '../lib/edits';
  import { laneKeys } from '../lib/lane';
  import { rollKeys } from '../lib/roll';
  import { installShortcuts } from '../lib/shortcuts';
  import { mountSplitter } from '../lib/splitter';
  import Arrangement from './Arrangement.svelte';
  import BottomPanel from './BottomPanel.svelte';
  import ControlBar from './ControlBar.svelte';
  import Sync from './parts/Sync.svelte';

  // ?rec=1&project=名前&bar=開始小節&bars=小節数 は録画用(record_video.py)。?fs=1 は全画面モード
  const RECQ = new URLSearchParams(location.search);
  const app = createApp(), S = app.s;
  app.keys.lanes = e => laneKeys(app, e);
  app.keys.roll = e => rollKeys(app, e);
  Object.assign(window, { daw: app });
  let ready = $state(false);

  // ホットリロード: AI(や自分)が stems/・presets/・work/daw/・画面のビルド結果・サーバーのコードを更新したら、自動でリロードする。
  // 自分の編集(自動保存)では、リロードしない。保存待ちの間は、リロードを待つ。
  async function pollVersion() {
    try {
      const { version } = await app.api('/api/version');
      if (app.h.knownVersion === null) app.h.knownVersion = version;
      else if (version !== app.h.knownVersion && !app.h.pendingSave) { try { sessionStorage.setItem('daw_sel', JSON.stringify({ sel: S.selId, tab: S.tab })); } catch { /* 無視 */ } location.reload(); return; }
    } catch { /* サーバー再起動中。つながったら version が変わっている */ }
    setTimeout(pollVersion, 1000);
  }

  function record() {   // 録画の合図: 再生が始まる瞬間まで左上に出る四角。これが消えたフレームを、音の頭に合わせる
    const flag = Object.assign(document.createElement('div'), { id: 'recflag' });
    flag.style.cssText = 'position:fixed;left:0;top:0;width:8px;height:8px;background:#ff00ff;z-index:99999';
    document.body.append(flag);
    const bar = Math.max(0, +(RECQ.get('bar') ?? 0) || 0), bars = Math.max(1, +(RECQ.get('bars') ?? 0) || S.P.bars - bar);
    S.loopR = { a: bar, b: Math.min(S.P.bars - 1, bar + bars - 1) }; S.cursor = bar * app.cellsBar(); S.loop = false;
    setTimeout(() => app.audio.start(), 800);
  }

  async function boot() {
    await app.loadCatalog(); await app.loadStems();
    ready = true; flushSync();
    await app.loadPresets();
    app.setFs(RECQ.has('rec') || RECQ.has('fs'));
    app.setTool(S.tool);
    installShortcuts(app);
    mountSplitter(app);
    const { projects } = await app.api<{ projects: string[] }>('/api/projects');
    const first = RECQ.has('rec') && projects.includes(RECQ.get('project')!) ? RECQ.get('project')! : projects[0]!;
    if (projects.length) await app.loadProject(first); else { starter(app); await app.loadList(); app.dirty(); }
    try {
      const sv = JSON.parse(sessionStorage.getItem('daw_sel') || 'null'); sessionStorage.removeItem('daw_sel');
      if (sv) { if (S.P.tracks.some(t => t.id === sv.sel)) S.selId = sv.sel; if (sv.tab) S.tab = sv.tab; }
    } catch { /* 無視 */ }
    flushSync();
    if (RECQ.has('rec')) record(); else pollVersion();   // 録画中は、自動リロードしない
    Object.assign(window, { dawReady: true });
  }
  onMount(() => {
    window.addEventListener('unhandledrejection', ev => app.say(String(ev.reason?.message || ev.reason), 1));
    boot();
  });
</script>

{#if ready}<Sync {app} />{/if}
<div id="top">{#if ready}<ControlBar {app} />{/if}</div>
<div id="arr"><div id="tl">{#if ready && S.P}<Arrangement {app} />{/if}</div><div id="ph"><i></i></div></div>
<div id="split" title="ドラッグで、下のパネルの高さを変える(ダブルクリックで元の高さ)"></div>
<div id="bot">{#if ready}<BottomPanel {app} />{/if}</div>
