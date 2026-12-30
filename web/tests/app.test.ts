// app: 部品をまたぐ動き(全体のキー操作、削除の D キー、元に戻す、拡大、部品どうしの反映)。
import { expect, test, drum, melody, project, range, reverb, truthy, type Daw } from './daw';
import { generate } from './codegen';

// ---- キー操作

/** 左手だけで切り替える。
 * 決定: ユーザー
 */
test('Tで道具が切り替わる', async ({ daw }) => {
  await daw.open();
  await daw.press('t');
  expect(await daw.st('tool')).toEqual('pencil');
});

/** 再生と停止のキー。
 * 決定: AGENTS.md に記載
 */
test('スペースで再生が始まる', async ({ daw }) => {
  await daw.open();
  await daw.press('Space');
  await daw.page.waitForTimeout(200);
  expect(truthy(daw.posts('/api/play'))).toBe(true);
});

/** 入力欄に文字を打っているとき以外、ショートカットは効くはず。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('音量を調整した直後でもスペースで再生できる', async ({ daw }) => {
  await daw.open();
  await daw.page.locator('.hd[data-tid="kick"] input[type=range]').click();
  await daw.press('Space');
  await daw.page.waitForTimeout(200);
  expect(truthy(daw.posts('/api/play'))).toBe(true);
});

/** 繰り返しの入り切り。
 * 決定: 未確認
 */
test('Cでサイクルが切り替わる', async ({ daw }) => {
  await daw.open();
  await daw.press('c');
  expect(await daw.page.locator('#loop').isChecked()).toBe(false);
});

/** 頭出し。
 * 決定: 未確認
 */
test('Returnで先頭へ戻る', async ({ daw }) => {
  await daw.open();
  await daw.page.locator('.rr .bn').nth(2).click();
  await daw.page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await daw.press('Enter');
  expect(await daw.st('cursor')).toEqual(0);
});

/** F でも同じ。
 * 決定: 未確認
 */
test('Eで下のエディタが隠れる', async ({ daw }) => {
  await daw.open();
  await daw.press('e');
  expect(truthy(await daw.page.evaluate(() => document.body.classList.contains('fs')))).toBe(true);
});

/** 選択を外すキー。
 * 決定: AGENTS.md に記載
 */
test('Escで音の選択が解除される', async ({ daw }) => {
  await daw.open();
  await daw.click(await daw.cell('kick', 0));
  await daw.press('Escape');
  expect(await daw.selectedHits()).toEqual([]);
});

/** 重ねて出た画面は Esc で閉じる。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('Escでショートカット一覧が閉じる', async ({ daw }) => {
  await daw.open();
  await daw.page.locator('#menubtn').click();
  await daw.page.locator('#help').click();
  await daw.press('Escape');
  expect(await daw.page.locator('.ov').count()).toEqual(0);
});

/** 前面の画面だけが操作を受ける。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('ダイアログを開いている間は後ろの曲が変わらない', async ({ daw }) => {
  await daw.open();
  await daw.click(await daw.cell('kick', 0));
  await daw.page.locator('#menubtn').click();
  await daw.page.locator('#help').click();
  await daw.press('Delete');
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

// ---- D キー

/** 選ばずに消せる。
 * 決定: ユーザー
 */
test('Dでポインタの下の音が消える', async ({ daw }) => {
  await daw.open();
  await daw.hover(await daw.cell('kick', 4));
  await daw.press('d');
  expect(await daw.hits()).toEqual([0, 2, 3]);
});

/** 置いた直後の自動選択が、意図せず消えないようにする。
 * 決定: 未確認(提案から変えた点)
 */
test('Dは指している音を選択より優先する', async ({ daw }) => {
  await daw.open();
  await daw.click(await daw.cell('kick', 0));
  await daw.hover(await daw.cell('kick', 4));
  await daw.press('d');
  expect(await daw.hits()).toEqual([0, 2, 3]);
});

/** キーだけでも消せる。
 * 決定: ユーザー
 */
test('ポインタの下に音がなければDは選択中の音を消す', async ({ daw }) => {
  await daw.open();
  await daw.click(await daw.cell('kick', 0));
  await daw.hover(await daw.cell('kick', 40));
  await daw.press('d');
  expect(await daw.hits()).toEqual([1, 2, 3]);
});

/** クリックなしでまとめて消す。
 * 決定: ユーザー
 */
