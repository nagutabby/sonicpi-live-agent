// ruler: 小節番号、再生位置、セクション名、ループ範囲、小節の増減。
import { expect, test, drum, melody, project, truthy, type Daw } from './daw';

const C = 'ruler';

function bar(daw: Daw, i: any) {
  return daw.page.locator('.rr .bn').nth(i);
}

/** ルーラーは頭出し。
 * 決定: AGENTS.md に記載
 */
test('小節をクリックすると再生位置が移る', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await bar(daw, 2).click();
  expect(await daw.st('cursor')).toEqual(32);
});

/** 全トラックの小節の選択。
 * 決定: AGENTS.md に記載
 */
test('コマンドクリックで複数の小節が選ばれる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await bar(daw, 0).click({ modifiers: ['Meta'] });
  await bar(daw, 2).click({ modifiers: ['Meta'] });
  expect(await daw.st('bsel', '[...x.bars].sort()')).toEqual([0, 2]);
});

/** 両端の小節を選ぶ。
 * 決定: AGENTS.md に記載
 */
test('シフトクリック2回でループ範囲ができる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await bar(daw, 1).click({ modifiers: ['Shift'] });
  await bar(daw, 2).click({ modifiers: ['Shift'] });
  expect(await daw.st('loopR')).toEqual({ a: 1, b: 2 });
});

/** 曲の構成の目印。
 * 決定: AGENTS.md に記載
 */
test('ダブルクリックでセクション名を付ける', async ({ daw }) => {
  await daw.open(project(), { only: C });
  daw.answers.push('サビ');
  await bar(daw, 2).dblclick();
  expect(await daw.st('P', 'x.markers')).toEqual([{ bar: 2, name: 'サビ' }]);
});

/** 空の入力は削除。
 * 決定: AGENTS.md に記載
 */
test('セクション名を空にすると消える', async ({ daw }) => {
  await daw.open(project([], { markers: [{ bar: 0, name: 'A' }] }), { only: C });
  daw.answers.push('');
  await bar(daw, 0).dblclick();
  expect(await daw.st('P', 'x.markers')).toEqual([]);
});

/** 末尾に 1 小節。
 * 決定: 未確認
 */
test('プラスボタンで小節が増える', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await daw.page.locator('.barctl button').first().click();
  expect(await daw.st('P', 'x.bars')).toEqual(5);
});

async function minus(daw: Daw) {
  await daw.page.locator('.barctl button').nth(1).click();
}

/** 消える音がなければ、手間を増やさない(コードは ⌘Z で戻せる)。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('コードだけの末尾の小節は確認なしで消える', async ({ daw }) => {
  await daw.open(project([], { bars: 4 }), { only: C });
  await minus(daw);
  expect(await daw.st('P', 'x.bars')).toEqual(3);
  expect(truthy(daw.dialogs)).toBe(false);
});

/** 気づかずに音を失わないようにする。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('音がある末尾の小節は確認をキャンセルすると残る', async ({ daw }) => {
  await daw.open(project([drum({ hits: [0, 12, 13] })], { bars: 4 }), { only: C });
  daw.answers.push(false);
  await minus(daw);
  expect(await daw.st('P', 'x.bars')).toEqual(4);
  expect(daw.dialogs[0]).toContain('2 音が消えます');
});

/** 確認したうえでなら消せる。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('音がある末尾の小節は確認でOKすると消える', async ({ daw }) => {
  await daw.open(project([drum({ hits: [0, 12] })], { bars: 4 }), { only: C });
  await minus(daw);
  expect(await daw.st('P', 'x.bars')).toEqual(3);
  expect(await daw.hits()).toEqual([0]);
});

/** 手前の音が途中で切れるのも、音の変化。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('末尾の小節まで伸びる音があると確認を出す', async ({ daw }) => {
  await daw.open(project([melody({ notes: [[11, 'c5', 2]] })], { bars: 4 }), { only: C });
  daw.answers.push(false);
  await minus(daw);
  expect(daw.dialogs[0]).toContain('1 音が短くなります');
});

/** 曲の構成の目印も失わないようにする。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('セクション名がある末尾の小節は確認を出す', async ({ daw }) => {
  await daw.open(project([], { bars: 4, markers: [{ bar: 3, name: 'サビ' }] }), { only: C });
  daw.answers.push(false);
  await minus(daw);
  expect(daw.dialogs[0]).toContain('サビ');
});

/** 存在しない小節は範囲にできない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('小節を減らすとループ範囲も曲の中に収まる', async ({ daw }) => {
  await daw.open(project([], { bars: 4 }), { only: C });
  await bar(daw, 3).click({ modifiers: ['Shift'] });
  await daw.page.locator('.barctl button').nth(1).click();
  let r = await daw.st('loopR');
  expect(truthy(r === null || r.b < 3)).toBe(true);
});
