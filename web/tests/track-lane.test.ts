// track-lane: タイムライン上のドラム・サイドチェインの音の編集。
import { expect, test, drum, melody, project, sidechain, type Daw } from './daw';

const C = 'track-lane';

async function open_lane(daw: Daw, ...tracks: any[]) {
  await daw.open(project(tracks.length ? tracks : [drum(), melody()]), { only: C });
}

/** 選択モードは今ある音を直すモードで、空白のクリックは何も置かない。
 * 決定: ユーザー(鉛筆モードと選択モードを分ける)
 */
test('選択モードで空白をクリックしても音は増えない', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 2));
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

/** クリックは選択。以前の「もう一度クリックで消す」は廃止した。
 * 決定: ユーザー
 */
test('選択モードで音をクリックすると選ばれて消えない', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 0));
  expect(await daw.selectedHits()).toEqual([0]);
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

/** 複数の音を 1 つずつ選び足せる。
 * 決定: 未確認
 */
test('シフトクリックで選択に音が追加される', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 0));
  await daw.click(await daw.cell('kick', 4), 'Shift');
  expect(await daw.selectedHits()).toEqual([0, 1]);
});

/** レーンの中を横にドラッグして、範囲内の音をまとめて選ぶ。
 * 決定: ユーザー(選択モードの操作)
 */
test('選択モードで空白からドラッグすると囲んだ音が選ばれる', async ({ daw }) => {
  await open_lane(daw);
  await daw.drag(await daw.cell('kick', 2, { dy: 0.9 }), await daw.cell('kick', 9, { dy: 0.9 }));
  expect(await daw.selectedHits()).toEqual([1, 2]);
});

/** 何もない所のクリックで、選択を外す。
 * 決定: 未確認
 */
test('空白をクリックすると選択が解除される', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 0));
  await daw.click(await daw.cell('kick', 2));
  expect(await daw.selectedHits()).toEqual([]);
});

/** ドラッグした分だけ、16 分の単位で移動する。
 * 決定: 未確認
 */
test('音をドラッグすると位置が変わる', async ({ daw }) => {
  await open_lane(daw);
  await daw.drag(await daw.cell('kick', 0), await daw.cell('kick', 2));
  expect(await daw.hits()).toEqual([0.5, 1, 2, 3]);
});

/** 選択中の音の 1 つをドラッグすると、間隔を保って全部動く。
 * 決定: 未確認
 */
test('選んだ複数の音はまとめて移動する', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 8));
  await daw.click(await daw.cell('kick', 12), 'Shift');
  await daw.drag(await daw.cell('kick', 12), await daw.cell('kick', 14));
  expect(await daw.hits()).toEqual([0, 1, 2.5, 3.5]);
});

/** ドラムの 1 トラックでは、音は重ならない。
 * 決定: 未確認
 */
test('ドラッグした音はほかの音の手前で止まる', async ({ daw }) => {
  await open_lane(daw);
  await daw.drag(await daw.cell('kick', 0), await daw.cell('kick', 4));
  expect(await daw.hits()).toEqual([0.75, 1, 2, 3]);
});

/** 移動は押した位置からの距離で決め、半マス未満の揺れは無視する。
 * 決定: ユーザー(トラックパッドで操作しやすく)
 */
