// メロディ採掘: 乱数で素材を作り(広げる)、1〜2 小節を拾い(絞る)、繰り返して置く(並べる)
import { SvelteSet } from 'svelte/reactivity';
import type { App } from './app.svelte';
import { clamp } from './dom';
import { SCALES, midi, noteName, quantVel } from './music';
import type { Chord, Fragment, Note, Track } from './types';

export const MATERIAL_BARS = 16;
export const HISTORY = 30;        // 戻れる素材の数
export const SHELF_MAX = 32;      // daw_codegen.MAX_SHELF と同じ
export const TAIL_BEATS = 2;      // 4 回目の最後で差し替える長さ
const VEL = 60;
export type Scale = 'key' | 'penta' | 'chord';
export const RANGE: Record<string, [number, number]> = { bass: [36, 55], chord: [55, 74], melody: [60, 81] };   // 拾う先ごとの最初の音域(MIDI)
const PENTA = { major: [0, 2, 4, 7, 9], minor: [0, 3, 5, 7, 10] };

export interface Rules { scale: Scale; lo: number; hi: number; density: number; leap: number }
export interface MineState extends Rules {
  song: string;
  tid: string | null;              // 拾う先のトラック
  history: Note[][];               // 引いた素材(音の位置は素材の頭からの拍)
  at: number;                      // 見ている素材(-1 = まだ引いていない)
  start: number | null;            // 枠の始まり(素材の小節)
  len: 1 | 2;                      // 枠の長さ(小節)
  backing: boolean;                // 試聴で、曲のドラムとベースも鳴らす
  playing: string | null;          // 試聴中のもの('window' か '棚:番号')
  lap: number;                     // 試聴が何周したか
  events: PreviewEvent[];          // 試聴で鳴らしている音
  tail: string;                    // 4 回目の末尾: 'same' | 'rest' | 棚の番号
  placed: { tid: string; a: number; b: number } | null;   // 最後に置いた範囲(拍)
}
export interface PreviewEvent { beat: number; tid: string; midi?: number; len: number; vel: number }

export const pitched = (t: Track) => t.kind !== 'drum' && t.kind !== 'fx';
export const target = (app: App) => app.s.P.tracks.find(t => t.id === app.s.mine?.tid && pitched(t));
export const material = (app: App): Note[] => app.s.mine?.history[app.s.mine.at] ?? [];
/** 素材の 1 小節目にあたる曲の小節 = 再生位置。引く・試聴・置くは、ここを基準にする(置きたいセクションの上で掘る) */
export const originBar = (app: App) => Math.floor(app.s.cursor / app.cellsBar());
const chordAt = (app: App, bar: number): Chord | null => app.s.P.prog[(originBar(app) + bar) % app.s.P.bars] ?? null;
const chordPcs = (app: App, c: Chord) => app.s.cat.chords[c[1]]!.map(i => (app.roots().indexOf(c[0]) + i) % 12);

/* ---------- 曲ごとの状態(素材の履歴は、画面を読み直しても残す) ---------- */
const storeKey = (song: string) => 'mine:' + song;
export function saveState(app: App) {
  const m = app.s.mine; if (!m) return;
  const { tid, scale, lo, hi, density, leap, history, at, len, backing } = m;
  try { localStorage.setItem(storeKey(m.song), JSON.stringify({ tid, scale, lo, hi, density, leap, history, at, len, backing })); } catch { /* 保存できなくても動く */ }
}
export function setTarget(app: App, tid: string) {
  const m = app.s.mine!, t = app.s.P.tracks.find(x => x.id === tid); if (!t) return;
  m.tid = tid; [m.lo, m.hi] = RANGE[t.kind]!; saveState(app);
}
export function ensureState(app: App) {
  const s = app.s;
  if (s.mine?.song !== s.P.name) {
    app.audio.previewStop();
    let saved: Partial<MineState> = {};
    try { saved = JSON.parse(localStorage.getItem(storeKey(s.P.name)) || '{}'); } catch { /* 壊れていたら最初から */ }
    s.mine = { song: s.P.name, tid: null, scale: 'key', lo: 60, hi: 81, density: 2, leap: 2, history: [], at: -1, start: null, len: 2, backing: true, playing: null, lap: 0, events: [], tail: 'same', placed: null, ...saved };
  }
  if (!target(app)) {
    const sel = app.sel(), first = sel && pitched(sel) ? sel : s.P.tracks.find(pitched);
    if (first) setTarget(app, first.id);
  }
}

