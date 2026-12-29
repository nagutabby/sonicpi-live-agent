// chord-track: 小節ごとのコード進行。
import { expect, test, project, truthy, type Daw } from './daw';

const C = 'chord-track';

function chord(daw: Daw, i: any) {
  return daw.page.locator('.cb').nth(i);
}

/** 小節ごとに選ぶ。
 * 決定: 未確認
 */
test('コードをクリックすると選択画面が開く', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await chord(daw, 0).click();
  expect(truthy(await daw.page.locator('.pop').isVisible())).toBe(true);
});

/** 種類はそのまま。
 * 決定: 未確認
 */
test('根音を選ぶとその小節のコードが変わる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await chord(daw, 0).click();
  await daw.page.locator('.pop .g').first().getByRole('button', { name: 'G', exact: true }).click();
  expect(await daw.st('P', 'x.prog[0]')).toEqual(['g', 'minor']);
});

/** 根音はそのまま。
 * 決定: 未確認
 */
test('種類を選ぶとコードの種類が変わる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await chord(daw, 0).click();
  await daw.page.locator('.pop .g').nth(1).getByRole('button', { name: 'm7', exact: true }).click();
  expect(await daw.st('P', 'x.prog[0]')).toEqual(['c', 'minor7']);
});

/** コードは任意。
 * 決定: AGENTS.md に記載
 */
test('コードを消すとその小節はコードなしになる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await chord(daw, 1).click();
  await daw.page.getByRole('button', { name: 'コードを消す' }).click();
  expect((await daw.st('P', 'x.prog[1]')) ?? null).toBeNull();
});

/** ⌘ を押すと編集画面は出ない。
 * 決定: 未確認
 */
test('コマンドクリックは小節の選択になる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await chord(daw, 1).click({ modifiers: ['Meta'] });
  expect(await daw.st('bsel', '[...x.bars]')).toEqual([1]);
  expect(await daw.page.locator('.pop').count()).toEqual(0);
});
