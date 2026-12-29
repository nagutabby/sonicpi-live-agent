// piano-roll: 音程のある音の編集。
import { expect, test, melody, project, sorted, type Daw } from './daw';

const C = 'piano-roll';

async function open_roll(daw: Daw, notes: any = [[0, 'c5', 1], [1, 'eb5', 1], [2, 'g5', 1]]) {
  await daw.open(project([melody({ notes: notes })]), { only: C, track: 'mel' });
}

async function empty_right_of(daw: Daw, i: any, beats: any = 2) {
  let [x, y] = await daw.note(i, 1.0);
  return [x + ((beats * 4) * (await daw.rcw())), y];
}

/** ピアノロールもドラムと同じ作法。
 * 決定: ユーザー
 */
test('選択モードで空白をクリックしても音は増えない', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await empty_right_of(daw, 2));
  expect((await daw.notes()).length).toEqual(3);
});

/** クリックは選択で、削除しない。
 * 決定: ユーザー
 */
test('選択モードで音をクリックするとその音だけが選ばれる', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(1));
  expect(await daw.selectedNotes()).toEqual(1);
  expect((await daw.notes()).length).toEqual(3);
});

/** 1 つずつ選び足す。
 * 決定: AGENTS.md に記載
 */
test('シフトクリックで選択に音が追加される', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(0));
  await daw.click(await daw.note(1), 'Shift');
  expect(await daw.selectedNotes()).toEqual(2);
});

/** 横の移動はスナップの単位。
 * 決定: 未確認
 */
test('音を右へドラッグすると開始位置が変わる', async ({ daw }) => {
  await open_roll(daw);
  let [x, y] = await daw.note(1);
  await daw.drag([x, y], [x + (2 * (await daw.rcw())), y]);
  expect((await daw.notes())[1].slice(0, 2)).toEqual([1.5, 'eb5']);
});

/** 縦の移動は半音単位。
 * 決定: 未確認
 */
test('音を上へドラッグすると音の高さが変わる', async ({ daw }) => {
  await open_roll(daw);
  let [x, y] = await daw.note(0);
  await daw.drag([x, y], [x, y - 28]);
  expect((await daw.notes())[0][1]).toEqual('d5');
});

/** 位置は 0.125 拍刻みで書ける。高さの変更で、タイミングは変わらないはず。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('音の高さだけを変えても細かい位置のずれは保たれる', async ({ daw }) => {
  await open_roll(daw, [[0.125, 'c5', 1]]);
  let [x, y] = await daw.note(0);
  await daw.drag([x, y], [x, y - 14]);
  expect((await daw.notes())[0]).toEqual([0.125, 'cs5', 1]);
});

/** 右端はつかみしろで、移動ではなく長さの変更。
 * 決定: 未確認
 */
test('右端をドラッグすると長さが変わる', async ({ daw }) => {
  await open_roll(daw);
  let [x, y] = await daw.note(2, 1.0);
  await daw.drag([x - 3, y], [(x - 3) + (4 * (await daw.rcw())), y]);
  expect((await daw.notes())[2]).toEqual([2, 'g5', 2]);
});

/** 四角く囲んで選ぶ。
 * 決定: ユーザー
 */
test('選択モードで空白からドラッグすると囲んだ音が選ばれる', async ({ daw }) => {
  await open_roll(daw);
  let a = await daw.note(1, 0);
  await daw.drag([a[0] - 6, a[1] + 40], [a[0] + (5 * (await daw.rcw())), a[1] - 60]);
  expect(await daw.selectedNotes()).toBeGreaterThanOrEqual(1);
});

/** 鉛筆は音を置くモード。
 * 決定: ユーザー
 */
test('鉛筆モードで空白をクリックすると音が置かれる', async ({ daw }) => {
  await open_roll(daw);
  await daw.useTool('pencil');
  await daw.click(await empty_right_of(daw, 2, 1));
  expect((await daw.notes()).length).toEqual(4);
});

/** 置く操作で、今ある音は消さない。
 * 決定: ユーザー
 */
test('鉛筆モードで音をクリックしても消えない', async ({ daw }) => {
  await open_roll(daw);
  await daw.useTool('pencil');
  await daw.click(await daw.note(1));
  expect((await daw.notes()).length).toEqual(3);
});

/** 右クリックは削除。
 * 決定: ユーザー
 */
test('2本指クリックで指した音が消える', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(1), { button: 'right' });
  expect((await daw.notes()).map((n: any) => n[1])).toEqual(['c5', 'g5']);
});

/** ピアノロールだけの削除操作(ドラムにはない)。
 * 決定: 未確認
 */
test('音をダブルクリックすると消える', async ({ daw }) => {
  await open_roll(daw);
  await daw.page.mouse.dblclick(...(await daw.note(1)));
  expect((await daw.notes()).map((n: any) => n[1])).toEqual(['c5', 'g5']);
});

/** キーボードでの削除。
 * 決定: AGENTS.md に記載
 */
test('Deleteキーで選んだ音が消える', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(0));
  await daw.press('Delete');
  expect((await daw.notes()).map((n: any) => n[1])).toEqual(['eb5', 'g5']);
});

/** そのトラックの全選択。
 * 決定: AGENTS.md に記載
 */
test('コマンドAですべての音が選ばれる', async ({ daw }) => {
  await open_roll(daw);
  await daw.press('Meta+a');
  expect(await daw.selectedNotes()).toEqual(3);
});

