// アプリの共有状態と、部品から呼ぶ基本の操作(保存・元に戻す・読み込み・拡大・再生位置)。部品はこの app だけを通して状態を変える。
import { $, clamp } from './dom.js';
import { CELLS_PER_BEAT } from './music.js';
import { createAudio } from './audio.js';

const stored = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch (e) { return fallback; } };
const store = (key, v) => { try { localStorage.setItem(key, v); } catch (e) { /* 保存できなくても動く */ } };

export function createApp() {
  const s = {
    P: null, selId: null, tab: 'edit', tool: stored('tool') === 'pencil' ? 'pencil' : 'select',
    cat: null, stems: [], presets: [], projects: [],
    zoom: clamp(+stored('zoom') || 1, .4, 4), snapC: 1, cursor: 0, loop: true, loopR: null, loopPend: null, dragTid: null,
    dsel: { tid: null, cells: new Set() },   // 選択中のドラム・サイドチェインの音(開始マス)
    nsel: new Set(),                          // 選択中のピアノロールの音
    bsel: { bars: new Set(), track: null },   // 選択中の小節
    clip: null, noteClip: null, lastCopy: 'bars', lastVel: 60, lastLen: 4,
    RCW: 24, rollKeep: null, curRoll: null, curVel: null,
    playing: false, waiting: false,
    hist: [], future: [], snap: null, gesture: 0, histGesture: null, counter: 1,
    knownVersion: null, pendingSave: false, saveT: null,
    stemQ: '', stemK: '', showUserStems: stored('showUserStems') === '1',
  };
  // views = 描き直し(組み立てる側が差し込む)/ keys = 部品ごとのキー操作
  const app = { s, views: { arrange() {}, bottom() {}, bar() {} }, keys: {} };

  app.cellsBar = () => CELLS_PER_BEAT * s.P.meter;
  app.totalCells = () => s.P.bars * app.cellsBar();
  app.sel = () => s.P.tracks.find(t => t.id === s.selId);
  app.roots = () => s.cat.roots;

  app.api = async (path, body) => {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status);
    if (body && j.version) s.knownVersion = j.version;   // 自分の書き込みでは、ホットリロードしない
    return j;
  };
  app.say = (t, warn) => { const m = $('#msg'); if (!m) return; m.textContent = m.title = t || ''; m.className = warn ? 'warn' : ''; };

  /* ---------- 保存と、元に戻す ---------- */
  let saving = Promise.resolve(true);
  const save = () => {   // 順番に送る。送る中身は、呼んだ時点の曲
    s.saveT = null; const body = { project: JSON.parse(JSON.stringify(s.P)) };
    return saving = saving.then(async () => { try { await app.api('/api/project', body); if (!s.saveT) s.pendingSave = false; app.say(''); return true; } catch (e) { app.say(e.message, 1); return false; } });
  };
  app.persist = () => { s.pendingSave = true; clearTimeout(s.saveT); app.say('編集中…'); s.saveT = setTimeout(save, 700); };
  // 保存待ちを、いますぐ送る。曲を切り替える・名前を変える前に呼ぶ(失敗したら false)
  app.flush = () => { if (!s.pendingSave) return Promise.resolve(true); clearTimeout(s.saveT); return save(); };
  // 曲名は元に戻す対象にしない(戻すと、古い名前のファイルがまた作られる)
  app.setName = name => {
    const set = json => JSON.stringify({ ...JSON.parse(json), name });
    s.P.name = name; s.hist = s.hist.map(set); s.future = s.future.map(set); if (s.snap !== null) s.snap = set(s.snap);
  };
  app.resetHistory = () => { s.hist = []; s.future = []; s.snap = JSON.stringify(s.P); s.histGesture = null; };
  app.dirty = () => {   // 元に戻す単位は、1 回の操作(押してから離すまで・キー 1 回・続けたスクロール)
    const next = JSON.stringify(s.P);
    if (next === s.snap) return;   // 何も変わっていない
    if (s.snap !== null && s.gesture !== s.histGesture) { s.hist.push(s.snap); if (s.hist.length > 100) s.hist.shift(); s.future = []; }
    s.histGesture = s.gesture; s.snap = next;
    if (s.hist[s.hist.length - 1] === next) { s.hist.pop(); s.histGesture = null; }   // 1 回の操作の中で元に戻った
    app.persist();
  };
  {   // 操作の区切りを数える
    let lastWheel = 0;
    const next = () => { s.gesture++; lastWheel = 0; };
    addEventListener('pointerdown', next, true);
    addEventListener('keydown', e => { if (!e.repeat && !['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) next(); }, true);
    addEventListener('wheel', () => { const now = Date.now(); if (now - lastWheel > 500) s.gesture++; lastWheel = now; }, true);
  }
  const restore = (json, msg) => {
    s.P = JSON.parse(json); s.snap = json; s.histGesture = null; s.nsel.clear(); app.clearLaneSel();
    if (!app.sel()) s.selId = s.P.tracks[0]?.id;
    app.audio.stop(); app.persist(); app.render(); app.renderBottom(); app.say(msg);
  };
  app.undo = () => { if (!s.hist.length) { app.say('これ以上元に戻せません', 1); return; } s.future.push(JSON.stringify(s.P)); restore(s.hist.pop(), '元に戻しました'); };
  app.redo = () => { if (!s.future.length) { app.say('やり直せる操作がありません', 1); return; } s.hist.push(JSON.stringify(s.P)); restore(s.future.pop(), 'やり直しました'); };

  /* ---------- 描画・表示 ---------- */
  app.headW = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hw'));
  app.cw = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw'));
  app.fit = () => {   // 1 マスの幅(--cw)は整数 px: 小数だと、コード進行とレーンの縦線がずれる
    const root = document.documentElement.style, w = $('#arr').clientWidth - app.headW() - 20, base = clamp(Math.floor(w / app.totalCells()), 12, 30);
    root.setProperty('--cw', Math.round(clamp(base * s.zoom, 4, 90)) + 'px'); root.setProperty('--cb', app.cellsBar()); root.setProperty('--tc', app.totalCells());
    s.RCW = clamp(Math.round(24 * s.zoom), 8, 96);
  };
  app.render = () => {
    s.bsel.bars = new Set([...s.bsel.bars].filter(b => b < s.P.bars));
    if (s.loopR && s.loopR.a >= s.P.bars) { s.loopR = null; s.loopPend = null; } else if (s.loopR) s.loopR.b = Math.min(s.loopR.b, s.P.bars - 1);
    // 音の選択は、選んでいるトラックの中だけ(見ていない音が Delete で消えないように)
    if (s.dsel.tid && s.dsel.tid !== s.selId) app.clearLaneSel();
    if (s.nsel.size && !app.sel()?.notes?.some(n => s.nsel.has(n))) s.nsel.clear();
    app.fit(); app.views.arrange(); if (!s.playing) app.setPlayhead(s.cursor); app.views.bar();
  };
  app.renderBottom = () => app.views.bottom();
  app.setPlayhead = cell => {
    const ph = $('#ph'); ph.style.display = 'block'; ph.style.height = $('#tl').offsetHeight + 'px'; ph.style.left = (app.headW() + cell * app.cw()) + 'px';
    const r = $('#rph'); if (r) { r.style.display = 'block'; r.style.left = (48 + cell * s.RCW) + 'px'; }
    const time = $('#time'), beat = cell / CELLS_PER_BEAT;
    if (time) time.textContent = `${Math.floor(beat / s.P.meter) + 1}.${Math.floor(beat % s.P.meter) + 1}.${Math.floor(cell % CELLS_PER_BEAT) + 1}`;
  };
  // 再生中は、縦線を画面の同じ位置に置いたまま、トラックとピアノロールを左へ流す
  app.follow = cell => {
    const arr = $('#arr'), roll = $('#roll'), lead = 60;
    if (arr) arr.scrollLeft = Math.max(0, cell * app.cw() - lead);
    if (roll) roll.scrollLeft = Math.max(0, cell * s.RCW - lead);
  };
  // z に拡大する。x(画面の横位置)にある時刻を動かさない。inRoll = 下のエディタ側を基準にする
  app.zoomAt = (z, x = null, inRoll = false) => {
    const arr = $('#arr'), ed = $('#roll') || $('#vlane.sc');
    const ax = !inRoll && x !== null ? Math.max(0, x - arr.getBoundingClientRect().left - app.headW()) : 0, aCell = (arr.scrollLeft + ax) / app.cw();
    const ex = ed && inRoll && x !== null ? Math.max(0, x - ed.getBoundingClientRect().left - 48) : 0, eCell = ed ? (ed.scrollLeft + ex) / s.RCW : 0, top = ed ? ed.scrollTop : 0;
    s.zoom = clamp(z, .4, 4); store('zoom', s.zoom);
    app.fit(); app.setPlayhead(s.cursor);   // タイムラインの位置と幅は CSS の --cw で決まるので、描き直さない
    const left = Math.max(0, eCell * s.RCW - ex);
    if (ed) { if (ed.id === 'roll') s.rollKeep = [top, left]; app.renderBottom(); }   // 下のエディタは px で描くので作り直す
    arr.scrollLeft = Math.max(0, aCell * app.cw() - ax);
    const now = $('#roll') || $('#vlane.sc'); if (now && ed) { now.scrollTop = top; now.scrollLeft = left; }
  };
  let pinch = null;   // 描き直しは 1 画面ぶんに 1 回にまとめる
  app.pinchZoom = (factor, x, inRoll) => {
    if (!pinch) { pinch = { z: s.zoom }; requestAnimationFrame(() => { const p = pinch; pinch = null; app.zoomAt(p.z, p.x, p.inRoll); }); }
    Object.assign(pinch, { z: clamp(pinch.z * factor, .4, 4), x, inRoll });
  };
  app.setLoop = v => { s.loop = v; app.audio.loopChanged(); app.views.bar(); };
  app.setTool = v => {
    s.tool = v; store('tool', v);
    document.body.classList.toggle('tool-pencil', v === 'pencil'); app.views.bar();
  };
  app.setFs = on => { document.body.classList.toggle('fs', on); app.views.bar(); if (s.P) app.setPlayhead(s.cursor); };
  app.setShowUser = v => { s.showUserStems = v; store('showUserStems', v ? '1' : '0'); };
  app.clearLaneSel = () => { s.dsel = { tid: null, cells: new Set() }; document.querySelectorAll('.sn.sel').forEach(e => e.classList.remove('sel')); };

  /* ---------- 読み込み ---------- */
  app.loadCatalog = async () => { s.cat = await app.api('/api/catalog'); };
  app.loadStems = async () => { s.stems = (await app.api('/api/stems')).stems; };
  app.loadPresets = async () => { s.presets = (await app.api('/api/presets')).presets; app.views.bar(); };
  app.loadList = async () => { const { projects } = await app.api('/api/projects'); s.projects = [...new Set([...projects, s.P.name])]; app.views.bar(); };
  app.nextId = () => 1 + Math.max(0, ...s.P.tracks.map(t => +t.id.replace(/\D/g, '') || 0));
  app.loadProject = async name => {
    if (!(await app.flush())) { app.views.bar(); return; }   // 保存できないときは、切り替えない
    const next = await app.api('/api/project?name=' + encodeURIComponent(name));
    if (!(await app.flush())) { app.views.bar(); return; }
    s.bsel = { bars: new Set(), track: null }; s.loopR = null; s.loopPend = null; s.cursor = 0; s.nsel.clear(); app.clearLaneSel(); app.views.bar();
    s.P = next;
    s.P.markers ||= [];
    let seen = false; for (const t of s.P.tracks) { if (t.solo && seen) t.solo = false; seen = seen || t.solo; }
    s.selId = s.P.tracks[0]?.id; s.counter = app.nextId();
    app.resetHistory(); app.audio.stop(); app.render(); app.renderBottom(); app.loadList();
  };

  app.audio = createAudio(app);
  return app;
}
