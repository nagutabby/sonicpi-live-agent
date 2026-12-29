// トラックの名前変更・削除
import type { App } from './app.svelte';
import type { Track } from './types';

export function renameTrack(app: App, t: Track) { const v = prompt('トラック名', t.name); if (v) { t.name = v.slice(0, 24); app.dirty(); } }
export function removeTrack(app: App, t: Track) {
  // 対象が空のエフェクトは全トラックに掛かるので、対象がなくなるものはミュートする
  const orphans = app.s.P.tracks.filter(x => x !== t && x.kind === 'fx' && x.targets!.length && x.targets!.every(id => id === t.id));
  const note = orphans.length ? `\n対象がなくなるエフェクト(${orphans.map(x => x.name).join('、')})はミュートします。` : '';
  if (!confirm(`「${t.name}」を削除しますか?` + note)) return;
  const S = app.s;
  for (const x of orphans) x.mute = true;
  S.P.tracks = S.P.tracks.filter(x => x !== t); for (const x of S.P.tracks) if (x.targets) x.targets = x.targets.filter(id => id !== t.id);
  S.selId = S.P.tracks[0]?.id ?? null; app.clearLaneSel(); app.dirty();
}
