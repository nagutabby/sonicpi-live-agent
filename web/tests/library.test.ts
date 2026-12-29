// library: stem とプリセットの管理。
import { expect, test, project, truthy, type Daw } from './daw';

const C = 'library';

async function open_lib(daw: Daw, kw: any = {}) {
  await daw.open(project(), { only: C, track: 'mel', ...kw });
}

function search(daw: Daw) {
  return daw.page.getByPlaceholder('stem を検索');
}

function card(daw: Daw, name: any) {
  return daw.page.locator('#pane div[style*=\'border-left\']').filter({ hasText: name });
}

/** AI が作った stem だけを出す。
 * 決定: 未確認
 */
test('手作りのstemは最初は表示されない', async ({ daw }) => {
  await open_lib(daw);
  expect(await card(daw, '手作りベル').count()).toEqual(0);
});

/** 表示の切り替え。
 * 決定: 未確認
 */
test('AI以外も表示にチェックすると手作りも出る', async ({ daw }) => {
  await open_lib(daw);
  await daw.page.getByText('AI 以外も表示').click();
  expect(await card(daw, '手作りベル').count()).toEqual(1);
});

/** 名前・説明・音色で探す。
 * 決定: 未確認
 */
test('検索欄に入力するとstemが絞られる', async ({ daw }) => {
  await open_lib(daw);
  await search(daw).fill('主旋律');
  expect(await card(daw, 'リード').count()).toEqual(1);
  expect(await card(daw, 'キック').count()).toEqual(0);
});

/** 日本語は変換してから確定する。欄が差し替わると変換が切れる。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('文字を入力しても検索欄は作り直されない', async ({ daw }) => {
  await open_lib(daw);
  let el = await search(daw).elementHandle();
  await search(daw).pressSequentially('リ');
  await daw.page.waitForTimeout(100);
  expect(truthy(await el.evaluate(e => e.isConnected))).toBe(true);
});

/** 音は入れない。
 * 決定: AGENTS.md に記載
 */
test('追加ボタンで空のトラックが増える', async ({ daw }) => {
  await open_lib(daw);
  await card(daw, 'リード').getByRole('button', { name: '＋ 追加' }).click();
  expect((await daw.tids()).length).toEqual(3);
});

/** 音色だけを保存し、音は保存しない。
 * 決定: AGENTS.md に記載
 */
test('選んでいるトラックをstemに登録できる', async ({ daw }) => {
  await open_lib(daw);
  await daw.page.getByRole('button', { name: 'を stem に登録' }).click();
  await daw.page.waitForTimeout(200);
  let stem = daw.posts('/api/stem')[0].stem;
  expect(stem.voice.name).toEqual('prophet');
  expect(stem).not.toHaveProperty('notes');
});

/** 曲のトラックは残る。
 * 決定: 未確認
 */
test('削除ボタンは確認のうえでstemを消す', async ({ daw }) => {
  await open_lib(daw);
  await card(daw, 'リード').getByRole('button', { name: '削除' }).click();
  await daw.page.waitForTimeout(200);
  expect(truthy(daw.dialogs)).toBe(true);
  expect(daw.posts('/api/stem/delete')).toEqual([{ id: 'lead' }]);
});

/** stem の定義を直す。
 * 決定: AGENTS.md に記載
 */
test('編集画面で名前を変えて保存できる', async ({ daw }) => {
  await open_lib(daw);
  await card(daw, 'リード').getByRole('button', { name: '編集' }).click();
  await daw.page.locator('.ovp label').filter({ hasText: '名前' }).locator('input').fill('リード改');
  await daw.page.getByRole('button', { name: '保存', exact: true }).click();
  await daw.page.waitForTimeout(200);
  expect(daw.posts('/api/stem')[0].stem.name).toEqual('リード改');
});

/** いまの曲は変わらない。
 * 決定: 未確認
 */
test('プリセットの削除は確認のうえで行う', async ({ daw }) => {
  await open_lib(daw, { presets: [{ id: 'p1', name: '型A', project: project() }] });
  await card(daw, '型A').getByRole('button', { name: '削除' }).click();
  await daw.page.waitForTimeout(200);
  expect(truthy(daw.dialogs)).toBe(true);
  expect(daw.posts('/api/preset/delete')).toEqual([{ id: 'p1' }]);
});