/* ---------- 広げる ---------- */
export function generate(app: App, rules: Rules, rnd: () => number = Math.random): Note[] {
  const P = app.s.P, rootPc = app.roots().indexOf(P.key.root), total = MATERIAL_BARS * P.meter;
  const lo = Math.min(rules.lo, rules.hi), hi = Math.max(rules.lo, rules.hi);
  const poolOf = (bar: number) => {
    const c = chordAt(app, bar);
    const pcs = rules.scale === 'chord' && c ? chordPcs(app, c) : (rules.scale === 'penta' ? PENTA[P.key.scale] : SCALES[P.key.scale]!).map(i => (rootPc + i) % 12);
    const out: number[] = [];
    for (let x = lo; x <= hi; x++) if (pcs.includes(x % 12)) out.push(x);
    return out;
  };
  // リズム: 8 分(多いときは 16 分)の格子ごとに、鳴らすかを決める。拍の頭は少し鳴りやすい
  const step = rules.density >= 3 ? .25 : .5, p = [.35, .6, .55][rules.density - 1]!;
  const onsets: number[] = [];
  for (let b = 0; b < total; b += step) if (rnd() < p + (b % 1 === 0 ? .15 : -.05)) onsets.push(b);
  // 音程: 前の音から、音階の上を何段か動く
  const max = [1, 3, 7][rules.leap - 1]!;
  let prev = lo + rnd() * (hi - lo);
  const out: Note[] = [];
  onsets.forEach((b, k) => {
    const pool = poolOf(Math.floor(b / P.meter)); if (!pool.length) return;
    const near = pool.reduce((best, x, i) => Math.abs(x - prev) < Math.abs(pool[best]! - prev) ? i : best, 0);
    let i = near + Math.floor(rnd() * (2 * max + 1)) - max;
    if (i < 0) i = -i; else if (i > pool.length - 1) i = 2 * (pool.length - 1) - i;   // 音域の端で折り返す
    prev = pool[clamp(i, 0, pool.length - 1)]!;
    out.push([b, noteName(prev), Math.min((onsets[k + 1] ?? total) - b, 1.5), VEL]);
  });
  return out;
}
export function draw(app: App) {
  const m = app.s.mine!;
  m.history = [...m.history.slice(-(HISTORY - 1)), generate(app, m)]; m.at = m.history.length - 1;
  saveState(app);
}

/* ---------- 絞る ---------- */
export function fragment(app: App, start: number, bars: 1 | 2): Note[] {
  const meter = app.s.P.meter, a = start * meter, b = (start + bars) * meter;
  return material(app).filter(n => n[0] >= a && n[0] < b).map(n => [n[0] - a, n[1], Math.min(n[2], b - n[0]), n[3]]);
}
export function pick(app: App) {
  const m = app.s.mine!, P = app.s.P;
  if (m.start === null) return;
  const notes = fragment(app, m.start, m.len), shelf = P.shelf ?? [];
  if (!notes.length) { app.say('この枠には音がありません', 1); return; }
  if (shelf.length >= SHELF_MAX) { app.say(`棚がいっぱいです(${SHELF_MAX} 個まで)。要らない断片を消してください`, 1); return; }
  const n = Math.max(0, ...shelf.map(f => +f.name.replace(/\D/g, '') || 0)) + 1;
  P.shelf = [...shelf, { name: `断片${n}`, from: m.start, bars: m.len, notes }];
  app.dirty();
}
export function dropFragment(app: App, i: number) {
  const m = app.s.mine!, P = app.s.P;
  app.audio.previewStop();
  P.shelf = P.shelf!.filter((_, k) => k !== i); m.tail = m.tail === 'rest' ? 'rest' : 'same';
  app.dirty();
}

