// 仕様書としての約束ごと(docs/test-spec.md)を守れているかの検査。ブラウザは使わない。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const COMPONENTS = fileURLToPath(new URL('../src/components', import.meta.url));
const kebab = (name: string) => name.replace(/(?<!^)([A-Z])/g, '-$1').toLowerCase();

/** 部品を足したら、その仕様書も足す。部品をまたぐ組み立て(App)は app.test.ts が受け持つ。
 * 決定: ユーザー(部品ごとにテストファイルを対応させる)
 */
test('すべての部品に同じ名前のテストファイルがある', () => {
  const missing = readdirSync(COMPONENTS).filter(f => f.endsWith('.svelte') && !existsSync(`${HERE}${kebab(f.replace('.svelte', ''))}.test.ts`));
  expect(missing).toEqual([]);
});

/** テストは仕様書なので、何のための動きかと、誰が決めたかを必ず書く。
 * 決定: ユーザー(コメントで意味を明示する)
 */
test('すべてのテストに意味と決定者のコメントがある', () => {
  const missing: string[] = [];
  for (const file of readdirSync(HERE).filter(f => f.endsWith('.test.ts'))) {
    const source = readFileSync(HERE + file, 'utf8');
    for (const m of source.matchAll(/^test(?:\.fails)?\('(.+?)',/gm)) {
      const before = source.slice(0, m.index).trimEnd();
      const doc = before.endsWith('*/') ? before.slice(before.lastIndexOf('/**')) : '';
      if (!doc.includes('決定:')) missing.push(`${file}::${m[1]}`);
    }
  }
  expect(missing).toEqual([]);
});
