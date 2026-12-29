// 画面全体の組み立て。部品を置き、キー操作・自動リロード・録画モードをつなぐ
import { $ } from './core/dom.js';
import { createApp } from './core/app.js';
import { starter } from './core/edits.js';
import { installShortcuts } from './core/shortcuts.js';
import { mountControlBar } from './components/control-bar.js';
import { renderArrangement } from './components/arrangement.js';
import { mountSplitter, renderBottomPanel } from './components/bottom-panel.js';
import { laneKeys } from './components/track-lane.js';
import { rollKeys } from './components/piano-roll.js';

// ?rec=1&project=名前&bar=開始小節&bars=小節数 は録画用(record_video.py)。?fs=1 は全画面モード
const RECQ = new URLSearchParams(location.search);
const app = createApp(), S = app.s;
window.daw = app;
window.addEventListener('unhandledrejection', ev => app.say(String(ev.reason?.message || ev.reason), 1));

// ホットリロード: AI(や自分)が stems/・presets/・work/daw/・画面・サーバーのコードを更新したら、自動でリロードする。
// 自分の編集(自動保存)では、リロードしない。保存待ちの間は、リロードを待つ。
async function pollVersion() {
  try {
    const { version } = await app.api('/api/version');
    if (S.knownVersion === null) S.knownVersion = version;
    else if (version !== S.knownVersion && !S.pendingSave) { try { sessionStorage.setItem('daw_sel', JSON.stringify({ sel: S.selId, tab: S.tab })); } catch (e) { /* 無視 */ } location.reload(); return; }
  } catch (e) { /* サーバー再起動中。つながったら version が変わっている */ }
  setTimeout(pollVersion, 1000);
}

function record() {   // 録画の合図: 再生が始まる瞬間まで左上に出る四角。これが消えたフレームを、音の頭に合わせる
  const flag = Object.assign(document.createElement('div'), { id: 'recflag' });
  flag.style.cssText = 'position:fixed;left:0;top:0;width:8px;height:8px;background:#ff00ff;z-index:99999';
  document.body.append(flag);
  const bar = Math.max(0, +RECQ.get('bar') || 0), bars = Math.max(1, +RECQ.get('bars') || S.P.bars - bar);
  S.loopR = { a: bar, b: Math.min(S.P.bars - 1, bar + bars - 1) }; S.cursor = bar * app.cellsBar(); S.loop = false; app.render();
  setTimeout(() => app.audio.start(), 800);
}

await app.loadCatalog(); await app.loadStems();
const bar = mountControlBar(app);
app.views = { arrange: () => renderArrangement(app), bottom: () => renderBottomPanel(app), bar: bar.update };
app.keys = { lanes: e => laneKeys(app, e), roll: e => rollKeys(app, e) };
await app.loadPresets();
app.setFs(RECQ.has('rec') || RECQ.has('fs'));
app.setTool(S.tool);
installShortcuts(app);
mountSplitter(app);
window.addEventListener('resize', () => app.render());

const { projects } = await app.api('/api/projects');
const first = RECQ.has('rec') && projects.includes(RECQ.get('project')) ? RECQ.get('project') : projects[0];
if (projects.length) await app.loadProject(first); else { starter(app); await app.loadList(); app.render(); app.renderBottom(); app.dirty(); }
try { const sv = JSON.parse(sessionStorage.getItem('daw_sel') || 'null'); sessionStorage.removeItem('daw_sel'); if (sv) { if (S.P.tracks.some(t => t.id === sv.sel)) S.selId = sv.sel; if (sv.tab) S.tab = sv.tab; app.render(); app.renderBottom(); } } catch (e) { /* 無視 */ }
if (RECQ.has('rec')) record(); else pollVersion();   // 録画中は、自動リロードしない
window.dawReady = true;
