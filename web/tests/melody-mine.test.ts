// melody-mine: 乱数の素材からメロディを掘る(広げる → 絞る → 並べる → 仕上げ)。
import { expect, test, drum, melody, project, range, sorted, type Daw } from './daw';

const C = 'melody-mine';
const CM = [['c', 'minor'], ['c', 'minor'], ['c', 'minor'], ['c', 'minor'], ['c', 'minor'], ['c', 'minor'], ['c', 'minor'], ['c', 'minor']];
const SEMI: Record<string, number> = { c: 0, cs: 1, d: 2, eb: 3, e: 4, f: 5, fs: 6, g: 7, ab: 8, a: 9, bb: 10, b: 11 };
const midi = (n: string) => SEMI[n.replace(/-?\d+$/, '')]! + 12 * (+n.match(/-?\d+$/)![0] + 1);

/** 8 小節・空のメロディの曲 */
const blank = (extra: Record<string, any> = {}) => project([drum(), melody({ notes: [] })], { bars: 8, prog: CM, ...extra });

async function mine(daw: Daw, proj: any = project()) {
  await daw.open(proj, { only: C, track: 'mel' });
}
const material = (daw: Daw): Promise<any[][]> => daw.st('mine', 'x.history[x.at] ?? []');
const shelf = (daw: Daw): Promise<any[]> => daw.st('P', 'x.shelf ?? []');
const btn = async (daw: Daw, selector: string, nth = 0) => { await daw.page.locator(selector).nth(nth).click(); await daw.page.waitForTimeout(30); };
const pickOption = async (daw: Daw, selector: string, value: string) => { await daw.page.locator(selector).selectOption(value); };
const draw = (daw: Daw) => btn(daw, '#mdraw');
/** 素材の bar 小節目(0 始まり)をクリックする */
async function clickBar(daw: Daw, bar: number) {
  const b = await daw.box('.mroll');
  await daw.click([b.x + (bar + .5) / 16 * b.width, b.y + b.height / 2]);
}
/** 準備: 中身の分かっている素材を置く(乱数の代わり) */
async function use(daw: Daw, notes: any[][]) {
  await daw.page.evaluate(n => { const m = window.daw.s.mine; m.history = [n]; m.at = 0; }, notes);
}
/** 準備: 素材の bar 小節目から len 小節を拾う */
async function pickAt(daw: Daw, bar: number, len: 1 | 2) {
  await daw.page.locator('.mmain button', { hasText: `${len}小節` }).click();
  await clickBar(daw, bar);
  await btn(daw, '#mpick');
}
/** 準備: 断片(音は素材の頭の小節から)を作って棚に入れ、置く */
async function placeFragment(daw: Daw, notes: any[][], len: 1 | 2 = 1) {
  await use(daw, notes);
  await pickAt(daw, 0, len);
  await btn(daw, '.frag button.put');
}
const beats = async (daw: Daw) => (await daw.notes()).map(n => n[0]);

/** 準備: 再生位置を bar 小節目(0 始まり)に移す */
async function cursorAt(daw: Daw, bar: number) {
  await daw.page.evaluate(b => { window.daw.s.cursor = b * 16; }, bar);
}

// ---- 開く

/** 下のパネルに 4 つ目のタブを足す。
 * 決定: ユーザー(コンセプトを了承)
 */
test('採掘のタブを押すと素材を引く画面になる', async ({ daw }) => {
  await daw.open(project());
  await btn(daw, '#tabs button', 3);
  expect(await daw.page.locator('#mdraw').isVisible()).toBe(true);
});

// ---- 広げる: 素材を引く

