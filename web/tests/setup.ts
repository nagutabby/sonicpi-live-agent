// テストの前に 1 回だけ、部品ごとの土台(harness.html)を含む画面をビルドする(dist-test/)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export default function () {
  execFileSync('pnpm', ['exec', 'astro', 'build'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, DAW_HARNESS: '1' }, stdio: ['ignore', 'ignore', 'inherit'] });
}
