// control-bar: 再生系、LCD、道具の切り替え、メニュー。
import { expect, test, melody, project, sorted, truthy, type Daw } from './daw';

const C = 'control-bar';

async function open_bar(daw: Daw, kw: any = {}) {
  await daw.open(kw.proj || project(), { only: C, ...kw });
}

/** 道具はボタンでも切り替える。
 * 決定: ユーザー
 */
test('鉛筆ボタンで鉛筆ツールになる', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#tpen').click();
  expect(await daw.st('tool')).toEqual('pencil');
});

/** 道具は 2 つで、どちらか一方。
 * 決定: ユーザー
 */
test('選択ボタンで選択ツールに戻る', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#tpen').click();
  await daw.page.locator('#tsel').click();
  expect(await daw.st('tool')).toEqual('select');
});

/** トラックを広く見る。
 * 決定: AGENTS.md に記載
 */
test('エディタボタンで下のエディタが隠れる', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#fs').click();
  expect(truthy(await daw.page.evaluate(() => document.body.classList.contains('fs')))).toBe(true);
});

/** ▶ は Sonic Pi にコードを送る。
 * 決定: AGENTS.md に記載
 */
test('再生ボタンで再生位置から曲が送られる', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#play').click();
  await daw.page.waitForTimeout(200);
  let body = daw.posts('/api/play')[0];
  expect([body.start_cell, body.end_cell, body.loop]).toEqual([0, 64, true]);
});

/** 同じボタンで入り切り。
 * 決定: AGENTS.md に記載
 */
test('再生中の再生ボタンで停止する', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#play').click();
  await daw.page.waitForTimeout(200);
  await daw.page.locator('#play').click();
  await daw.page.waitForTimeout(100);
  expect(await daw.st('playing')).toBe(false);
  expect(truthy(daw.posts('/api/stop'))).toBe(true);
});

/** Logic と同じく、止まっていれば頭出し。
 * 決定: 未確認
 */
test('停止中の停止ボタンは先頭へ戻る', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.evaluate(() => { window.daw.s.cursor = 32; });
  await daw.page.locator('#stop').click();
  expect(await daw.st('cursor')).toEqual(0);
});

/** ⏮ は頭出し。
 * 決定: 未確認
 */
test('先頭へボタンで再生位置が先頭になる', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.evaluate(() => { window.daw.s.cursor = 32; });
  await daw.page.locator('#rew').click();
  expect(await daw.st('cursor')).toEqual(0);
});

/** ↻ は繰り返しの入り切り。
 * 決定: 未確認
 */
test('サイクルを切ると繰り返さずに再生する', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#cycle').click();
  await daw.page.locator('#play').click();
  await daw.page.waitForTimeout(200);
  expect(daw.posts('/api/play')[0].loop).toBe(false);
});

/** 1 周がちょうど 1 秒の曲を再生する。
 */
async function play_one_bar(daw: Daw) {
  await daw.page.locator('#play').click();
  await daw.page.waitForTimeout(200);
}

/** 途中で音を切らず、区切りのよいところで止める。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('再生中にサイクルを切ると今の周の終わりで止まる', async ({ daw }) => {
  await open_bar(daw, { proj: { ...project([], { bars: 1 }), ...{ bpm: 240 } } });
  await play_one_bar(daw);
  await daw.page.waitForTimeout(1600);
  await daw.page.locator('#cycle').click();
  expect(await daw.st('playing')).toBe(true);
  expect(daw.posts('/api/loop')).toEqual([{ loop: false }]);
  await daw.page.waitForFunction(() => !window.daw.s.playing);
});

/** サーバー側の停止の予約も取り消して、画面と音をそろえる。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('再生中にサイクルを入れると止まらず繰り返す', async ({ daw }) => {
  await open_bar(daw, { proj: { ...project([], { bars: 1 }), ...{ bpm: 240 } } });
  await daw.page.locator('#cycle').click();
  await play_one_bar(daw);
  await daw.page.locator('#cycle').click();
  await daw.page.waitForTimeout(1800);
  expect(daw.posts('/api/loop')).toEqual([{ loop: true }]);
  expect(await daw.st('playing')).toBe(true);
});

/** LCD の数値を直接打てる。
 * 決定: 未確認
 */
test('BPMを入力して確定するとテンポが変わる', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#bpm').fill('150');
  await daw.page.locator('#bpm').press('Enter');
  expect(await daw.st('P', 'x.bpm')).toEqual(150);
});

/** 空の入力は取り消しとして扱う。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('BPMを空にして確定しても前のテンポのまま', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#bpm').fill('');
  await daw.page.locator('#bpm').press('Enter');
  expect(await daw.st('P', 'x.bpm')).toEqual(120);
});

/** 数値の欄は、上下のドラッグでも変えられる。
 * 決定: 未確認
 */