/** まず網を広げて素材を集める。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('引くボタンを押すと16小節の素材ができる', async ({ daw }) => {
  await mine(daw);
  await draw(daw);
  const last = Math.max(...(await material(daw)).map(n => n[0]));
  expect(last).toBeGreaterThanOrEqual(56);
  expect(last).toBeLessThan(64);
});

/** 素材はラフ案で、拾うまで曲に入れない。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('素材を引いても曲の音は変わらない', async ({ daw }) => {
  await mine(daw);
  const before = await daw.notes();
  await draw(daw);
  await daw.saved();
  expect(await daw.notes()).toEqual(before);
  expect(daw.posts('/api/project')).toEqual([]);
});

/** ルールを決めてから乱数を使う。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('キーの音階で引くと音はすべてキーの音階の上にある', async ({ daw }) => {
  await mine(daw);
  await draw(daw);
  expect((await material(daw)).filter(n => ![0, 2, 3, 5, 7, 8, 10].includes(midi(n[1]) % 12))).toEqual([]);
});

/** ルールを決めてから乱数を使う。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('ペンタトニックで引くと音はすべてペンタトニックの上にある', async ({ daw }) => {
  await mine(daw);
  await pickOption(daw, '#mscale', 'penta');
  await draw(daw);
  expect((await material(daw)).filter(n => ![0, 3, 5, 7, 10].includes(midi(n[1]) % 12))).toEqual([]);
});

/** ルールを決めてから乱数を使う。曲の小節数を超える分は、進行を繰り返して使う。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('コードの音で引くと音はすべてその小節のコードの構成音になる', async ({ daw }) => {
  await mine(daw);
  await pickOption(daw, '#mscale', 'chord');
  await draw(daw);
  const chords = [[0, 3, 7], [8, 0, 3], [3, 7, 10], [10, 2, 5]];
  expect((await material(daw)).filter(n => !chords[Math.floor(n[0] / 4) % 4]!.includes(midi(n[1]) % 12))).toEqual([]);
});

/** ルールの 1 つ。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('素材の音はすべて指定した音域に収まる', async ({ daw }) => {
  await mine(daw);
  await pickOption(daw, '#mlo', '67');
  await pickOption(daw, '#mhi', '72');
  await draw(daw);
  expect((await material(daw)).filter(n => midi(n[1]) < 67 || midi(n[1]) > 72)).toEqual([]);
});

/** ルールの 1 つ(対象)。最初は選択中のトラック。ドラムと fx は選べない。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('拾う先のトラックを選ぶと素材はそのトラックの音域で始まる', async ({ daw }) => {
  await mine(daw, project([drum(), melody(), melody({ tid: 'bass', name: 'ベース', kind: 'bass', notes: [] })]));
  await pickOption(daw, '#mtarget', 'bass');
  await draw(daw);
  expect((await material(daw)).filter(n => midi(n[1]) < 36 || midi(n[1]) > 55)).toEqual([]);
  expect(await daw.page.locator('#mtarget option').allTextContents()).toEqual(['メロディ', 'ベース']);
});

/** ゆったりから細かいまで。
 * 決定: 未確認(提案)
 */
test('密度を上げて引くと音の数が増える', async ({ daw }) => {
  await mine(daw);
  await pickOption(daw, '#mdensity', '1');
  await draw(daw);
  const few = (await material(daw)).length;
  await pickOption(daw, '#mdensity', '3');
  await draw(daw);
  expect((await material(daw)).length).toBeGreaterThan(few);
});

/** 乱数のままだと高さが飛びすぎるので、幅を決める。
 * 決定: 未確認(提案)
 */
test('跳躍を小さくして引くと隣り合う音の高さの差が小さくなる', async ({ daw }) => {
  const gap = async () => { const m = (await material(daw)).map(n => midi(n[1])); return m.slice(1).reduce((a, x, i) => a + Math.abs(x - m[i]!), 0) / (m.length - 1); };
  await mine(daw);
  await pickOption(daw, '#mleap', '3');
  await draw(daw);
  const wide = await gap();
  await pickOption(daw, '#mleap', '1');
  await draw(daw);
  expect(await gap()).toBeLessThan(wide);
});

/** 気に入るまで引ける。
 * 決定: 未確認(提案)
 */
test('もう一度引くと別の素材になる', async ({ daw }) => {
  await mine(daw);
  await draw(daw);
  const first = await material(daw);
  await draw(daw);
  expect(await material(daw)).not.toEqual(first);
});

