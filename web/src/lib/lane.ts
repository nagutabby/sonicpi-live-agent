/* ドラム・サイドチェインの音のキー操作: ⌘A 全選択 / Delete 削除 / ←→ 移動 */
import { SvelteSet } from 'svelte/reactivity';
import type { App } from './app.svelte';
import { blocksOf, canShift, duplicateBlocks, setBlocks } from './edits';

export function laneKeys(app: App, e: KeyboardEvent) {
  const S = app.s, mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase(), cur = app.sel();
  const done = () => { e.preventDefault(); return true; };
  if (mod && key === 'a' && cur && (cur.steps != null || cur.hits)) { S.nsel.clear(); S.dsel = { tid: cur.id, cells: new SvelteSet(blocksOf(cur).map(n => n[0])) }; return done(); }
  if (mod && key === 'd') return duplicateBlocks(app) ? done() : false;
  const t = S.P.tracks.find(x => x.id === S.dsel.tid);
  if (!t || mod) return false;
  const notes = blocksOf(t), group = notes.filter(n => S.dsel.cells.has(n[0]));
  if (!group.length) return false;
  if (key === 'delete' || key === 'backspace') { setBlocks(app, t, notes.filter(n => !group.includes(n))); app.clearLaneSel(); app.dirty(); return done(); }
  if (key === 'arrowleft' || key === 'arrowright') {
    const d = key === 'arrowleft' ? -S.snapC : S.snapC, start = new Map(group.map(n => [n, n[0]]));
    if (canShift(app, notes, group, start, d)) { for (const n of group) n[0] += d; S.dsel.cells = new SvelteSet(group.map(n => n[0])); setBlocks(app, t, notes); app.dirty(); }
    return done();
  }
  return false;
}
