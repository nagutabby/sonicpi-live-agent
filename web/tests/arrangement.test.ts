// arrangement: ルーラー、コード、トラックの行と「トラックを追加」をまとめる部品。
import { expect, test, project } from './daw';

const C = 'arrangement';

/** stem から空のトラックを作る。
 * 決定: AGENTS.md に記載
 */
test('トラックを追加ボタンでstemの一覧が開く', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await daw.page.getByRole('button', { name: '＋ トラックを追加' }).click();
  expect(await daw.page.locator('.spop .srow').count()).toEqual(2);
});

/** 音は入れない。
 * 決定: AGENTS.md に記載
 */
test('一覧のstemを選ぶと空のトラックが増える', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await daw.page.getByRole('button', { name: '＋ トラックを追加' }).click();
  await daw.page.locator('.spop .srow').filter({ hasText: 'リード' }).click();
  expect((await daw.tids()).length).toEqual(3);
  expect(await daw.st('P', 'x.tracks[2].notes')).toEqual([]);
});

/** 名前・説明・音色で探す。
 * 決定: 未確認
 */
test('一覧の検索で候補が絞られる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await daw.page.getByRole('button', { name: '＋ トラックを追加' }).click();
  await daw.page.locator('.spop input').fill('主旋律');
  expect(await daw.page.locator('.spop .srow').count()).toEqual(1);
});
