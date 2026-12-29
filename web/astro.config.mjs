// DAW の画面(1 ページ)。`pnpm build` の結果(dist/)を scripts/daw_server.py が配る。
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

const api = 'http://127.0.0.1:8765';

// テストのときだけ、部品を 1 つずつ置く /harness.html を足す(tests/setup.ts が DAW_HARNESS を付けてビルドする)
const harness = {
  name: 'daw-harness',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      if (process.env.DAW_HARNESS) injectRoute({ pattern: '/harness', entrypoint: './src/harness/harness.astro' });
    }
  }
};

export default defineConfig({
  output: 'static',
  outDir: process.env.DAW_HARNESS ? './dist-test' : './dist',
  build: { format: 'file' },
  devToolbar: { enabled: false },
  integrations: [svelte(), harness],
  vite: {
    server: {
      // 開発サーバー(pnpm dev)では、API だけを daw_server.py に渡す。POST の Origin 検査に合わせて、Origin も付け替える
      proxy: { '/api': { target: api, changeOrigin: true, headers: { origin: api } } }
    }
  }
});