/** さっき良かったフレーズが消えないように、引いた素材を残す(30 回まで)。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('履歴で前の素材に戻ると同じ音が並ぶ', async ({ daw }) => {
  await mine(daw);
  await draw(daw);
  const first = await material(daw);
  await draw(daw);
  await btn(daw, '#mprev');
  expect(await material(daw)).toEqual(first);
});

/** 曲のファイルが外から変わると画面は読み直すので、素材はブラウザに残す。
 * 決定: 未確認(提案)
 */
test('画面を読み直しても素材の履歴が残る', async ({ daw }) => {
  await mine(daw);
  await draw(daw);
  const first = await material(daw);
  await daw.page.reload();
  await daw.page.waitForFunction(() => window.dawReady);
  expect(await material(daw)).toEqual(first);
});

/** 置きたいセクションのコードの上で掘る。素材の 1 小節目 = 再生位置の小節。
 * 決定: 未確認(提案)
 */
test('コードの音で引くと再生位置の小節のコードから使う', async ({ daw }) => {
  await mine(daw);
  await cursorAt(daw, 1);
  await pickOption(daw, '#mscale', 'chord');
  await draw(daw);
  const chords = [[8, 0, 3], [3, 7, 10], [10, 2, 5], [0, 3, 7]];
  expect((await material(daw)).filter(n => !chords[Math.floor(n[0] / 4) % 4]!.includes(midi(n[1]) % 12))).toEqual([]);
});

// ---- 絞る: 1〜2 小節を拾う

/** 耳に引っかかる所だけを切り出す。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('素材の上をクリックするとその小節から始まる枠ができる', async ({ daw }) => {
  await mine(daw);
  await draw(daw);
  await clickBar(daw, 5);
  expect(await daw.st('mine', '[x.start, x.len]')).toEqual([5, 2]);
  expect(await daw.page.locator('.mwin').count()).toBe(1);
});

/** 枠は 1 小節か 2 小節(最初は 2 小節)。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('枠の長さを1小節に変えると枠が縮む', async ({ daw }) => {
  await mine(daw);
  await draw(daw);
  await clickBar(daw, 0);
  const wide = (await daw.box('.mwin')).width;
  await daw.page.locator('.mmain button', { hasText: '1小節' }).click();
  expect((await daw.box('.mwin')).width).toBeLessThan(wide * .6);
});

/** ブラウザの簡易音。聴き比べをすぐできるようにする。
 * 決定: 未確認(提案)
 */
test('試聴を押すと枠の中だけが繰り返し鳴る', async ({ daw }) => {
  await mine(daw, project([melody()], { bpm: 240 }));
  await use(daw, [[0, 'c5', 1, 60], [2, 'eb5', 1, 60], [9, 'g5', 1, 60]]);
  await daw.page.locator('.mmain button', { hasText: '1小節' }).click();
  await clickBar(daw, 0);
  await btn(daw, '#mplay');
  await daw.page.waitForFunction(() => window.daw.s.mine.lap >= 2, undefined, { timeout: 5000 });
  expect(await daw.st('mine', 'x.events.map(e => [e.beat, e.midi])')).toEqual([[0, 72], [2, 75]]);
});

/** 聴き終えたら止める。
 * 決定: 未確認(提案)
 */
test('試聴中にもう一度押すと止まる', async ({ daw }) => {
  await mine(daw);
  await draw(daw);
  await clickBar(daw, 0);
  await btn(daw, '#mplay');
  await btn(daw, '#mplay');
  expect(await daw.st('mine', '[x.playing, x.events.length]')).toEqual([null, 0]);
});