/* ---------- 試聴(ブラウザの簡易音。Sonic Pi には何も送らない) ---------- */
export function previewEvents(app: App, notes: Note[], from: number, bars: number): PreviewEvent[] {
  const P = app.s.P, m = app.s.mine!, meter = P.meter, t = target(app);
  const out: PreviewEvent[] = t ? notes.map(n => ({ beat: n[0], tid: t.id, midi: midi(n[1]), len: n[2], vel: n[3] })) : [];
  if (m.backing) {
    for (let k = 0; k < bars; k++) {
      const a = ((from + k) % P.bars) * meter, at = (beat: number) => beat - a + k * meter, inBar = (x: unknown[]) => (x[0] as number) >= a && (x[0] as number) < a + meter;
      for (const x of P.tracks) {
        if (x.id === m.tid || x.mute) continue;
        if (x.kind === 'drum') for (const h of x.hits!.filter(inBar)) out.push({ beat: at(h[0]), tid: x.id, len: h[2], vel: h[1] });
        if (x.kind === 'bass') for (const n of x.notes!.filter(inBar)) out.push({ beat: at(n[0]), tid: x.id, midi: midi(n[1]), len: n[2], vel: n[3] });
      }
    }
  }
  return out.sort((a, b) => a.beat - b.beat);
}
/** key = 'window'(素材の枠)か '棚:番号'。もう一度呼ぶと止める */
export function audition(app: App, key: string) {
  const m = app.s.mine!;
  if (m.playing === key) { app.audio.previewStop(); return; }
  if (app.s.playing) { app.say('▶ の再生中は試聴できません。■ で止めてください', 1); return; }
  const source = () => {
    const f = key === 'window' ? null : app.s.P.shelf![+key.split(':')[1]!]!;
    const start = f ? 0 : m.start!, bars = f ? f.bars : m.len;
    m.events = previewEvents(app, f ? f.notes : fragment(app, start, bars as 1 | 2), originBar(app) + start, bars);
    return { events: m.events, beats: bars * app.s.P.meter };
  };
  app.audio.preview(source, lap => { m.lap = lap; }, () => { m.playing = null; m.events = []; });
  m.playing = key; m.lap = 0;
}
/** 枠や土台を変えたら、試聴中の音も切り替える */
export function refreshAudition(app: App) {
  const key = app.s.mine!.playing;
  if (key !== 'window') return;
  app.audio.previewStop(); audition(app, key);
}

/* ---------- 並べる ---------- */
/** 断片を 4 回繰り返した音(位置は base からの拍)。末尾は、そのまま・休符・別の断片の末尾 */
export function arrange(f: Fragment, meter: number, tail: string, other?: Fragment): Note[] {
  const L = f.bars * meter, cut = 4 * L - TAIL_BEATS;
  let out: Note[] = [0, 1, 2, 3].flatMap(r => f.notes.map(n => [n[0] + r * L, n[1], n[2], n[3]] as Note));
  if (tail !== 'same') {
    out = out.filter(n => n[0] < cut).map(n => [n[0], n[1], Math.min(n[2], cut - n[0]), n[3]] as Note);
    if (other) {
      const from = other.bars * meter - TAIL_BEATS;
      out.push(...other.notes.filter(n => n[0] >= from).map(n => [n[0] - from + cut, n[1], n[2], n[3]] as Note));
    }
  }
  return out;
}
export function place(app: App, i: number) {
  const s = app.s, P = s.P, m = s.mine!, t = target(app), f = P.shelf?.[i];
  if (!t || !f) return;
  const meter = P.meter, total = P.bars * meter, base = originBar(app) * meter;
  const all = arrange(f, meter, m.tail, m.tail === 'same' || m.tail === 'rest' ? undefined : P.shelf![+m.tail]).map(n => [n[0] + base, n[1], n[2], n[3]] as Note);
  const end = Math.min(base + 4 * f.bars * meter, total);
  const add = all.filter(n => n[0] < total).map(n => [n[0], n[1], Math.min(n[2], total - n[0]), n[3]] as Note);
  const hit = t.notes!.filter(n => n[0] < end && n[0] + n[2] > base);
  if (hit.length && !confirm(`「${t.name}」の ${base / meter + 1}〜${Math.ceil(end / meter)} 小節目にある ${hit.length} 音を置き換えます。よろしいですか?`)) return;
  const keep = t.notes!.filter(n => n[0] < base || n[0] >= end);
  for (const n of keep) if (n[0] < base) n[2] = Math.min(n[2], base - n[0]);   // 範囲の手前から伸びる音は、範囲の頭で切る
  t.notes = [...keep, ...add].sort((a, b) => a[0] - b[0]);
  s.selId = t.id; s.nsel = new SvelteSet(t.notes.filter(n => n[0] >= base && n[0] < end));
  m.placed = { tid: t.id, a: base, b: end };
  app.dirty();
  if (add.length < all.length) app.say(`曲の終わりを超える ${all.length - add.length} 音は書き込みませんでした(小節を増やすと置けます)`, 1);
}

