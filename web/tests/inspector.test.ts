// inspector: 選んだトラックの音色・音量・パン・エフェクトの設定。
import { expect, test, drum, melody, project, reverb, type Daw } from './daw';

const C = 'inspector';

function slider(daw: Daw, label: any) {
  return daw.page.locator('.settings label').filter({ hasText: label }).locator('input');
}

async function open_mel(daw: Daw) {
  await daw.open(project([drum(), melody()]), { only: C, track: 'mel' });
}

/** 検索・分類つきの一覧から選ぶ。
 * 決定: AGENTS.md に記載
 */
test('音色を選び直せる', async ({ daw }) => {
  await open_mel(daw);
  await daw.page.getByTitle('音色を選ぶ').click();
  await daw.page.locator('.spop input').fill('tb303');
  await daw.page.locator('.spop .srow').first().click();
  expect((await daw.track('mel')).voice.name).toEqual('tb303');
});

/** -1〜1。
 * 決定: AGENTS.md に記載
 */
test('定位のスライダーでパンが変わる', async ({ daw }) => {
  await open_mel(daw);
  await slider(daw, '定位 pan').fill('0.5');
  expect((await daw.track('mel')).voice.pan).toEqual(0.5);
});

/** 20〜130。
 * 決定: AGENTS.md に記載
 */
test('明るさのスライダーでcutoffが変わる', async ({ daw }) => {
  await open_mel(daw);
  await slider(daw, '明るさ cutoff').fill('70');
  expect((await daw.track('mel')).voice.cutoff).toEqual(70);
});

/** 立ち上がりと余韻の型。
 * 決定: AGENTS.md に記載
 */
test('音の形を選べる', async ({ daw }) => {
  await open_mel(daw);
  await daw.page.locator('.settings label').filter({ hasText: '音の形' }).locator('select').selectOption('pad');
  expect((await daw.track('mel')).voice.env).toEqual('pad');
});

/** 見分けるための色。
 * 決定: AGENTS.md に記載
 */
test('色を変えるとトラックの色になる', async ({ daw }) => {
  await open_mel(daw);
  await daw.page.locator('.settings input[type=color]').fill('#00ff00');
  expect((await daw.track('mel')).color).toEqual('#00ff00');
});

/** 掛ける相手を選ぶ。
 * 決定: AGENTS.md に記載
 */
test('エフェクトの対象を外すと一覧から消える', async ({ daw }) => {
  await daw.open(project([drum(), melody(), reverb({ targets: ['kick', 'mel'] })]), { only: C, track: 'verb' });
  await daw.page.locator('.settings label').filter({ hasText: 'キック' }).locator('input').uncheck();
  expect((await daw.track('verb')).targets).toEqual(['mel']);
});

/** 種類ごとに項目が違う。
 * 決定: 未確認
 */
test('エフェクトの種類を変えるとパラメータも初期値になる', async ({ daw }) => {
  await daw.open(project([melody(), reverb()]), { only: C, track: 'verb' });
  await daw.page.locator('.settings label').filter({ hasText: 'エフェクト' }).locator('select').selectOption('echo');
  expect((await daw.track('verb')).voice.name).toEqual('echo');
  expect((await daw.track('verb')).voice.params).toHaveProperty('phase');
});

async function open_noise(daw: Daw, track: any = melody()) {
  await daw.open(project([track]), { only: C, track: track.id });
  await daw.page.getByTitle('音色を選ぶ').click();
  await daw.page.locator('.spop input').fill('noise_eq');
  await daw.page.locator('.spop .srow').first().click();
}
const field = (daw: Daw, label: string) => daw.page.getByLabel(label, { exact: true });

/** ノイズから音を作る音色。選んだだけで鳴るように、倍音 3 本の帯域が入る。
 * 決定: ユーザー(ホワイトノイズを EQ で削って音源を作れるようにする)。既定の帯域は未確認
 */
test('音色にnoise_eqを選ぶと帯域が入り明るさが全開になる', async ({ daw }) => {
  await open_noise(daw);
  const v = (await daw.track('mel')).voice;
  expect(v.bands.map((b: any) => b.freq)).toEqual([1, 2, 3]);
  expect(v.cutoff).toEqual(130);
});

/** ドラムは、高い帯域だけを残した短い音(ハット)から始める。
 * 決定: 未確認
 */
test('ドラムでnoise_eqを選ぶとハイパスと長さが入る', async ({ daw }) => {
  await open_noise(daw, drum());
  const v = (await daw.track('kick')).voice;
  expect([v.bands, v.eq[0].type, v.decay]).toEqual([[], 'highpass', 0.08]);
});

/** Q は帯域の狭さ。大きいほど音程がはっきりする。
 * 決定: ユーザー(EQ で音を作る)
 */
test('帯域のQを変えると音色に反映される', async ({ daw }) => {
  await open_noise(daw);
  await field(daw, '帯域1 Q').fill('80');
  await field(daw, '帯域1 Q').blur();
  expect((await daw.track('mel')).voice.bands[0].q).toEqual(80);
});

/** サーバーと同じ範囲に収めて、画面の値と鳴る値を揃える。
 * 決定: 未確認
 */
test('範囲を超える数値は上限になる', async ({ daw }) => {
  await open_noise(daw);
  await field(daw, '帯域1 Q').fill('999');
  await field(daw, '帯域1 Q').blur();
  expect((await daw.track('mel')).voice.bands[0].q).toEqual(200);
});

/** 倍音を足して音色を変える。
 * 決定: ユーザー(EQ で音を作る)
 */
test('帯域を足せる', async ({ daw }) => {
  await open_noise(daw);
  await daw.page.getByRole('button', { name: '＋ 帯域' }).click();
  expect((await daw.track('mel')).voice.bands.length).toEqual(4);
});

/** 帯域をすべて消すと、ノイズそのものになる。
 * 決定: ユーザー(EQ で音を作る)
 */
test('帯域を削除できる', async ({ daw }) => {
  await open_noise(daw);
  await daw.page.getByTitle('帯域2を削除').click();
  expect((await daw.track('mel')).voice.bands.map((b: any) => b.freq)).toEqual([1, 3]);
});

/** 抽出したあとの音を、まとめて整える。
 * 決定: ユーザー(EQ で音を作る)
 */
test('仕上げのEQを足せる', async ({ daw }) => {
  await open_noise(daw);
  await daw.page.getByRole('button', { name: '＋ EQ' }).click();
  expect((await daw.track('mel')).voice.eq).toEqual([{ type: 'peak', freq: 1000, q: 1, gain: 6 }]);
});

/** ローパス・ハイパスなどを選ぶ。
 * 決定: ユーザー(EQ で音を作る)
 */
test('EQの種類を選べる', async ({ daw }) => {
  await open_noise(daw, drum());
  await field(daw, 'EQ1 種類').selectOption('lowpass');
  expect((await daw.track('kick')).voice.eq[0].type).toEqual('lowpass');
});

/** ノイズの音色を持たないシンセには、EQ の欄を出さない。
 * 決定: 未確認
 */
test('ほかの音色ではEQの欄が出ない', async ({ daw }) => {
  await open_mel(daw);
  expect(await daw.page.locator('.noise').count()).toEqual(0);
});
