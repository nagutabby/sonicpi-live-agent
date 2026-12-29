// code-pane: 生成した Sonic Pi のコードの表示と書き出し
import { h } from '../core/dom.js';
import { renameProject } from '../core/edits.js';

export function codePane(app, pane) {
  const S = app.s;
  const pre = h('pre', {}, '生成中…');
  app.api('/api/code', { project: S.P }).then(r => { pre.textContent = `# live_check: 終了コード ${r.check.code} ${r.check.output}\n\n` + r.code; }).catch(e => { pre.textContent = e.message; });
  const side = h('div', { class: 'settings' },
    h('b', {}, '書き出し'),
    h('button', { onclick: async () => { try { const r = await app.api('/api/export', { project: S.P, target: 'daw' }); app.say(`${r.path} に書き出しました(検査 ${r.check.code})`); } catch (e) { app.say(e.message, 1); } } }, 'work/daw/' + S.P.name + '.rb に書き出す'),
    h('button', { onclick: async () => { if (!confirm('work/current.rb をこの曲のコードで置き換えます(旧版は work/history/ に退避)。よろしいですか?')) return; try { const r = await app.api('/api/export', { project: S.P, target: 'current' }); app.say(`${r.path} を更新しました(旧版は work/history/)`); } catch (e) { app.say(e.message, 1); } } }, 'work/current.rb に書き出す…'),
    h('div', { class: 'hint' }, 'このコードは Sonic Pi にそのまま貼れます(docs/live-grid.rb のヘルパー込み)。曲名はプロジェクト名になります。'),
    h('label', {}, '曲名', h('input', { type: 'text', value: S.P.name, onchange: async ev => { const input = ev.target; await renameProject(app, input.value); input.value = S.P.name; } })));
  pane.append(side, pre);
}