/* ---------- ぶつかる音 ---------- */
export function isClash(app: App, t: Track, n: Note): boolean {
  const p = app.s.mine?.placed, meter = app.s.P.meter;
  if (!p || p.tid !== t.id || n[0] < p.a || n[0] >= p.b) return false;
  const beat = n[0] % meter, c = app.s.P.prog[Math.floor(n[0] / meter)];
  return !!c && (beat === 0 || beat === Math.floor(meter / 2)) && !chordPcs(app, c).includes(midi(n[1]) % 12);
}
export const clashes = (app: App): Note[] => {
  const t = app.s.P.tracks.find(x => x.id === app.s.mine?.placed?.tid);
  return t?.notes?.filter(n => isClash(app, t, n)) ?? [];
};
const nearest = (m: number, pcs: number[]) => [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6].map(d => m + d).find(x => pcs.includes(((x % 12) + 12) % 12)) ?? m;
export function snapClashes(app: App) {
  for (const n of clashes(app)) n[1] = noteName(nearest(midi(n[1]), chordPcs(app, app.s.P.prog[Math.floor(n[0] / app.s.P.meter)]!)));
  app.dirty();
}

/* ---------- 仕上げ(選んだ音にだけ使う) ---------- */
export const selected = (app: App): Note[] => app.sel()?.notes?.filter(n => app.s.nsel.has(n)) ?? [];
const onBeat = (n: Note) => n[0] % 1 === 0;
/** 拍の頭でない音を 1 つおきに消して、間を作る */
export function thin(app: App) {
  const t = app.sel()!, off = selected(app).filter(n => !onBeat(n)).sort((a, b) => a[0] - b[0]);
  if (!off.length) { app.say('拍の頭でない音がないので、間引きません'); return; }
  const gone = off.filter((_, i) => i % 2 === 0);
  t.notes = t.notes!.filter(n => !gone.includes(n));
  for (const n of gone) app.s.nsel.delete(n);
  app.dirty();
}
export function accent(app: App) {
  for (const n of selected(app)) if (onBeat(n)) n[3] = quantVel(n[3] + 20);
  app.dirty();
}
/** 最後の音を、その小節のコード(なければキーの主和音)の根音・3度・5度に寄せる */
export function resolveEnding(app: App) {
  const P = app.s.P, notes = selected(app); if (!notes.length) return;
  const last = notes.reduce((a, b) => b[0] > a[0] || (b[0] === a[0] && midi(b[1]) > midi(a[1])) ? b : a);
  const chord = P.prog[Math.floor(last[0] / P.meter)] ?? [P.key.root, P.key.scale];
  last[1] = noteName(nearest(midi(last[1]), chordPcs(app, chord).slice(0, 3)));
  app.dirty();
}
