// stem の一覧の絞り込みと削除
import type { App } from './app.svelte';
import type { Stem } from './types';

export const STEM_FILTERS = [['', 'すべて'], ['drum', 'ドラム'], ['bass', 'ベース'], ['chord', 'コード'], ['melody', 'メロディ'], ['fx', 'エフェクト']] as const;
// AI が作った stem だけを表示する。AI 以外(手作り)は既定で非表示
export const matcher = (S: App['s']) => (st: Stem) => (S.showUserStems || st.source === 'ai') && (!S.stemK || st.kind === S.stemK) && (!S.stemQ || (st.name + ' ' + st.description + ' ' + st.voice.name).toLowerCase().includes(S.stemQ));

export async function deleteStem(app: App, st: Stem, after?: () => void) {
  if (!confirm(`stem「${st.name}」を削除しますか?(曲のトラックは消えません)`)) return;
  try { await app.api('/api/stem/delete', { id: st.id }); await app.loadStems(); after?.(); app.say('stem を削除しました'); } catch (e: any) { app.say(e.message, 1); }
}
