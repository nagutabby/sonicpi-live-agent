<script lang="ts">
  // 生成した Sonic Pi のコードの表示と書き出し
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { renameProject } from '../lib/edits';
  let { app }: { app: App } = $props();
  const s = untrack(() => app.s);

  let text = $state('生成中…');
  const song = $derived(JSON.stringify(s.P));
  let seq = 0, first = true;
  $effect(() => {   // 曲が変わったら作り直す(続けて変えている間は待つ)
    const project = JSON.parse(song), my = ++seq;
    const timer = setTimeout(() => {
      app.api('/api/code', { project }).then(r => { if (my === seq) text = `# live_check: 終了コード ${r.check.code} ${r.check.output}\n\n` + r.code; }).catch(e => { if (my === seq) text = e.message; });
    }, first ? 0 : 300);
    first = false;
    return () => clearTimeout(timer);
  });

  async function exportCode(target: 'daw' | 'current') {
    if (target === 'current' && !confirm('work/current.rb をこの曲のコードで置き換えます(旧版は work/history/ に退避)。よろしいですか?')) return;
    try {
      const r = await app.api('/api/export', { project: s.P, target });
      app.say(target === 'daw' ? `${r.path} に書き出しました(検査 ${r.check.code})` : `${r.path} を更新しました(旧版は work/history/)`);
    } catch (e: any) { app.say(e.message, 1); }
  }
</script>

<div class="settings">
  <b>書き出し</b>
  <button onclick={() => exportCode('daw')}>work/daw/{s.P.name}.rb に書き出す</button>
  <button onclick={() => exportCode('current')}>work/current.rb に書き出す…</button>
  <div class="hint">このコードは Sonic Pi にそのまま貼れます(docs/live-grid.rb のヘルパー込み)。曲名はプロジェクト名になります。</div>
  <label>曲名<input type="text" value={s.P.name} onchange={async ev => { const input = ev.currentTarget; await renameProject(app, input.value); input.value = s.P.name; }} /></label>
</div>
<pre>{text}</pre>