/** スナップの単位ぶん動かす。
 * 決定: AGENTS.md に記載
 */
test('右矢印キーで選んだ音が後ろへ動く', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(0));
  await daw.press('ArrowRight');
  expect((await daw.notes())[0][0]).toEqual(0.25);
});

/** ⇧ を足すと 12 半音。
 * 決定: AGENTS.md に記載
 */
test('シフト上矢印キーで1オクターブ上がる', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(0));
  await daw.press('Shift+ArrowUp');
  expect((await daw.notes()).map((n: any) => n[1])).toContain('c6');
});

/** 選んだ範囲の長さだけ後ろに置く。
 * 決定: AGENTS.md に記載
 */
test('コマンドDで選んだ音がすぐ後ろに複製される', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(0));
  await daw.press('Meta+d');
  expect(await daw.notes()).toContainEqual([1, 'c5', 1]);
});

/** ⌘C ⌘V。貼り付け先は再生位置。
 * 決定: AGENTS.md に記載
 */
test('コピーして貼り付けると再生位置に音が置かれる', async ({ daw }) => {
  await open_roll(daw, [[1, 'c5', 1]]);
  await daw.click(await daw.note(0));
  await daw.press('Meta+c');
  await daw.press('Meta+v');
  expect(await daw.notes()).toContainEqual([0, 'c5', 1]);
});

/** 見えない重なりは作らない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('同じ場所に2回貼り付けても音は二重にならない', async ({ daw }) => {
  await open_roll(daw, [[1, 'c5', 1]]);
  await daw.click(await daw.note(0));
  await daw.press('Meta+c');
  await daw.press('Meta+v');
  await daw.press('Meta+v');
  expect((await daw.notes()).filter((v: any) => JSON.stringify(v) === JSON.stringify([0, 'c5', 1])).length).toEqual(1);
});

/** 鍵盤は試し聴き。
 * 決定: 未確認
 */
test('鍵盤をクリックしても曲は変わらない', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(0, 0));
  await daw.page.locator('#roll .key').filter({ hasText: 'C5' }).click();
  expect((await daw.notes()).length).toEqual(3);
});

/** 移動のつもりの操作で曲を変えない。
 * 決定: ユーザー
 */
test('音の上をスクロールしても強さは変わらない', async ({ daw }) => {
  await open_roll(daw);
  await daw.scroll(await daw.note(0), 0, 80);
  expect((await daw.track('mel')).notes[0][3]).toEqual(80);
});

/** ⌥ を押したときだけ変える。
 * 決定: ユーザー
 */
test('オプションを押してスクロールすると強さが1段変わる', async ({ daw }) => {
  await open_roll(daw);
  await daw.scroll(await daw.note(0), 0, -60, 'Alt');
  expect((await daw.track('mel')).notes[0][3]).toEqual(90);
});

/** D キーと同じ規則にする。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('選択中の音を2本指クリックすると選択ごと消える', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(0));
  await daw.click(await daw.note(1), 'Shift');
  await daw.click(await daw.note(1), { button: 'right' });
  expect((await daw.notes()).map((n: any) => n[1])).toEqual(['g5']);
});

/** 指した音が選択の外なら、選択は消さない。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('選んでいない音を2本指クリックするとその1音だけが消える', async ({ daw }) => {
  await open_roll(daw);
  await daw.click(await daw.note(0));
  await daw.click(await daw.note(2), { button: 'right' });
  expect((await daw.notes()).map((n: any) => n[1])).toEqual(['c5', 'eb5']);
});

/** 音を重ねず、消しもしない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('矢印キーは同じ場所に音があると飛び越える', async ({ daw }) => {
  await open_roll(daw, [[0, 'c5', 1], [0, 'cs5', 1]]);
  await daw.click(await daw.note(0));
  let before = sorted((await daw.notes()).map((n: any) => n[1]));
  await daw.press((await daw.st('nsel', '[...x][0][1]')) === 'c5' ? 'ArrowUp' : 'ArrowDown');
  expect([['cs5', 'd5'], ['b4', 'c5']]).toContainEqual(sorted((await daw.notes()).map((n: any) => n[1])));
  expect(before).toEqual(['c5', 'cs5']);
});

/** ドラムと同じく、重なる位置へは動かさない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('ドラッグした音はほかの音の上には重ならない', async ({ daw }) => {
  await open_roll(daw, [[0, 'c5', 1], [2, 'c5', 1]]);
  let [x, y] = await daw.note(0);
  await daw.drag([x, y], [x + (8 * (await daw.rcw())), y]);
  expect(sorted((await daw.notes()).map((n: any) => n[0]))).not.toEqual([2, 2]);
  expect((await daw.notes()).length).toEqual(2);
});

/** 粗いスナップでは、音の後ろをクリックしても開始位置が同じになる。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('鉛筆で同じ開始位置と高さには音を二重に置かない', async ({ daw }) => {
  await open_roll(daw, [[0, 'c5', 0.25]]);
  await daw.useTool('pencil');
  await daw.page.evaluate(() => { window.daw.s.snapC = 4; });
  let [x, y] = await daw.note(0);
  await daw.click([x + (2 * (await daw.rcw())), y]);
  expect(await daw.notes()).toEqual([[0, 'c5', 0.25]]);
});
