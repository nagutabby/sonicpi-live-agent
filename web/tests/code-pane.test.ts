// code-pane: 生成コードの表示と書き出し。
import { expect, test, melody, project, truthy, type Daw } from './daw';

const C = 'code-pane';

async function open_code(daw: Daw, kw: any = {}) {
  await daw.open(project(), { only: C, ...kw });
}

/** 手書きせず、画面の内容から生成する。
 * 決定: AGENTS.md に記載
 */
test('曲から作ったコードが表示される', async ({ daw }) => {
  await open_code(daw);
  await daw.page.waitForFunction(() => document.querySelector('#pane pre')!.textContent!.includes('live_loop :mel'));
});

/** work/daw/<曲名>.rb。
 * 決定: AGENTS.md に記載
 */
test('dawフォルダへの書き出し', async ({ daw }) => {
  await open_code(daw);
  await daw.page.getByRole('button', { name: 'work/daw/' }).click();
  await daw.page.waitForTimeout(200);
  expect(daw.posts('/api/export')[0].target).toEqual('daw');
});

/** ライブ用のファイルを置き換えるため。
 * 決定: AGENTS.md に記載
 */
test('current_rbへの書き出しは確認する', async ({ daw }) => {
  await open_code(daw);
  daw.answers.push(false);
  await daw.page.getByRole('button', { name: 'work/current.rb' }).click();
  await daw.page.waitForTimeout(200);
  expect(truthy(daw.dialogs)).toBe(true);
  expect(truthy(daw.posts('/api/export'))).toBe(false);
});

async function rename(daw: Daw, name: any) {
  let f = daw.page.locator('.settings label').filter({ hasText: '曲名' }).locator('input');
  await f.fill(name);
  await f.press('Enter');
  await daw.page.waitForTimeout(200);
}

/** 「曲名」は改名。複製は「別名で保存」で行う。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('曲名を変えると改名されて古い名前は残らない', async ({ daw }) => {
  await open_code(daw);
  await rename(daw, 'renamed');
  expect(Object.keys(daw.server.projects)).toEqual(['renamed']);
  expect(await daw.st('P', 'x.name')).toEqual('renamed');
});

/** 改名は元に戻す対象にしない。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('改名したあと元に戻しても古い名前の曲はできない', async ({ daw }) => {
  await open_code(daw);
  let f = daw.page.locator('.settings label').filter({ hasText: '曲名' }).locator('input');
  await daw.page.evaluate(() => { window.daw.s.P.bpm = 150; window.daw.dirty(); });
  await rename(daw, 'renamed');
  await f.blur();
  await daw.page.evaluate(() => window.daw.undo());
  await daw.page.waitForTimeout(900);
  expect(Object.keys(daw.server.projects)).toEqual(['renamed']);
  expect(await daw.st('P', '[x.name, x.bpm]')).toEqual(['renamed', 120]);
});

/** 別の曲を黙って消さない。改名を断り、今の名前のままにする。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('曲名を既にある名前にしてもほかの曲を上書きしない', async ({ daw }) => {
  await open_code(daw, { projects: [project([melody({ name: '残すメロディ' })], { name: 'keep' })] });
  await rename(daw, 'keep');
  expect((await daw.saved('keep')).tracks.map((t: any) => t.name)).toEqual(['残すメロディ']);
  expect(await daw.st('P', 'x.name')).toEqual('song');
});
