// tempo-lane: テンポトラック(曲の途中で速さを変える点)。
import { expect, test, project, type Daw } from './daw';

const C = 'tempo-lane';
const CELLS = 4 * 4 * 4; // 4 小節 × 4 拍 × 16 分 4 マス

/** 拍の位置にあたる画面上の点(段の縦の中央) */
async function at(daw: Daw, beat: number) {
  const box = (await daw.page.locator('.tl').boundingBox())!;
  return { x: box.x + box.width / CELLS * beat * 4 + 1, y: box.y + box.height / 2 };
}
const points = (daw: Daw) => daw.st('P', 'x.tempo ?? []');
const withPoints = (tempo: number[][], extra = {}) => project([], { tempo, ...extra });

/** 速さを変えたい所に目印を打つ。置いた直後は今の速さなので、曲は変わらない。
 * 決定: ユーザー(テンポトラックの仕様を確認、2026-12-30)
 */
test('鉛筆モードで空白をクリックすると、その拍に今の BPM の点ができる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await daw.useTool('pencil');
  const p = await at(daw, 4);
  await daw.page.mouse.click(p.x, p.y);
  expect(await points(daw)).toEqual([[4, 120]]);
});

/** 選択モードは今ある点を直すモード。
 * 決定: ユーザー(鉛筆モードと選択モードを分ける)
 */
test('選択モードで空白をクリックしても点は増えない', async ({ daw }) => {
  await daw.open(project(), { only: C });
  const p = await at(daw, 4);
  await daw.page.mouse.click(p.x, p.y);
  expect(await points(daw)).toEqual([]);
});

/** 1px で 1BPM。細かく合わせられるようにする。
 * 決定: ユーザー(テンポトラックの仕様を確認、2026-12-30)
 */
test('点を上へドラッグすると BPM が上がる', async ({ daw }) => {
  await daw.open(withPoints([[4, 120]]), { only: C });
  const p = await at(daw, 4);
  await daw.page.mouse.move(p.x, p.y);
  await daw.page.mouse.down();
  await daw.page.mouse.move(p.x, p.y - 10, { steps: 5 });
  await daw.page.mouse.up();
  expect(await points(daw)).toEqual([[4, 130]]);
});

/** DAW の BPM の範囲からは出ない。
 * 決定: AGENTS.md に記載(bpm 40〜240)
 */
test('点を大きく下へドラッグしても BPM は 40 より下がらない', async ({ daw }) => {
  await daw.open(withPoints([[4, 60]]), { only: C });
  const p = await at(daw, 4);
  await daw.page.mouse.move(p.x, p.y);
  await daw.page.mouse.down();
  await daw.page.mouse.move(p.x, p.y + 100, { steps: 5 });
  await daw.page.mouse.up();
  expect(await points(daw)).toEqual([[4, 40]]);
});

/** 位置は音と同じようにスナップ(既定は 1/4 拍)に合わせる。
 * 決定: ユーザー(テンポトラックの仕様を確認、2026-12-30)
 */
test('点を横へドラッグすると拍の位置が移る', async ({ daw }) => {
  await daw.open(withPoints([[4, 100]]), { only: C });
  const p = await at(daw, 4), q = await at(daw, 6);
  await daw.page.mouse.move(p.x, p.y);
  await daw.page.mouse.down();
  await daw.page.mouse.move(q.x, p.y, { steps: 5 });
  await daw.page.mouse.up();
  expect(await points(daw)).toEqual([[6, 100]]);
});

/** 削除の操作は、音と同じにする。
 * 決定: ユーザー(テンポトラックの仕様を確認、2026-12-30)
 */
test('点を右クリックすると消える', async ({ daw }) => {
  await daw.open(withPoints([[4, 100]]), { only: C });
  const p = await at(daw, 4);
  await daw.page.mouse.click(p.x, p.y, { button: 'right' });
  expect(await points(daw)).toEqual([]);
});

/** 点の間は直線で変わるので、急に切り替えたい所は同じ拍に 2 点を置く(エフェクトのオートメーションと同じ)。
 * 決定: ユーザー(テンポトラックの仕様を確認、2026-12-30)
 */
test('鉛筆モードで点のある拍の空白をクリックすると、同じ拍に 2 点目ができる', async ({ daw }) => {
  await daw.open(withPoints([[4, 100]]), { only: C });
  await daw.useTool('pencil');
  const p = await at(daw, 4);
  await daw.page.mouse.click(p.x, p.y - 8);
  expect(await points(daw)).toEqual([[4, 100], [4, 100]]);
});

/** 気づかずにテンポの変化を失わないようにする(音やセクション名と同じ扱い)。
 * 決定: ユーザー(テンポトラックの仕様を確認、2026-12-30)
 */
test('テンポの点がある末尾の小節を消そうとすると確認を出す', async ({ daw }) => {
  await daw.open(withPoints([[13, 90]]));
  daw.answers.push(false);
  await daw.page.locator('.barctl button').nth(1).click();
  expect(daw.dialogs[0]).toContain('テンポ');
});
