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
