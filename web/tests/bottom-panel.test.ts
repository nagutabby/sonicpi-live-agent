// bottom-panel: 下のパネルのタブと高さ。
import { expect, test, project, truthy } from './daw';

const C = 'bottom-panel';

/** 下のパネルは 3 つのタブ。
 * 決定: AGENTS.md に記載
 */
test('ライブラリのタブを押すとstemの一覧になる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await daw.page.locator('#tabs button').nth(1).click();
  expect(truthy(await daw.page.getByPlaceholder('stem を検索').isVisible())).toBe(true);
});

/** Sonic Pi のコードを確認できる。
 * 決定: AGENTS.md に記載
 */
test('コードのタブを押すと生成コードが出る', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await daw.page.locator('#tabs button').nth(2).click();
  await daw.page.waitForFunction(() => document.querySelector('#pane pre')!.textContent!.includes('live_loop'));
});

/** エディタを広げる。
 * 決定: 未確認
 */
test('境目をドラッグするとパネルの高さが変わる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  let before = (await daw.box('#bot')).height;
  let s = await daw.box('#split');
  await daw.drag([s.x + 500, s.y + 3], [s.x + 500, s.y - 97]);
  expect((await daw.box('#bot')).height).toEqual(before + 100);
});