/** 固定する土台と組み合わせて判断する。fx は鳴らない。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('試聴中は曲のドラムとベースも一緒に鳴る', async ({ daw }) => {
  await mine(daw, project([drum(), melody(), melody({ tid: 'bass', name: 'ベース', kind: 'bass', notes: [[0, 'c2', 1]] }), melody({ tid: 'other', name: '別' })]));
  await use(daw, [[0, 'c5', 1, 60]]);
  await clickBar(daw, 0);
  await btn(daw, '#mplay');
  expect(sorted(new Set(await daw.st('mine', 'x.events.map(e => e.tid)') as string[]))).toEqual(['bass', 'kick', 'mel']);
});

/** 曲の頭にドラムがなくても、置きたい所の土台で確かめられる。
 * 決定: 未確認(提案)
 */
test('土台は再生位置の小節のドラムが鳴る', async ({ daw }) => {
  await mine(daw, project([drum({ hits: [5] }), melody()], { bars: 8 }));
  await use(daw, [[0, 'c5', 1, 60]]);
  await clickBar(daw, 0);
  await cursorAt(daw, 1);
  await btn(daw, '#mplay');
  expect(await daw.st('mine', "x.events.filter(e => e.tid === 'kick').map(e => e.beat)")).toEqual([1]);
});

/** 音の並びだけを確かめたいときに使う。
 * 決定: 未確認(提案)
 */
test('土台を外して試聴すると断片だけが鳴る', async ({ daw }) => {
  await mine(daw);
  await use(daw, [[0, 'c5', 1, 60]]);
  await clickBar(daw, 0);
  await btn(daw, '#mbacking');
  await btn(daw, '#mplay');
  expect(await daw.st('mine', 'x.events.map(e => e.tid)')).toEqual(['mel']);
});

/** 採掘中は、本番の再生を使わない。
 * 決定: 未確認(提案)
 */
test('試聴してもSonicPiには何も送らない', async ({ daw }) => {
  await mine(daw);
  await draw(daw);
  await clickBar(daw, 0);
  await btn(daw, '#mplay');
  expect([...daw.posts('/api/play'), ...daw.posts('/api/stop')]).toEqual([]);
});

/** 良かった断片だけを残す。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('拾うを押すと枠の中の音が棚に入る', async ({ daw }) => {
  await mine(daw);
  await use(daw, [[3, 'c5', 1, 60], [4, 'eb5', 1, 60], [11, 'g5', 4, 60], [12, 'c6', 1, 60]]);
  await clickBar(daw, 1);
  await btn(daw, '#mpick');
  expect(await shelf(daw)).toEqual([{ name: '断片1', from: 1, bars: 2, notes: [[0, 'eb5', 1, 60], [7, 'g5', 1, 60]] }]);
});

/** 拾ったものは、残りを捨てても失わない。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('素材を引き直しても棚の断片は残る', async ({ daw }) => {
  await mine(daw);
  await use(daw, [[0, 'c5', 1, 60]]);
  await pickAt(daw, 0, 1);
  await draw(daw);
  expect((await shelf(daw)).map(f => f.name)).toEqual(['断片1']);
});

/** 1 つずつ聴き比べる。
 * 決定: ユーザー(コンセプトを了承)
 */
test('棚の聴くを押すとその断片が鳴る', async ({ daw }) => {
  await mine(daw, project([melody()]));
  await use(daw, [[0, 'c5', 1, 60]]);
  await pickAt(daw, 0, 1);
  await use(daw, [[0, 'g5', 1, 60]]);
  await btn(daw, '.frag button');
  expect(await daw.st('mine', 'x.events.map(e => e.midi)')).toEqual([72]);
});

/** 棚を整理する。
 * 決定: 未確認(提案)
 */
test('棚の断片を消すと棚から消える', async ({ daw }) => {
  await mine(daw);
  await use(daw, [[0, 'c5', 1, 60]]);
  await pickAt(daw, 0, 1);
  await btn(daw, '.frag button.del');
  expect(await shelf(daw)).toEqual([]);
});

/** 次の日に続けられるように、曲の JSON に入れる(daw_codegen.validate が残す)。
 * 決定: 未確認(提案)
 */