test('BPMを上にドラッグするとテンポが上がる', async ({ daw }) => {
  await open_bar(daw);
  let b = await daw.box('#bpm');
  await daw.drag([b.x + 20, b.y + 10], [b.x + 20, b.y - 30]);
  expect(await daw.st('P', 'x.bpm')).toEqual(140);
});

/** 40〜240。
 * 決定: AGENTS.md に記載
 */
test('範囲外のBPMは上限に直される', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#bpm').fill('999');
  await daw.page.locator('#bpm').press('Enter');
  expect(await daw.st('P', 'x.bpm')).toEqual(240);
});

/** LCD のキー欄。
 * 決定: 未確認
 */
test('キーの根音を選ぶと曲のキーが変わる', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#kroot').selectOption('g');
  expect(await daw.st('P', 'x.key.root')).toEqual('g');
});

/** 1拍・1/2拍・1/4拍。
 * 決定: AGENTS.md に記載
 */
test('スナップを選ぶと音を動かす単位が変わる', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#snap').selectOption('4');
  expect(await daw.st('snapC')).toEqual(4);
});

/** ＋ － は横のズーム。
 * 決定: AGENTS.md に記載
 */
test('拡大ボタンで横幅が広がる', async ({ daw }) => {
  await open_bar(daw);
  let before = await daw.cw();
  await daw.page.locator('#zin').click();
  expect(await daw.cw()).toBeGreaterThan(before);
});

/** ＋ － は横のズーム。
 * 決定: AGENTS.md に記載
 */
test('縮小ボタンで横幅が狭くなる', async ({ daw }) => {
  await open_bar(daw);
  let before = await daw.cw();
  await daw.page.locator('#zout').click();
  expect(await daw.cw()).toBeLessThan(before);
});

/** 曲・プリセット・並べ替え・ヘルプは ☰ の中。
 * 決定: ユーザー(Logic 風の画面)
 */
test('メニューボタンでメニューが開く', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#menubtn').click();
  expect(truthy(await daw.page.locator('#menu').isVisible())).toBe(true);
});

/** メニューは一時的な表示。
 * 決定: 未確認
 */
test('メニューの外をクリックすると閉じる', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#menubtn').click();
  await daw.click([900, 600]);
  expect(truthy(await daw.page.locator('#menu').isVisible())).toBe(false);
});

/** 曲の切り替え。
 * 決定: AGENTS.md に記載
 */
test('メニューで曲を選ぶとその曲が開く', async ({ daw }) => {
  await open_bar(daw, { projects: [project([], { name: 'other' })] });
  await daw.page.locator('#menubtn').click();
  await daw.page.locator('#proj').selectOption('other');
  await daw.page.waitForTimeout(200);
  expect(await daw.st('P', 'x.name')).toEqual('other');
});

/** 自動保存の待ち時間があっても、編集は失われないはず。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('曲を切り替える直前の編集も元の曲に保存される', async ({ daw }) => {
  await open_bar(daw, { projects: [project([], { name: 'other' })] });
  await daw.page.locator('#bpm').fill('150');
  await daw.page.locator('#bpm').press('Enter');
  await daw.page.locator('#menubtn').click();
  await daw.page.locator('#proj').selectOption('other');
  await daw.page.waitForTimeout(1200);
  expect(daw.server.projects.song.bpm).toEqual(150);
});

/** ひな形から作る。
 * 決定: 未確認
 */
test('新規の曲は入力した名前で保存される', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#menubtn').click();
  daw.answers.push('fresh');
  await daw.page.locator('#new').click();
  expect((await daw.saved('fresh')).name).toEqual('fresh');
});

/** 別の曲を黙って消さない。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('新規の曲で既にある名前を入れても上書きしない', async ({ daw }) => {
  await open_bar(daw, { projects: [project([melody({ name: '残すメロディ' })], { name: 'keep' })] });
  await daw.page.locator('#menubtn').click();
  daw.answers.push('keep');
  await daw.page.locator('#new').click();
  expect((await daw.saved('keep')).tracks.map((t: any) => t.name)).toEqual(['残すメロディ']);
});

/** 曲まるごとの保存。
 * 決定: AGENTS.md に記載
 */
test('プリセット保存でいまの曲がプリセットになる', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#menubtn').click();
  daw.answers.push('型A');
  await daw.page.locator('#psave').click();
  await daw.page.waitForTimeout(200);
  expect(daw.posts('/api/preset')[0].preset.name).toEqual('型A');
});

/** 曲名は変えずに、中身を入れ替える。
 * 決定: AGENTS.md に記載
 */
