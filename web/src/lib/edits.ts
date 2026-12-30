// 曲を書き換える操作(トラック・小節・プリセット)
import { SvelteSet } from 'svelte/reactivity';
import type { App } from './app.svelte';
import { CELLS_PER_BEAT, MAX_BARS, stepNotes, stepsOf } from './music';
import type { Block, Preset, Project, Stem, Track } from './types';

export function trackFromStem(app: App, st: Stem): Track {   // stem(音色の雛形)から、空のトラックを作る
  const S = app.s, id = st.kind + (app.h.counter++);
  let name = st.name; for (let k = 2; S.P.tracks.some(t => t.name === name); k++) name = st.name + ' ' + k;
  const t: Track = { id, name, kind: st.kind, mute: false, solo: false, voice: st.kind === 'fx' ? JSON.parse(JSON.stringify(st.voice)) : { pan: 0, cutoff: 100, env: 'stab', ...st.voice } };
  if (st.kind === 'fx') { t.targets = []; if (st.voice.name === 'sidechain') t.steps = '.'.repeat(app.totalCells()); }
  else if (st.kind === 'drum') t.hits = []; else t.notes = [];
  return t;
}
export function addStem(app: App, st: Stem) { const t = trackFromStem(app, st); app.s.P.tracks.push(t); app.s.selId = t.id; app.dirty(); }

export function starter(app: App) {
  const S = app.s;
  S.P = { name: 'my_song', bpm: 110, bars: 4, meter: 4, key: { root: 'c', scale: 'minor' }, prog: [], tracks: [] };
  S.P.prog = Array.from({ length: S.P.bars }, () => [S.P.key.root, S.P.key.scale] as [string, string]); S.P.markers = [];
  for (const id of ['kick', 'hat_8th', 'bass_root', 'chord_pad']) { const st = S.stems.find(x => x.id === id); if (st) S.P.tracks.push(trackFromStem(app, st)); }
  S.selId = S.P.tracks[0]?.id ?? null; app.resetHistory();
}
const cleanName = (raw: string) => raw.trim().replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40);
const nameTaken = async (app: App, name: string) => (await app.api<{ projects: string[] }>('/api/projects')).projects.some(p => p.toLowerCase() === name.toLowerCase());   // macOS は大文字小文字を区別しない
const refuse = (app: App, name: string) => app.say(`「${name}」は既にあります。別の名前にしてください`, 1);

export async function newProject(app: App, raw: string) {
  const name = cleanName(raw); if (!name || !(await app.flush())) return;
  if (await nameTaken(app, name)) return refuse(app, name);
  starter(app); app.s.P.name = name;
  app.resetHistory(); app.persist(); app.loadList();
}
export async function renameProject(app: App, raw: string) {
  const S = app.s, from = S.P.name, to = cleanName(raw);
  if (!to || to === from || !(await app.flush())) return;
  try { await app.api('/api/project/rename', { from, to }); } catch (e: any) { app.say(e.message.replace(/^\w+Error: /, ''), 1); return; }
  app.setName(to); app.loadList(); app.say(`曲名を「${to}」に変えました`);
}
export async function saveAs(app: App, raw: string) {
  const to = cleanName(raw); if (!to || !(await app.flush())) return;
  if (await nameTaken(app, to)) return refuse(app, to);
  app.setName(to); app.persist();
  if (await app.flush()) { app.loadList(); app.say(`「${to}」として保存しました`); }
}

// 末尾の小節を削除すると失うもの: 消える音 / 手前から伸びていて短くなる音 / セクション名
export function lastBarLoss(app: App) {
  const P = app.s.P, b = P.bars - 1, beat = b * P.meter, cell = b * app.cellsBar();
  let gone = 0, cut = 0;
  for (const t of P.tracks) {
    if (t.steps != null) for (const [i, l] of stepNotes(t.steps)) { if (i >= cell) gone++; else if (i + l > cell) cut++; }
    else if (t.hits) gone += t.hits.filter(x => x[0] >= beat).length;   // ドラムの長さは見た目だけなので、短くなる分は数えない
    else for (const x of t.notes || []) { if (x[0] >= beat) gone++; else if (x[0] + x[2] > beat) cut++; }
  }
  return { gone, cut, marker: (P.markers || []).find(m => m.bar === b), tempo: (P.tempo ?? []).filter(x => x[0] >= beat).length };
}