test('棚は曲と一緒に保存されて開き直しても残る', async ({ daw }) => {
  await mine(daw);
  await use(daw, [[0, 'c5', 1, 60]]);
  await pickAt(daw, 0, 1);
  await daw.saved();
  await daw.page.reload();
  await daw.page.waitForFunction(() => window.dawReady);
  expect((await shelf(daw)).map(f => f.notes)).toEqual([[[0, 'c5', 1, 60]]]);
});

// ---- 並べる: 繰り返して形にする

/** 反復を聴くと音楽に聞こえる。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('断片を置くと4回繰り返して書き込まれる', async ({ daw }) => {
  await mine(daw, blank());
  await placeFragment(daw, [[0, 'c5', 1, 60], [5, 'eb5', 1, 60]], 2);
  expect(await beats(daw)).toEqual([0, 5, 8, 13, 16, 21, 24, 29]);
});

/** 置く場所は、再生位置で決める。
 * 決定: 未確認(提案)
 */
test('再生位置の小節から書き込まれる', async ({ daw }) => {
  await mine(daw, blank());
  await daw.page.evaluate(() => { window.daw.s.cursor = 35; });   // 3 小節目の途中
  await placeFragment(daw, [[0, 'c5', 1, 60]]);
  expect(await beats(daw)).toEqual([8, 12, 16, 20]);
});

/** 続けて仕上げのボタンを使えるようにする。
 * 決定: 未確認(提案)
 */
test('置いた音は選択された状態になる', async ({ daw }) => {
  await mine(daw, blank());
  await placeFragment(daw, [[0, 'c5', 1, 60]]);
  expect(await daw.selectedNotes()).toBe(4);
});

/** 手で直した音を黙って消さない。
 * 決定: 未確認(提案)
 */
test('置く範囲に音があると確認してから置き換える', async ({ daw }) => {
  await mine(daw, project([melody()], { bars: 8 }));
  await placeFragment(daw, [[0, 'c6', 1, 60]]);
  expect(daw.dialogs.length).toBe(1);
  expect((await daw.notes()).map(n => n[1])).toEqual(['c6', 'c6', 'c6', 'c6']);
});

/** 手で直した音を黙って消さない。
 * 決定: 未確認(提案)
 */
test('置き換えの確認をキャンセルすると元の音が残る', async ({ daw }) => {
  await mine(daw, project([melody()], { bars: 8 }));
  daw.answers = [false];
  await placeFragment(daw, [[0, 'c6', 1, 60]]);
  expect((await daw.notes()).map(n => n[1])).toEqual(['c5', 'eb5', 'g5']);
});

/** 小節数は勝手に増やさない。
 * 決定: 未確認(提案)
 */
test('曲の終わりを超える分は書き込まずに知らせる', async ({ daw }) => {
  await mine(daw, blank({ bars: 4, prog: CM.slice(0, 4) }));
  await placeFragment(daw, [[0, 'c5', 1, 60]], 2);
  expect(await beats(daw)).toEqual([0, 8]);
  expect(await daw.st('P', 'x.bars')).toBe(4);
  expect(await daw.st('msg', 'x.text')).toContain('2 音');
});

/** 4 回目の終わりだけを変えると、1 つのフレーズになる。2 拍という長さは提案。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('末尾を休符にすると4回目の最後の2拍が空く', async ({ daw }) => {
  await mine(daw, blank());
  await pickOption(daw, '#mtail', 'rest');
  await placeFragment(daw, [[0, 'c5', 1, 60], [2, 'eb5', 1, 60]]);
  expect(await beats(daw)).toEqual([0, 2, 4, 6, 8, 10, 12]);
});

/** 4 回目の終わりだけを、別の断片の終わりにする。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('末尾に棚の別の断片を選ぶと4回目の最後の2拍が差し替わる', async ({ daw }) => {
  await mine(daw, blank());
  await use(daw, [[0, 'c5', 1, 60], [2, 'eb5', 1, 60]]);
  await pickAt(daw, 0, 1);
  await use(daw, [[0, 'c6', 1, 60], [3, 'g5', 1, 60]]);
  await pickAt(daw, 0, 1);
  await pickOption(daw, '#mtail', '1');
  await btn(daw, '.frag button.put');
  expect((await daw.notes()).filter(n => n[0] >= 12).map(n => [n[0], n[1]])).toEqual([[12, 'c5'], [15, 'g5']]);
});

/** 試してやめられるようにする。
 * 決定: 未確認(提案)
 */