test('プリセットを選ぶと確認のうえで曲が置き換わる', async ({ daw }) => {
  let preset = { id: 'p1', name: '型A', project: { ...project([melody({ tid: 'solo_mel' })], { bpm: 90 }), ...{ bpm: 90 } } };
  await open_bar(daw, { presets: [preset] });
  await daw.page.locator('#menubtn').click();
  await daw.page.locator('#preset').selectOption('p1');
  expect(truthy(daw.dialogs)).toBe(true);
  expect(await daw.tids()).toEqual(['solo_mel']);
  expect(await daw.st('P', '[x.name, x.bpm]')).toEqual(['song', 90]);
});

/** ドラム→ベース→コード→メロディ→エフェクトの順を保つ。
 * 決定: AGENTS.md に記載
 */
test('昇順ボタンで種類ごとに名前順に並ぶ', async ({ daw }) => {
  await open_bar(daw, { proj: project([melody({ tid: 'm', name: 'い' }), melody({ tid: 'a', name: 'あ' })]) });
  await daw.page.locator('#menubtn').click();
  await daw.page.locator('#sortasc').click();
  expect(await daw.tids()).toEqual(['a', 'm']);
});

/** 操作の案内。
 * 決定: AGENTS.md に記載
 */
test('ショートカット一覧が開く', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#menubtn').click();
  await daw.page.locator('#help').click();
  expect(truthy(await daw.page.locator('.ov').isVisible())).toBe(true);
});

/** 曲を切り替える操作は、どれも直前の編集を失わない。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('新規の曲を作る直前の編集も元の曲に保存される', async ({ daw }) => {
  await open_bar(daw);
  await daw.page.locator('#bpm').fill('150');
  await daw.page.locator('#bpm').press('Enter');
  await daw.page.locator('#menubtn').click();
  daw.answers.push('fresh');
  await daw.page.locator('#new').click();
  await daw.page.waitForTimeout(300);
  expect(daw.server.projects.song.bpm).toEqual(150);
});

async function save_as(daw: Daw, name: any) {
  await daw.page.locator('#menubtn').click();
  daw.answers.push(name);
  await daw.page.locator('#saveas').click();
  await daw.page.waitForTimeout(300);
}

/** 曲名の変更が改名になったので、複製はこの操作で行う。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('別名で保存すると複製ができて元の曲も残る', async ({ daw }) => {
  await open_bar(daw);
  await save_as(daw, 'copy');
  expect(sorted(Object.keys(daw.server.projects))).toEqual(['copy', 'song']);
  expect(await daw.st('P', 'x.name')).toEqual('copy');
});

/** 別の曲を黙って消さない。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('別名で保存で既にある名前を入れても上書きしない', async ({ daw }) => {
  await open_bar(daw, { projects: [project([melody({ name: '残すメロディ' })], { name: 'keep' })] });
  await save_as(daw, 'Keep');
  expect(daw.server.projects.keep.tracks.map((t: any) => t.name)).toEqual(['残すメロディ']);
  expect(await daw.st('P', 'x.name')).toEqual('song');
});

/** 2 小節の曲を、2 小節目から再生する(1 小節がちょうど 1 秒)。
 */
async function play_from_bar_2(daw: Daw) {
  await open_bar(daw, { proj: { ...project([], { bars: 2 }), ...{ bpm: 240 } } });
  await daw.page.evaluate(() => { window.daw.s.cursor = 16; });
  await daw.page.locator('#play').click();
  await daw.page.waitForTimeout(200);
}

/** 2 周目から範囲全体にするために、範囲の頭を伝える。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('途中から再生するときは繰り返しの頭も送る', async ({ daw }) => {
  await play_from_bar_2(daw);
  let body = daw.posts('/api/play')[0];
  expect([body.start_cell, body.end_cell, body.loop_from]).toEqual([16, 32, 0]);
});

/** 繰り返すのは、再生位置の後ろだけでなく範囲全体。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('途中から再生したサイクルの2周目は範囲の頭へ戻る', async ({ daw }) => {
  await play_from_bar_2(daw);
  await daw.page.waitForFunction(() => document.querySelector('#time')!.textContent!.startsWith('1.'), { timeout: 3000 });
});

/** 1 周目が短くても、今の周の終わりで止める。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('2周目でサイクルを切ると範囲の終わりまで鳴る', async ({ daw }) => {
  await play_from_bar_2(daw);
  await daw.page.waitForTimeout(1600);
  await daw.page.locator('#cycle').click();
  await daw.page.waitForTimeout(800);
  expect(await daw.st('playing')).toBe(true);
  await daw.page.waitForFunction(() => !window.daw.s.playing);
});