test('Dを押したままなぞると通った音が消える', async ({ daw }) => {
  await daw.open();
  await daw.hover(await daw.cell('kick', 2, { dy: 0.1 }));
  await daw.page.keyboard.down('d');
  await daw.hover(await daw.cell('kick', 2));
  await daw.hover(await daw.cell('kick', 14));
  await daw.page.keyboard.up('d');
  expect(await daw.hits()).toEqual([0]);
});

/** 1 回の押下が 1 つの操作。
 * 決定: 未確認
 */
test('なぞって消した分は1回の元に戻すで全部戻る', async ({ daw }) => {
  await daw.open();
  await daw.hover(await daw.cell('kick', 0));
  await daw.page.keyboard.down('d');
  await daw.page.waitForTimeout(700);
  await daw.hover(await daw.cell('kick', 14));
  await daw.page.keyboard.up('d');
  await daw.press('Meta+z');
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

// ---- 元に戻す

/** 曲全体の取り消し。
 * 決定: AGENTS.md に記載
 */
test('コマンドZで直前の操作が戻る', async ({ daw }) => {
  await daw.open();
  await daw.click(await daw.cell('kick', 0), { button: 'right' });
  await daw.press('Meta+z');
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

/** 戻しすぎたら進める。
 * 決定: AGENTS.md に記載
 */
test('コマンドシフトZでやり直せる', async ({ daw }) => {
  await daw.open();
  await daw.click(await daw.cell('kick', 0), { button: 'right' });
  await daw.press('Meta+z');
  await daw.press('Meta+Shift+z');
  expect(await daw.hits()).toEqual([1, 2, 3]);
});

/** まとめるのはドラッグなど 1 つの操作の中だけにするべき。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('すばやく2回操作しても元に戻すのは1つずつ', async ({ daw }) => {
  await daw.open();
  await daw.click(await daw.cell('kick', 0), { button: 'right' });
  await daw.click(await daw.cell('kick', 4), { button: 'right' });
  await daw.press('Meta+z');
  expect(await daw.hits()).toEqual([1, 2, 3]);
});

// ---- 小節のコピー

/** ⌘+クリックで選んで ⌘C ⌘V。
 * 決定: AGENTS.md に記載
 */
test('小節をコピーして別の小節に貼り付ける', async ({ daw }) => {
  await daw.open();
  await daw.page.locator('.rr .bn').nth(0).click({ modifiers: ['Meta'] });
  await daw.press('Meta+c');
  await daw.page.locator('.rr .bn').nth(1).click();
  await daw.press('Meta+v');
  expect(await daw.hits()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
});

/** 後から選んだものがコピーの対象。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('音を選んだあとでも小節を選んでコピーすれば小節がコピーされる', async ({ daw }) => {
  await daw.open(null, { track: 'mel' });
  await daw.click(await daw.note(0));
  await daw.page.locator('.rr .bn').nth(0).click({ modifiers: ['Meta'] });
  await daw.press('Meta+c');
  expect(await daw.st('lastCopy')).toEqual('bars');
});

/** 起きていないことを成功と言わない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('種類の違うトラックに貼ると貼れないと知らせる', async ({ daw }) => {
  await daw.open();
  await daw.click(await daw.cell('kick', 1), 'Meta');
  await daw.press('Meta+c');
  await daw.page.locator('.lane[data-tid="mel"]').click({ modifiers: ['Meta'], position: { x: 5, y: 20 } });
  await daw.press('Meta+v');
  expect(await daw.page.locator('#msg').textContent()).not.toContain('貼り付けました');
});

/** ピアノロールと同じ操作がドラムでも使えるはず。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('ドラムの音もコマンドDで複製できる', async ({ daw }) => {
  await daw.open(project([drum({ hits: [0] })]));
  await daw.click(await daw.cell('kick', 0));
  await daw.press('Meta+d');
  expect((await daw.hits()).length).toEqual(2);
});

/** 削除の対象は、いま扱っているトラックだけ。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('ほかのトラックを選ぶと前の音の選択は解除される', async ({ daw }) => {
  await daw.open();
  await daw.click(await daw.cell('kick', 0));
  await daw.selectTrack('mel');
  await daw.press('Delete');
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

// ---- 部品どうしの反映

/** 同じ値を表す 2 か所は一致するはず。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('左の定位を変えるとヘッダのつまみも変わる', async ({ daw }) => {
  await daw.open(null, { track: 'mel' });
  await daw.page.locator('.settings label').filter({ hasText: '定位 pan' }).locator('input').fill('1');
  expect((await daw.page.locator('.hd[data-tid="mel"] .knob').getAttribute('title'))!.split('。')[0]).toContain('1');
});

/** 画面の見た目と、実際に鳴る音は一致するはず。ソロはミュートより優先して鳴る。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('鳴るトラックはグレーにならない', async ({ daw }) => {
  await daw.open(project([drum({ mute: true }), melody()]));
  await daw.page.locator('.hd[data-tid="kick"] button.s').click();
  expect(await generate(await daw.st('P'))).toContain('live_loop :kick');
  expect(await daw.page.locator('.hd[data-tid="kick"]').getAttribute('class')).not.toContain('gray');
});

/** ソロで聴きながら、ほかのパートも直せる。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('ソロ中もほかのトラックに音を置ける', async ({ daw }) => {
  await daw.open();
  await daw.page.locator('.hd[data-tid="mel"] button.s').click();
  await daw.useTool('pencil');
  await daw.click(await daw.cell('kick', 2, { dy: 0.9 }));
  expect(await daw.hits()).toEqual([0, 0.5, 1, 2, 3]);
});

/** 空の対象は「全トラック」の意味なので、削除で空になってはいけない。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('対象を消したエフェクトは全トラックに掛からない', async ({ daw }) => {
  await daw.open(project([drum(), melody(), reverb({ targets: ['mel'] })]));
  await daw.page.locator('.hd[data-tid="mel"] .nm').click({ button: 'right' });
  await daw.page.getByRole('button', { name: 'トラックを削除' }).click();
  expect(await generate(await daw.saved())).not.toContain('with_fx :reverb');
});

// ---- 拡大

/** トラックパッドの標準の操作(ブラウザには Ctrl+ホイールとして届く)。
 * 決定: ユーザー
 */
test('ピンチで横に拡大する', async ({ daw }) => {
  await daw.open();
  let before = await daw.cw();
  for (const _ of range(4)) {
    await daw.scroll(await daw.cell('kick', 8), 0, -10, 'Control');
  }
  expect(await daw.cw()).toBeGreaterThan(before);
});

/** 以前は幅が変わらない不具合があった。
 * 決定: ユーザー
 */
test('ピンチはピアノロールも拡大する', async ({ daw }) => {
  await daw.open(null, { track: 'mel' });
  let before = await daw.rcw();
  let b = await daw.box('#roll');
  for (const _ of range(4)) {
    await daw.scroll([b.x + 300, b.y + 60], 0, -10, 'Control');
  }
  expect(await daw.rcw()).toBeGreaterThan(before);
});

// ---- 録画

/** record_video.py はページの題名で開始と終了を知る。
 * 決定: AGENTS.md に記載
 */
test('録画用のURLは自動で再生して終了を知らせる', async ({ daw }) => {
  let p = project([], { bars: 1 });
  p.bpm = 240;
  await daw.open(p, { query: '?rec=1&project=song&bar=0&bars=1' });
  await daw.page.waitForFunction(() => document.title === 'REC_PLAYING');
  await daw.page.waitForFunction(() => document.title === 'REC_END');
});

/** 前面の画面だけが操作を受ける。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('ダイアログを開いている間はDキーでも後ろの曲が変わらない', async ({ daw }) => {
  await daw.open();
  await daw.hover(await daw.cell('kick', 0));
  let xy = await daw.cell('kick', 0);
  await daw.page.locator('#menubtn').click();
  await daw.page.locator('#help').click();
  await daw.hover(xy);
  await daw.press('d');
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});

/** 後ろの画面のショートカットは効かない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('ダイアログを開いている間はスペースで再生しない', async ({ daw }) => {
  await daw.open();
  await daw.page.locator('#menubtn').click();
  await daw.page.locator('#help').click();
  await daw.press('Space');
  await daw.page.waitForTimeout(200);
  expect(truthy(daw.posts('/api/play'))).toBe(false);
});

/** 重ねて出た画面は、入力欄にいても Esc で閉じる。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('Escでstemの編集画面が閉じる', async ({ daw }) => {
  await daw.open();
  await daw.page.locator('#tabs button').nth(1).click();
  await daw.page.getByRole('button', { name: '＋ 新しい stem を作る' }).click();
  await daw.page.locator('.ovp input[type=text]').first().click();
  await daw.press('Escape');
  expect(await daw.page.locator('.ov').count()).toEqual(0);
});

/** 選び終わった欄は、キー入力を受け続けない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('選択欄で選んだ直後でもTで道具が切り替わる', async ({ daw }) => {
  await daw.open();
  await daw.page.locator('#snap').focus();
  await daw.page.locator('#snap').selectOption('4');
  await daw.press('t');
  expect(await daw.st('tool')).toEqual('pencil');
});

/** 選んだ範囲の長さを拍に切り上げて後ろに置くので、拍からずれない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('ドラムの複数の音の複製は次の拍にそろう', async ({ daw }) => {
  await daw.open(project([drum({ hits: [0, 1, 2, 3] })]));
  await daw.click(await daw.cell('kick', 0));
  await daw.press('Meta+a');
  await daw.press('Meta+d');
  expect(await daw.hits()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
});

/** 今ある音を黙って消さない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('ドラムの複製は音がある場所を上書きしない', async ({ daw }) => {
  await daw.open(project([drum({ hits: [0, 1] })]));
  await daw.click(await daw.cell('kick', 0));
  await daw.press('Meta+d');
  expect(await daw.hits()).toEqual([0, 1]);
});

/** 同じ値を表す 2 か所は一致する。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('左のかかり具合を変えるとヘッダのスライダーも変わる', async ({ daw }) => {
  await daw.open(project([melody(), reverb()]));
  await daw.selectTrack('verb');
  await daw.page.locator('.settings label').filter({ hasText: 'かかり具合 mix' }).locator('input').fill('0.9');
  expect(await daw.page.locator('.hd[data-tid="verb"] input[type=range]').inputValue()).toEqual('0.9');
});

/** チェックボックスの操作ではなく、再生のキーとして受ける。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('チェックを触った直後のスペースは再生してチェックは変わらない', async ({ daw }) => {
  await daw.open(project([drum(), melody(), reverb({ targets: ['kick', 'mel'] })]));
  await daw.selectTrack('verb');
  await daw.page.locator('.settings label').filter({ hasText: 'キック' }).locator('input').click();
  await daw.press('Space');
  await daw.page.waitForTimeout(200);
  expect(truthy(daw.posts('/api/play'))).toBe(true);
  expect((await daw.track('verb')).targets).toEqual(['mel']);
});

/** 矢印キーは、触っているスライダーの調整に使う。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('スライダーを触った直後の矢印キーは音を動かさない', async ({ daw }) => {
  await daw.open(null, { track: 'mel' });
  await daw.click(await daw.note(0));
  await daw.page.locator('.settings label').filter({ hasText: '明るさ cutoff' }).locator('input').focus();
  await daw.press('ArrowRight');
  expect((await daw.notes())[0][0]).toEqual(0);
});

// テンポの点(D と ⌘Z は全体のキーなので、ここで確かめる)
/** 拍の位置にあたる、テンポの段の画面上の点 */
async function tempoAt(daw: Daw, beat: number) {
  const box = (await daw.page.locator('.tl').boundingBox())!;
  return { x: box.x + box.width / (4 * 4 * 4) * beat * 4 + 1, y: box.y + box.height / 2 };
}
const tempoPoints = (daw: Daw) => daw.st('P', 'x.tempo ?? []');
const withTempo = (tempo: number[][]) => project([], { tempo });

/** 削除の操作は、音と同じにする。
 * 決定: ユーザー(テンポトラックの仕様を確認、2026-12-30)
 */
test('点の上で D を押すと消える', async ({ daw }) => {
  await daw.open(withTempo([[4, 100]]));
  const p = await tempoAt(daw, 4);
  await daw.page.mouse.move(p.x, p.y);
  await daw.page.keyboard.press('d');
  expect(await tempoPoints(daw)).toEqual([]);
});

/** 打ち込みの試行錯誤を戻せるようにする。
 * 決定: AGENTS.md に記載(⌘Z)
 */
test('点を消したあと ⌘Z で戻る', async ({ daw }) => {
  await daw.open(withTempo([[4, 100]]));
  await daw.page.locator('.tl .tp').click({ button: 'right' });
  await daw.page.keyboard.press('Meta+z');
  expect(await tempoPoints(daw)).toEqual([[4, 100]]);
});
