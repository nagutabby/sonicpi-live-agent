// track-header: 選択、M・S、音量、パン、並べ替え、名前と削除。
import { expect, test, drum, melody, project, reverb, sidechain, truthy, type Daw } from './daw';

const C = 'track-header';

function hd(daw: Daw, tid: any) {
  return daw.page.locator(`.hd[data-tid="${tid}"]`);
}

/** 下のエディタの対象になる。
 * 決定: 未確認
 */
test('ヘッダをクリックするとトラックが選ばれる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await hd(daw, 'mel').locator('.nm').click();
  expect(await daw.st('selId')).toEqual('mel');
});

/** 複数のトラックをミュートできる。
 * 決定: AGENTS.md に記載
 */
test('Mでミュートが入る', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await hd(daw, 'kick').locator('button.m').click();
  expect((await daw.track('kick')).mute).toBe(true);
});

/** ソロは 1 つだけ。
 * 決定: AGENTS.md に記載
 */
test('Sを押すとそのトラックがソロになる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await hd(daw, 'mel').locator('button.s').click();
  expect([((await daw.track('kick'))['solo'] ?? false), (await daw.track('mel')).solo]).toEqual([false, true]);
});

/** ソロは 1 つのまま、解除せずに聴く相手を切り替えられる。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('ソロ中にほかのトラックのSを押すとソロが移る', async ({ daw }) => {
  await daw.open(project([drum({ solo: true }), melody()]), { only: C });
  await hd(daw, 'mel').locator('button.s').click();
  expect([(await daw.track('kick')).solo, (await daw.track('mel')).solo]).toEqual([false, true]);
});

/** ソロは聴き方の切り替えで、操作は制限しない。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('ソロ中でもほかのトラックをミュートできる', async ({ daw }) => {
  await daw.open(project([drum({ solo: true }), melody()]), { only: C });
  await hd(daw, 'mel').locator('button.m').click();
  expect((await daw.track('mel')).mute).toBe(true);
});

/** グレーは「今は鳴らない」という印。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('ソロ中はソロでないトラックがグレーになる', async ({ daw }) => {
  await daw.open(project([drum({ solo: true }), melody()]), { only: C });
  expect(await hd(daw, 'mel').getAttribute('class')).toContain('gray');
});

/** 表示は dB、保存は amp。
 * 決定: 未確認
 */
test('フェーダーを0dBにするとampが1になる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await hd(daw, 'kick').locator('input[type=range]').fill('0');
  expect((await daw.track('kick')).voice.amp).toEqual(1);
});

/** dB への変換で値が書き換わらない。
 * 決定: 未確認
 */
test('画面を開いただけではampは変わらない', async ({ daw }) => {
  let p = project([drum()]);
  p.tracks[0].voice.amp = 0.04;
  await daw.open(p, { only: C });
  expect((await daw.track('kick')).voice.amp).toEqual(0.04);
});

/** つまみは上下のドラッグ。
 * 決定: 未確認
 */
test('パンのつまみを上にドラッグすると右に寄る', async ({ daw }) => {
  await daw.open(project(), { only: C });
  let b = await daw.box('.hd[data-tid="kick"] .knob');
  await daw.drag([b.x + 14, b.y + 14], [b.x + 14, b.y - 26]);
  expect((await daw.track('kick')).voice.pan).toEqual(0.5);
});

/** 初期値に戻す操作。
 * 決定: 未確認
 */
test('パンのつまみをダブルクリックすると中央に戻る', async ({ daw }) => {
  let p = project([drum()]);
  p.tracks[0].voice.pan = -0.5;
  await daw.open(p, { only: C });
  await hd(daw, 'kick').locator('.knob').dblclick();
  expect((await daw.track('kick')).voice.pan).toEqual(0);
});

/** 掛け順(fx)にも影響する。
 * 決定: AGENTS.md に記載
 */
test('番号をドラッグするとトラックが並び替わる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await hd(daw, 'mel').locator('.num').dragTo(hd(daw, 'kick'));
  expect(await daw.tids()).toEqual(['mel', 'kick']);
});

/** 名前の変更と削除。
 * 決定: 未確認
 */
test('2本指クリックでトラックのメニューが出る', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await hd(daw, 'kick').locator('.nm').click({ button: 'right' });
  expect(truthy(await daw.page.locator('.pop').getByRole('button', { name: 'トラックを削除' }).isVisible())).toBe(true);
});

/** 24 字まで。
 * 決定: 未確認
 */
test('名前をダブルクリックして変更できる', async ({ daw }) => {
  await daw.open(project(), { only: C });
  daw.answers.push('新しい名前');
  await hd(daw, 'kick').locator('.nm').dblclick();
  expect((await daw.track('kick')).name).toEqual('新しい名前');
});

/** 誤操作を防ぐ確認を出す。
 * 決定: 未確認
 */
test('メニューの削除は確認のうえでトラックを消す', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await hd(daw, 'kick').locator('.nm').click({ button: 'right' });
  await daw.page.getByRole('button', { name: 'トラックを削除' }).click();
  expect(truthy(daw.dialogs)).toBe(true);
  expect(await daw.tids()).toEqual(['mel']);
});

/** fx のトラックは mix。
 * 決定: AGENTS.md に記載
 */
test('エフェクトのスライダーはかかり具合を変える', async ({ daw }) => {
  await daw.open(project([melody(), reverb()]), { only: C });
  await hd(daw, 'verb').locator('input[type=range]').fill('0.8');
  expect((await daw.track('verb')).voice.mix).toEqual(0.8);
});

/** サイドチェインは mix を持たない。
 * 決定: AGENTS.md に記載
 */
test('サイドチェインのスライダーは下げる深さを変える', async ({ daw }) => {
  await daw.open(project([melody(), sidechain()]), { only: C });
  await hd(daw, 'sc').locator('input[type=range]').fill('0.3');
  expect((await daw.track('sc')).voice.params.depth).toEqual(0.3);
});

async function remove_track(daw: Daw, tid: any) {
  await hd(daw, tid).locator('.nm').click({ button: 'right' });
  await daw.page.getByRole('button', { name: 'トラックを削除' }).click();
}

/** 対象が空のエフェクトは全トラックに掛かるので、そのまま残すと音が大きく変わる。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('対象を失うエフェクトは削除の確認で知らせてミュートする', async ({ daw }) => {
  await daw.open(project([drum(), melody(), reverb({ targets: ['mel'] })]), { only: C });
  await remove_track(daw, 'mel');
  expect(daw.dialogs[0]).toContain('リバーブ');
  expect((await daw.track('verb')).mute).toBe(true);
});

/** 残りの対象には、そのまま掛かる。
 * 決定: ユーザー(仕様バグとして修正、2026-12-29)
 */
test('対象がほかに残るエフェクトはミュートしない', async ({ daw }) => {
  await daw.open(project([drum(), melody(), reverb({ targets: ['kick', 'mel'] })]), { only: C });
  await remove_track(daw, 'mel');
  expect(truthy((await daw.track('verb'))['mute'])).toBe(false);
  expect((await daw.track('verb')).targets).toEqual(['kick']);
});