export function moveTrack(app: App, from: string | null, to: string) {
  const S = app.s; if (!from || from === to) return;
  const a = S.P.tracks.findIndex(x => x.id === from), b = S.P.tracks.findIndex(x => x.id === to); if (a < 0 || b < 0) return;
  const [t] = S.P.tracks.splice(a, 1); S.P.tracks.splice(b, 0, t!); app.dirty();
}
/* グループの順(ドラム → ベース → コード → メロディ → エフェクト)に固定し、そのなかで名前順(dir = 1 昇順 / -1 降順)。エフェクトは並び順で掛かる順番が変わる */
const GROUP_ORDER = ['drum', 'bass', 'chord', 'melody', 'fx'];
export function sortTracks(app: App, dir: 1 | -1) {
  const S = app.s, gi = (t: Track) => { const i = GROUP_ORDER.indexOf(t.kind); return i < 0 ? GROUP_ORDER.length : i; };
  const sorted = [...S.P.tracks].sort((a, b) => gi(a) - gi(b) || dir * String(a.name).localeCompare(String(b.name), 'ja', { numeric: true }));
  if (sorted.every((t, k) => t === S.P.tracks[k])) { app.say(dir > 0 ? 'すでに昇順です' : 'すでに降順です'); return; }
  const fxMoved = S.P.tracks.filter(t => t.kind === 'fx').some((t, k) => t !== sorted.filter(x => x.kind === 'fx')[k]);
  S.P.tracks = sorted; app.dirty();
  app.say(`ドラム → ベース → コード → メロディ → エフェクトの順に固定して、名前の${dir > 0 ? '昇順' : '降順'}に並べ替えました(⌘Z で戻せます)` + (fxMoved ? '。エフェクトの順番が変わったので、音が変わる場合があります' : ''), fxMoved);
}

export function fitBars(app: App, n: number) {
  const P = app.s.P, old = P.bars, cb = app.cellsBar(); P.bars = n;
  while (P.prog.length < n) P.prog.push(null);
  P.prog.length = n; P.markers = (P.markers || []).filter(m => m.bar < n);
  if (P.tempo) P.tempo = P.tempo.filter(x => x[0] < n * P.meter);
  for (const t of P.tracks) {
    if (t.steps != null) t.steps = (t.steps + '.'.repeat(Math.max(n - old, 0) * cb)).slice(0, n * cb);
    else if (t.hits) t.hits = t.hits.filter(x => x[0] < n * P.meter).map(x => [x[0], x[1], Math.min(x[2], n * P.meter - x[0])] as [number, number, number]);
    else if (t.notes) t.notes = t.notes.filter(x => x[0] < n * P.meter).map(x => [x[0], x[1], Math.min(x[2], n * P.meter - x[0]), ...x.slice(3)] as unknown as NonNullable<Track['notes']>[number]);
  }
}
export function setBars(app: App, n: number) { fitBars(app, n); app.dirty(); }

