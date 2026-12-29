// アプリの共有状態と、部品から呼ぶ基本の操作(保存・元に戻す・読み込み・拡大・再生位置)。部品はこの app だけを通して状態を変える。
// 状態(s)は runes なので、書き換えれば画面は自動で変わる。曲を変えたら dirty() を呼ぶ(元に戻す・自動保存のため)。
import { flushSync } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import { createAudio, type Audio } from './audio';
import { qs, clamp } from './dom';
import { CELLS_PER_BEAT } from './music';
import type { MineState } from './mine';
import type { Catalog, Note, Preset, Project, Stem, Track } from './types';

const stored = (key: string, fallback: string) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const store = (key: string, v: unknown) => { try { localStorage.setItem(key, String(v)); } catch { /* 保存できなくても動く */ } };

export interface RollHandle { t: Track; ensureBars(end: number): boolean }
export interface Clip { n: number; tracks: Record<string, { steps?: string; notes?: any[]; hits?: any[] }>; prog: Project['prog'] | null }

export function createApp() {
  const s = $state({
    P: null as unknown as Project,   // 読み込むまでは null。部品は、読み込んでから置く
    selId: null as string | null, tab: 'edit', tool: (stored('tool', '') === 'pencil' ? 'pencil' : 'select') as 'pencil' | 'select',
    cat: null as unknown as Catalog, stems: [] as Stem[], presets: [] as Preset[], projects: [] as string[],
    zoom: clamp(+stored('zoom', '') || 1, .4, 4), snapC: 1, cursor: 0, loop: true, loopR: null as { a: number; b: number } | null, loopPend: null as number | null, dragTid: null as string | null,
    dsel: { tid: null as string | null, cells: new SvelteSet<number>() },   // 選択中のドラム・サイドチェインの音(開始マス)
    nsel: new SvelteSet<Note>(),                                            // 選択中のピアノロールの音
    bsel: { bars: new SvelteSet<number>(), track: null as string | null },   // 選択中の小節
    clip: null as Clip | null, noteClip: null as Note[] | null, lastCopy: 'bars', lastVel: 60, lastLen: 4,
    RCW: 24, curRoll: null as RollHandle | null,
    hist: [] as string[], future: [] as string[],   // 元に戻す・やり直す(曲の JSON)
    playing: false, waiting: false,
    mine: null as MineState | null,   // メロディ採掘(lib/mine.ts)
    fs: false, menu: false, msg: { text: '', warn: false },
    stemQ: '', stemK: '', showUserStems: stored('showUserStems', '') === '1',
  });
  // 画面に出ない作業用の値
  const h = { snap: null as string | null, gesture: 0, histGesture: null as number | null, counter: 1, knownVersion: null as string | null, pendingSave: false, saveT: null as ReturnType<typeof setTimeout> | null };
  const keys: { lanes?: (e: any) => boolean; roll?: (e: any) => boolean } = {};

  const cellsBar = () => CELLS_PER_BEAT * s.P.meter;
  const totalCells = () => s.P.bars * cellsBar();
  const sel = () => s.P?.tracks.find(t => t.id === s.selId);
  const roots = () => s.cat.roots;

  const api = async <T = any>(path: string, body?: unknown): Promise<T> => {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status);
    if (body && j.version) h.knownVersion = j.version;   // 自分の書き込みでは、ホットリロードしない
    return j;
  };
  const say = (text: string, warn?: unknown) => { s.msg = { text: text || '', warn: !!warn }; };

  /* ---------- 保存と、元に戻す ---------- */
  let saving = Promise.resolve(true);
  const save = () => {   // 順番に送る。送る中身は、呼んだ時点の曲
    h.saveT = null; const body = { project: JSON.parse(JSON.stringify(s.P)) };
    return saving = saving.then(async () => { try { await api('/api/project', body); if (!h.saveT) h.pendingSave = false; say(''); return true; } catch (e: any) { say(e.message, 1); return false; } });
  };
  const persist = () => { h.pendingSave = true; clearTimeout(h.saveT ?? undefined); say('編集中…'); h.saveT = setTimeout(save, 700); };
  // 保存待ちを、いますぐ送る。曲を切り替える・名前を変える前に呼ぶ(失敗したら false)
  const flush = () => { if (!h.pendingSave) return Promise.resolve(true); clearTimeout(h.saveT ?? undefined); return save(); };
  // 曲名は元に戻す対象にしない(戻すと、古い名前のファイルがまた作られる)
  const setName = (name: string) => {
    const set = (json: string) => JSON.stringify({ ...JSON.parse(json), name });
    s.P.name = name; s.hist = s.hist.map(set); s.future = s.future.map(set); if (h.snap !== null) h.snap = set(h.snap);
  };
  const resetHistory = () => { s.hist = []; s.future = []; h.snap = JSON.stringify(s.P); h.histGesture = null; };
  const dirty = () => {   // 元に戻す単位は、1 回の操作(押してから離すまで・キー 1 回・続けたスクロール)
    const next = JSON.stringify(s.P);
    if (next === h.snap) return;   // 何も変わっていない
    if (h.snap !== null && h.gesture !== h.histGesture) { s.hist.push(h.snap); if (s.hist.length > 100) s.hist.shift(); s.future = []; }
    h.histGesture = h.gesture; h.snap = next;
    if (s.hist[s.hist.length - 1] === next) { s.hist.pop(); h.histGesture = null; }   // 1 回の操作の中で元に戻った
    persist();
  };
  {   // 操作の区切りを数える
    let lastWheel = 0;
    const next = () => { h.gesture++; lastWheel = 0; };
    addEventListener('pointerdown', next, true);
    addEventListener('keydown', e => { if (!e.repeat && !['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) next(); }, true);
    addEventListener('wheel', () => { const now = Date.now(); if (now - lastWheel > 500) h.gesture++; lastWheel = now; }, true);
  }
  const clearLaneSel = () => { s.dsel = { tid: null, cells: new SvelteSet() }; };
  const restore = (json: string, msg: string): void => {
    s.P = JSON.parse(json); h.snap = json; h.histGesture = null; s.nsel.clear(); clearLaneSel();
    if (!sel()) s.selId = s.P.tracks[0]?.id ?? null;
    app.audio.stop(); persist(); say(msg);
  };
  const undo = () => { if (!s.hist.length) { say('これ以上元に戻せません', 1); return; } s.future.push(JSON.stringify(s.P)); restore(s.hist.pop()!, '元に戻しました'); };
  const redo = () => { if (!s.future.length) { say('やり直せる操作がありません', 1); return; } s.hist.push(JSON.stringify(s.P)); restore(s.future.pop()!, 'やり直しました'); };

  /* ---------- 表示(px で決まるもの) ---------- */
  const cssVar = (name: string) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  const headW = () => cssVar('--hw');
  const cw = () => cssVar('--cw');
  const fit = () => {   // 1 マスの幅(--cw)は整数 px: 小数だと、コード進行とレーンの縦線がずれる
    const root = document.documentElement.style, w = qs('#arr')!.clientWidth - headW() - 20, base = clamp(Math.floor(w / totalCells()), 12, 30);
    root.setProperty('--cw', Math.round(clamp(base * s.zoom, 4, 90)) + 'px'); root.setProperty('--cb', String(cellsBar())); root.setProperty('--tc', String(totalCells()));
    s.RCW = clamp(Math.round(24 * s.zoom), 8, 96);
  };
  const setPlayhead = (cell: number) => {
    const ph = qs('#ph')!; ph.style.display = 'block'; ph.style.height = qs('#tl')!.offsetHeight + 'px'; ph.style.left = (headW() + cell * cw()) + 'px';
    const r = qs('#rph'); if (r) { r.style.display = 'block'; r.style.left = (48 + cell * s.RCW) + 'px'; }
    const time = qs('#time'), beat = cell / CELLS_PER_BEAT;
    if (time) time.textContent = `${Math.floor(beat / s.P.meter) + 1}.${Math.floor(beat % s.P.meter) + 1}.${Math.floor(cell % CELLS_PER_BEAT) + 1}`;
  };
  // 再生中は、縦線を画面の同じ位置に置いたまま、トラックとピアノロールを左へ流す
  const follow = (cell: number) => {
    const arr = qs('#arr'), roll = qs('#roll'), lead = 60;
    if (arr) arr.scrollLeft = Math.max(0, cell * cw() - lead);
    if (roll) roll.scrollLeft = Math.max(0, cell * s.RCW - lead);
  };
  // z に拡大する。x(画面の横位置)にある時刻を動かさない。inRoll = 下のエディタ側を基準にする
  const zoomAt = (z: number, x: number | null = null, inRoll = false) => {
    const arr = qs('#arr')!, ed = qs('#roll') || qs('#vlane.sc');
    const ax = !inRoll && x !== null ? Math.max(0, x - arr.getBoundingClientRect().left - headW()) : 0, aCell = (arr.scrollLeft + ax) / cw();
    const ex = ed && inRoll && x !== null ? Math.max(0, x - ed.getBoundingClientRect().left - 48) : 0, eCell = ed ? (ed.scrollLeft + ex) / s.RCW : 0, top = ed ? ed.scrollTop : 0;
    s.zoom = clamp(z, .4, 4); store('zoom', s.zoom);
    fit(); flushSync(); setPlayhead(s.cursor);
    arr.scrollLeft = Math.max(0, aCell * cw() - ax);
    if (ed) { ed.scrollTop = top; ed.scrollLeft = Math.max(0, eCell * s.RCW - ex); }
  };
  let pinch: { z: number; x?: number; inRoll?: boolean } | null = null;   // 拡大は 1 画面ぶんに 1 回にまとめる
  const pinchZoom = (factor: number, x: number, inRoll: boolean) => {
    if (!pinch) { pinch = { z: s.zoom }; requestAnimationFrame(() => { const p = pinch!; pinch = null; zoomAt(p.z, p.x, p.inRoll); }); }
    Object.assign(pinch, { z: clamp(pinch.z * factor, .4, 4), x, inRoll });
  };
  const setLoop = (v: boolean): void => { s.loop = v; app.audio.loopChanged(); };
  const setTool = (v: 'pencil' | 'select') => { s.tool = v; store('tool', v); document.body.classList.toggle('tool-pencil', v === 'pencil'); };
  const setFs = (on: boolean) => { s.fs = on; document.body.classList.toggle('fs', on); if (s.P) setPlayhead(s.cursor); };
  const setShowUser = (v: boolean) => { s.showUserStems = v; store('showUserStems', v ? '1' : '0'); };

  /* ---------- 読み込み ---------- */
  const loadCatalog = async () => { s.cat = await api('/api/catalog'); };
  const loadStems = async () => { s.stems = (await api('/api/stems')).stems; };
  const loadPresets = async () => { s.presets = (await api('/api/presets')).presets; };
  const loadList = async () => { const { projects } = await api('/api/projects'); s.projects = [...new Set<string>([...projects, s.P.name])]; };
  const nextId = () => 1 + Math.max(0, ...s.P.tracks.map(t => +t.id.replace(/\D/g, '') || 0));
  const loadProject = async (name: string): Promise<void> => {
    const keep = () => { const el = qs<HTMLSelectElement>('#proj'); if (el && s.P) el.value = s.P.name; };   // 切り替えないときは、曲の欄を戻す
    if (!(await flush())) { keep(); return; }   // 保存できないときは、切り替えない
    const next = await api<Project>('/api/project?name=' + encodeURIComponent(name));
    if (!(await flush())) { keep(); return; }
    s.bsel = { bars: new SvelteSet(), track: null }; s.loopR = null; s.loopPend = null; s.cursor = 0; s.nsel.clear(); clearLaneSel();
    next.markers ||= [];
    let seen = false; for (const t of next.tracks) { if (t.solo && seen) t.solo = false; seen = seen || !!t.solo; }
    s.P = next;
    s.selId = s.P.tracks[0]?.id ?? null; h.counter = nextId();
    resetHistory(); app.audio.stop(); loadList();
  };

  const app = {
    s, h, keys, cellsBar, totalCells, sel, roots, api, say,
    persist, flush, setName, resetHistory, dirty, undo, redo,
    headW, cw, fit, setPlayhead, follow, zoomAt, pinchZoom, setLoop, setTool, setFs, setShowUser, clearLaneSel,
    loadCatalog, loadStems, loadPresets, loadList, nextId, loadProject,
    audio: null as unknown as Audio,
  };
  app.audio = createAudio(app);
  return app;
}
export type App = ReturnType<typeof createApp>;
