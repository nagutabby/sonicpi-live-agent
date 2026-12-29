/* ピアノロールのキー操作: ⌘A 全選択 / Delete 削除 / 矢印 移動 / ⌘D 複製 / ⌘C ⌘V コピー・貼り付け(再生位置へ) */
import { SvelteSet } from 'svelte/reactivity';
import type { App } from './app.svelte';
import { qs } from './dom';
import { CELLS_PER_BEAT, HI, LO, MAX_BARS, midi, noteName } from './music';
import type { Note } from './types';

export const sameSpot = (o: Note, beat: number, m: number) => Math.abs(o[0] - beat) < 1e-6 && midi(o[1]) === m;   // 同じ開始位置・同じ高さ(重なると見えず、音は 2 倍)

export function rollKeys(app: App, e: KeyboardEvent) {
  const S = app.s, R = S.curRoll;
  if (!R || S.tab !== 'edit' || app.sel() !== R.t || !qs('#roll')) return false;
  const t = R.t, mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase(), total = S.P.bars * S.P.meter;
  const notes = t.notes!;
  const done = () => { e.preventDefault(); return true; };
  if (mod && key === 'a') { S.nsel = new SvelteSet(notes); return done(); }
  // 貼り付け・複製は、音がある場所(同じ開始位置と高さ)には置かない
  const put = (add: Note[]) => {
    const free = add.filter(n => !t.notes!.some(o => sameSpot(o, n[0], midi(n[1]))));
    if (!free.length) { app.say('同じ場所に音があるので、置きませんでした'); return 0; }
    t.notes!.push(...free);
    S.nsel = new SvelteSet(t.notes!.slice(-free.length));   // 置いたあとの音(状態として追跡される方)を選ぶ
    t.notes!.sort((a, b) => a[0] - b[0]); app.dirty(); return free.length;
  };
  const picked = notes.filter(n => S.nsel.has(n));
  if (mod && key === 'v' && S.lastCopy === 'notes' && S.noteClip) {
    const base = S.cursor / CELLS_PER_BEAT, end = base + Math.max(...S.noteClip.map(n => n[0] + n[2]));
    if (!R.ensureBars(end)) { app.say(`小節は最大 ${MAX_BARS} までです`, 1); return done(); }
    const add = S.noteClip.map(n => [base + n[0], n[1], Math.min(n[2], S.P.bars * S.P.meter - base - n[0]), ...n.slice(3)] as unknown as Note).filter(n => n[2] >= .25);
    const count = put(add); if (count) app.say(`${count} 個の音を貼り付けました`); return done();
  }
  if (!picked.length) return false;
  if (key === 'delete' || key === 'backspace') { t.notes = t.notes!.filter(n => !S.nsel.has(n)); S.nsel.clear(); app.dirty(); return done(); }
  if (mod && key === 'c') { const b0 = Math.min(...picked.map(n => n[0])); S.noteClip = picked.map(n => [n[0] - b0, n[1], n[2], ...n.slice(3)] as unknown as Note); S.lastCopy = 'notes'; app.say(`${picked.length} 個の音をコピーしました(再生位置へ ⌘V)`); return done(); }
  if (mod && key === 'd') {
    const b0 = Math.min(...picked.map(n => n[0])), b1 = Math.max(...picked.map(n => n[0] + n[2])), span = b1 - b0;
    if (!R.ensureBars(b1 + span)) { app.say(`小節は最大 ${MAX_BARS} までです`, 1); return done(); }
    const add = picked.map(n => [n[0] + span, n[1], Math.min(n[2], S.P.bars * S.P.meter - n[0] - span), ...n.slice(3)] as unknown as Note).filter(n => n[2] >= .25);
    put(add); return done();
  }
  const step = S.snapC / CELLS_PER_BEAT;
  const dir = ({ arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, e.shiftKey ? 12 : 1], arrowdown: [0, e.shiftKey ? -12 : -1] } as Record<string, [number, number]>)[key];
  if (dir && !mod) {
    const others = notes.filter(n => !S.nsel.has(n));
    const inside = (k: number) => picked.every(n => n[0] + k * dir[0] >= 0 && n[0] + n[2] + k * dir[0] <= total && midi(n[1]) + k * dir[1] >= LO && midi(n[1]) + k * dir[1] <= HI);
    const clash = (k: number) => picked.some(n => others.some(o => sameSpot(o, n[0] + k * dir[0], midi(n[1]) + k * dir[1])));
    let k = 1; while (inside(k) && clash(k)) k++;   // 音がある場所は飛び越える
    if (!inside(k)) return done();
    for (const n of picked) { n[0] += k * dir[0]; n[1] = noteName(midi(n[1]) + k * dir[1]); }
    app.dirty(); if (dir[1]) app.audio.blip(midi(picked[0]![1]), t); return done();
  }
  return false;
}