export function loopPick(app: App, b: number) {   // ⇧+クリックを 2 回: 範囲の端を 2 つ選ぶ
  const S = app.s;
  if (S.loopPend === null) { S.loopR = { a: b, b }; S.loopPend = b; } else { S.loopR = { a: Math.min(S.loopPend, b), b: Math.max(S.loopPend, b) }; S.loopPend = null; }
}
export function selectBar(app: App, b: number, add: unknown, track: string | null) {
  const S = app.s;
  S.nsel.clear(); app.clearLaneSel();   // あとから選んだものが、コピーや削除の対象
  if (add) { if (S.bsel.track !== track) S.bsel = { bars: new SvelteSet(), track }; if (S.bsel.bars.has(b)) S.bsel.bars.delete(b); else S.bsel.bars.add(b); }
  else S.bsel = { bars: new SvelteSet([b]), track };
}
export function copyBars(app: App) {
  const S = app.s, P = S.P, bars = [...S.bsel.bars].sort((a, b) => a - b); if (!bars.length) return false;
  const cb = app.cellsBar(), m = P.meter, n = bars.length, tracks: Record<string, any> = {};
  for (const t of P.tracks) {
    if (S.bsel.track !== null && t.id !== S.bsel.track) continue;
    if (t.steps != null) tracks[t.id] = { steps: bars.map(b => t.steps!.slice(b * cb, (b + 1) * cb)).join('') };
    else if (t.notes || t.hits) { const notes: any[] = []; bars.forEach((b, i) => { for (const x of (t.notes || t.hits) as any[]) if (x[0] >= b * m && x[0] < (b + 1) * m) { const st = x[0] - b * m + i * m; notes.push([st, x[1], Math.min(x[2], n * m - st), ...x.slice(3)]); } }); tracks[t.id] = { [t.notes ? 'notes' : 'hits']: notes }; }
  }
  S.clip = { n, tracks, prog: S.bsel.track === null ? bars.map(b => P.prog[b] && [...P.prog[b]]) : null };
  S.lastCopy = 'bars'; app.say(`${n} 小節をコピーしました(貼り付け先の小節を選んで ⌘V)`); return true;
}
export function pasteBars(app: App) {
  const S = app.s, P = S.P, clip = S.clip;
  if (!clip) { app.say('先に小節をコピーしてください(⌘+クリックで選択 → ⌘C)', 1); return; }
  if (!S.bsel.bars.size) { app.say('貼り付け先の小節を選んでください', 1); return; }
  const start = Math.min(...S.bsel.bars), n = clip.n, need = start + n;
  if (need > MAX_BARS) { app.say(`小節は最大 ${MAX_BARS} までです`, 1); return; }
  // 貼れる組み合わせだけを選ぶ(種類の違うトラックには貼れない)
  const fits = (t: Track | undefined, c: any) => t && c && ((t.steps != null && c.steps != null) || (t.hits && c.hits) || (t.notes && c.notes));
  const ids = Object.keys(clip.tracks), one = (id: string) => P.tracks.find(x => x.id === id);
  const pairs = ((S.bsel.track !== null
    ? [[one(S.bsel.track), clip.tracks[ids.length === 1 ? ids[0] : S.bsel.track]]]
    : ids.map(id => [one(id), clip.tracks[id]])) as [Track, any][]).filter(([t, c]) => fits(t, c));
  const prog = S.bsel.track === null ? clip.prog : null;
  if (!pairs.length && !prog) { app.say('貼り付けられる中身がありません(種類の違うトラックには貼れません)', 1); return; }
  const added = Math.max(need - P.bars, 0); if (added) fitBars(app, need);
  const cb = app.cellsBar(), m = P.meter;
  const put = (t: Track, c: any) => {
    if (t.steps != null && c.steps != null) t.steps = t.steps.slice(0, start * cb) + c.steps + t.steps.slice(need * cb);
    else if (t.hits && c.hits) t.hits = t.hits.filter(x => x[0] < start * m || x[0] >= need * m).concat(c.hits.map((x: any) => [x[0] + start * m, x[1], x[2]])).sort((a, b) => a[0] - b[0]);
    else if (t.notes && c.notes) t.notes = t.notes.filter(x => x[0] < start * m || x[0] >= need * m).concat(c.notes.map((x: any) => [x[0] + start * m, x[1], x[2], ...x.slice(3)])).sort((a, b) => a[0] - b[0]);
  };
  for (const [t, c] of pairs) put(t, c);
  if (prog) prog.forEach((c, i) => { P.prog[start + i] = c && [...c]; });
  S.bsel.bars = new SvelteSet(Array.from({ length: n }, (_, i) => start + i));
  app.dirty(); app.say(`${n} 小節を ${start + 1} 小節目に貼り付けました` + (added ? `(小節を ${added} 増やしました)` : ''));
}