test('置いた直後に元に戻すと置く前の音に一度で戻る', async ({ daw }) => {
  await daw.open(blank(), { track: 'mel' });
  await btn(daw, '#tabs button', 3);
  await placeFragment(daw, [[0, 'c5', 1, 60]]);
  await daw.settle();
  await daw.press('Meta+z');
  expect(await daw.notes()).toEqual([]);
});

/** 繰り返すとコードが変わって濁ることがある。勝手には直さない(1・3 拍目を見る)。
 * 決定: 未確認(提案)
 */
test('強拍でコードの構成音でない音には印が付く', async ({ daw }) => {
  await daw.open(blank(), { track: 'mel' });
  await btn(daw, '#tabs button', 3);
  await placeFragment(daw, [[0, 'd5', 1, 60], [1, 'f5', 1, 60], [2, 'g5', 1, 60]]);
  expect(await daw.page.locator('#mclash').textContent()).toContain('4');
  await btn(daw, '#tabs button', 0);
  expect(await daw.page.locator('.nt.clash').count()).toBe(4);
});

/** 直すかどうかは人が決める。
 * 決定: 未確認(提案)
 */
test('コードに寄せるを押すと印の付いた音が近い構成音へ動く', async ({ daw }) => {
  await mine(daw, blank());
  await placeFragment(daw, [[0, 'd5', 1, 60], [1, 'f5', 1, 60]]);
  await btn(daw, '#msnap');
  expect((await daw.notes()).slice(0, 2).map(n => n[1])).toEqual(['eb5', 'f5']);
  expect(await daw.page.locator('#mclash').count()).toBe(0);
});

// ---- 仕上げ: 意味づけ(選んだ音に使う)

/** 詰まった所に間(休符)を作る。消し方の規則は提案。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('間引くを押すと拍の頭でない音が1つおきに消える', async ({ daw }) => {
  await mine(daw, blank());
  await placeFragment(daw, [[0, 'c5', .5, 60], [.5, 'eb5', .5, 60], [1, 'g5', .5, 60], [1.5, 'c6', .5, 60]]);
  await btn(daw, '#mthin');
  expect((await beats(daw)).slice(0, 3)).toEqual([0, 1, 1.5]);
  expect((await beats(daw)).length).toBe(12);
});

/** 聴かせたい音を少しだけ強くする。上げ幅は提案。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('強弱を整えるを押すと拍の頭の音のベロシティが20上がる', async ({ daw }) => {
  await mine(daw, blank());
  await placeFragment(daw, [[0, 'c5', .5, 60], [.5, 'eb5', .5, 60]]);
  await btn(daw, '#maccent');
  expect((await daw.track('mel')).notes.slice(0, 2).map((n: any[]) => n[3])).toEqual([80, 60]);
});

/** 安定する音で終わらせる。
 * 決定: ユーザー(広げる → 絞る → 並べる の手順)
 */
test('終わりを整えるを押すと最後の音がコードの根音か3度か5度になる', async ({ daw }) => {
  await mine(daw, blank());
  await placeFragment(daw, [[0, 'd5', 1, 60], [3, 'd5', 1, 60]]);
  await btn(daw, '#mend');
  expect((await daw.notes()).map(n => n[1])).toEqual([...range(7).map(() => 'd5'), 'eb5']);
});

/** 全部の音を一度に変えてしまわない。
 * 決定: 未確認(提案)
 */
test('音を選んでいないと仕上げのボタンは押せない', async ({ daw }) => {
  await mine(daw);
  for (const id of ['#mthin', '#maccent', '#mend']) expect(await daw.page.locator(id).isDisabled()).toBe(true);
});