test('マスの境目で指がわずかに揺れても音は動かない', async ({ daw }) => {
  await open_lane(daw);
  let [x, y] = await daw.cell('kick', 4);
  await daw.drag([(x + ((await daw.cw()) / 2)) - 2, y], [x + ((await daw.cw()) / 2), y]);
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

/** 選択モードでは、音の外側 8px もつかみしろにする。
 * 決定: ユーザー(トラックパッド対応)
 */
test('右端のすぐ外側からドラッグすると長さが変わる', async ({ daw }) => {
  await open_lane(daw, drum({ hits: [0, 2] }));
  let b = await daw.box('.lane[data-tid="kick"] .sn', 1);
  let start = [(b.x + b.width) + 5, b.y + (b.height / 2)];
  await daw.drag(start, [start[0] + (2 * (await daw.cw())), start[1]]);
  expect((await daw.track('kick')).hits[1][2]).toEqual(0.75);
});

/** 鉛筆は音を置くモード。
 * 決定: ユーザー
 */
test('鉛筆モードで空白をクリックすると音が置かれる', async ({ daw }) => {
  await open_lane(daw);
  await daw.useTool('pencil');
  await daw.click(await daw.cell('kick', 2, { dy: 0.9 }));
  expect(await daw.hits()).toEqual([0, 0.5, 1, 2, 3]);
});

/** 置くときに長さを決められる。
 * 決定: 未確認
 */
test('鉛筆モードで押したまま右へドラッグすると長い音が置かれる', async ({ daw }) => {
  await open_lane(daw, drum({ hits: [] }));
  await daw.useTool('pencil');
  await daw.drag(await daw.cell('kick', 0), await daw.cell('kick', 3));
  expect((await daw.track('kick')).hits).toEqual([[0, 60, 1]]);
});

/** 削除は専用の操作にし、置く操作と混ぜない。
 * 決定: ユーザー
 */
test('鉛筆モードで音をクリックしても消えない', async ({ daw }) => {
  await open_lane(daw);
  await daw.useTool('pencil');
  await daw.click(await daw.cell('kick', 0));
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

/** 鉛筆のままでも、まとめて選べる。
 * 決定: 未確認
 */
test('鉛筆モードでシフトドラッグすると範囲選択になる', async ({ daw }) => {
  await open_lane(daw);
  await daw.useTool('pencil');
  await daw.drag(await daw.cell('kick', 2, { dy: 0.9 }), await daw.cell('kick', 9, { dy: 0.9 }), 'Shift');
  expect(await daw.selectedHits()).toEqual([1, 2]);
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

/** 右クリック(2 本指クリック)は削除。
 * 決定: ユーザー(削除の改善)
 */
test('2本指クリックで指した音が消える', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 4), { button: 'right' });
  expect(await daw.hits()).toEqual([0, 2, 3]);
});

/** D キーと同じ規則にする。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('選択中の音を2本指クリックすると選択ごと消える', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 0));
  await daw.click(await daw.cell('kick', 4), 'Shift');
  await daw.click(await daw.cell('kick', 4), { button: 'right' });
  expect(await daw.hits()).toEqual([2, 3]);
});

/** 指した音が選択の外なら、選択は消さない。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('選んでいない音を2本指クリックするとその1音だけが消える', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 0));
  await daw.click(await daw.cell('kick', 8), { button: 'right' });
  expect(await daw.hits()).toEqual([0, 1, 3]);
});

/** ピアノロールと同じ削除の操作。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('音をダブルクリックすると消える', async ({ daw }) => {
  await open_lane(daw);
  await daw.page.mouse.dblclick(...(await daw.cell('kick', 4)));
  await daw.page.waitForTimeout(50);
  expect(await daw.hits()).toEqual([0, 2, 3]);
});

/** 1 回目のクリックでトラックが選ばれても、2 回目で消える。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('選んでいないトラックの音もダブルクリックで消える', async ({ daw }) => {
  await open_lane(daw, drum(), drum({ tid: 'snare', hits: [1, 3], name: 'スネア' }));
  await daw.page.mouse.dblclick(...(await daw.cell('snare', 4)));
  await daw.page.waitForTimeout(50);
  expect(await daw.hits('snare')).toEqual([3]);
});

/** キーボードの Delete でも削除できる。
 * 決定: 未確認
 */
test('Deleteキーで選んだ音が消える', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 0));
  await daw.press('Delete');
  expect(await daw.hits()).toEqual([1, 2, 3]);
});

/** スナップの単位ぶん動かす。
 * 決定: AGENTS.md に記載
 */
test('右矢印キーで選んだ音が後ろへ動く', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 0));
  await daw.press('ArrowRight');
  expect(await daw.hits()).toEqual([0.25, 1, 2, 3]);
});

/** 選択中のドラムトラックの全選択。
 * 決定: 未確認
 */
test('コマンドAでそのトラックの音がすべて選ばれる', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 0));
  await daw.press('Meta+a');
  expect(await daw.selectedHits()).toEqual([0, 1, 2, 3]);
});

/** サイドチェインのレーンも、ドラムと同じ作法で編集する。
 * 決定: 未確認
 */
test('サイドチェインは鉛筆で下げる位置を置ける', async ({ daw }) => {
  await open_lane(daw, sidechain(), melody());
  await daw.useTool('pencil');
  await daw.click(await daw.cell('sc', 8));
  expect((await daw.track('sc')).steps[8]).toEqual('X');
});

/** トラックの行での ⌘+クリックは、そのトラックの小節の選択。
 * 決定: AGENTS.md に記載
 */
test('コマンドクリックでそのトラックの小節が選ばれる', async ({ daw }) => {
  await open_lane(daw);
  await daw.click(await daw.cell('kick', 17), 'Meta');
  expect(await daw.st('bsel', '[x.track, [...x.bars]]')).toEqual(['kick', [1]]);
});

/** 画面の移動のつもりの操作で、曲が変わらないようにする。
 * 決定: ユーザー
 */
test('音の上を2本指スクロールしても強さは変わらない', async ({ daw }) => {
  await open_lane(daw);
  await daw.scroll(await daw.cell('kick', 0), 0, 80);
  await daw.scroll(await daw.cell('kick', 0), 80, 0);
  expect((await daw.track('kick')).hits[0][1]).toEqual(100);
});

/** ⌥ を押したときだけ、ベロシティを 10 刻みで変える。
 * 決定: ユーザー
 */
test('オプションを押してスクロールすると強さが1段変わる', async ({ daw }) => {
  await open_lane(daw);
  await daw.scroll(await daw.cell('kick', 0), 0, 60, 'Alt');
  expect((await daw.track('kick')).hits[0][1]).toEqual(90);
});