export function applyPreset(app: App, pr: Preset) {
  if (!confirm(`プリセット「${pr.name}」で、いまの曲(BPM・コード進行・全トラック)を置き換えます。よろしいですか?`)) return;
  const S = app.s, keep = S.P.name;
  const next: Project = { ...JSON.parse(JSON.stringify(pr.project)), name: keep }; next.markers ||= [];
  S.P = next; S.selId = S.P.tracks[0]?.id ?? null; app.h.counter = app.nextId();
  app.audio.stop(); app.dirty(); app.say(`プリセット「${pr.name}」を読み込みました`);
}
export async function savePreset(app: App) {
  const name = (prompt('プリセット名(いまの曲を、トラックの音色・パターン・コード進行ごと保存します)', app.s.P.name) || '').trim();
  if (!name) return;
  const preset = { name, project: app.s.P };
  try {
    try { await app.api('/api/preset', { preset }); } catch (e: any) { if (!/登録済み/.test(e.message) || !confirm(e.message.replace(/。.*/, '') + '。上書きしますか?')) throw e; await app.api('/api/preset', { preset, overwrite: true }); }
    await app.loadPresets(); app.say(`プリセット「${name}」を保存しました(presets/)`);
  } catch (e: any) { app.say(e.message, 1); }
}

export function toStart(app: App) {
  const S = app.s;
  S.cursor = S.loopR ? S.loopR.a * app.cellsBar() : 0;
  if (S.playing) app.audio.seek(S.cursor); else { app.setPlayhead(S.cursor); app.follow(S.cursor); }
}

/* ドラム(hits [拍, ベロシティ, 長さ(拍)])とサイドチェイン(steps)を、[マス, 長さ(マス), ベロシティ or 'X'] でそろえて扱う */
export const blocksOf = (t: Track): Block[] => t.kind === 'drum' ? t.hits!.map(x => [Math.round(x[0] * CELLS_PER_BEAT), Math.max(1, Math.round(x[2] * CELLS_PER_BEAT)), x[1]]) : stepNotes(t.steps!);
export function setBlocks(app: App, t: Track, notes: Block[]) {
  notes.sort((a, b) => a[0] - b[0]);
  if (t.kind === 'drum') t.hits = notes.map(([i, l, v]) => [i / CELLS_PER_BEAT, v as number, l / CELLS_PER_BEAT]); else t.steps = stepsOf(notes, app.totalCells());
}
// ドラム・サイドチェインの選んだ音を、すぐ後ろに複製する。範囲の長さは拍に切り上げる。音がある場所には置かない
export function duplicateBlocks(app: App) {
  const S = app.s, P = S.P, t = P.tracks.find(x => x.id === S.dsel.tid); if (!t) return false;
  const group = blocksOf(t).filter(n => S.dsel.cells.has(n[0])); if (!group.length) return false;
  const first = Math.min(...group.map(n => n[0])), last = Math.max(...group.map(n => n[0] + n[1]));
  const span = Math.ceil((last - first) / CELLS_PER_BEAT) * CELLS_PER_BEAT, need = Math.ceil((last + span) / app.cellsBar());
  if (need > MAX_BARS) { app.say(`小節は最大 ${MAX_BARS} までです`, 1); return true; }
  const add = group.map(n => [n[0] + span, n[1], n[2]] as Block);
  if (need > P.bars) fitBars(app, need);
  const notes = blocksOf(t), free = add.filter(n => notes.every(o => n[0] + n[1] <= o[0] || o[0] + o[1] <= n[0]));
  if (!free.length) { app.say('複製先に音があります', 1); return true; }
  setBlocks(app, t, [...notes, ...free]); S.dsel = { tid: t.id, cells: new SvelteSet(free.map(n => n[0])) };
  app.dirty();
  return true;
}
// group を start の位置から d マスずらせるか(曲の中に収まり、ほかの音と重ならない)
export const canShift = (app: App, notes: Block[], group: Block[], start: Map<Block, number>, d: number) => group.every(n => { const a = start.get(n)! + d; return a >= 0 && a + n[1] <= app.totalCells() && notes.every(o => group.includes(o) || a + n[1] <= o[0] || o[0] + o[1] <= a); });
