// velocity-lane: 音の強さ(ベロシティ)の編集。
import { expect, test, drum, melody, project, type Daw } from './daw';

const C = 'velocity-lane';

/** ベロシティ欄の、beat 拍目の棒の上で、強さ vel の高さの点。
 */
async function at(daw: Daw, beat: any, vel: any) {
  let b = await daw.box('#vlin');
  return [((b.x + 48) + ((beat * 4) * (await daw.rcw()))) + 4, ((b.y + 10) + 70) - ((vel / 120) * 70)];
}

/** 棒の高さがベロシティ。
 * 決定: AGENTS.md に記載
 */
test('音の棒をドラッグすると強さが10刻みで変わる', async ({ daw }) => {
  await daw.open(project([melody()]), { only: C, track: 'mel' });
  await daw.drag(await at(daw, 0, 80), await at(daw, 0, 120));
  expect((await daw.track('mel')).notes[0][3]).toEqual(120);
  expect((await daw.track('mel')).notes[1][3]).toEqual(80);
});

/** ドラムも同じ欄で決める。
 * 決定: AGENTS.md に記載
 */
test('ドラムの棒をドラッグすると強さが変わる', async ({ daw }) => {
  await daw.open(project([drum()]), { only: C, track: 'kick' });
  await daw.drag(await at(daw, 1, 100), await at(daw, 1, 40));
  expect((await daw.track('kick')).hits[1][1]).toEqual(40);
});

/** クレッシェンドを 1 回の操作で描ける。
 * 決定: 未確認
 */
test('横になぞると続けて強さが決まる', async ({ daw }) => {
  await daw.open(project([melody()]), { only: C, track: 'mel' });
  await daw.drag(await at(daw, 0, 30), await at(daw, 2, 30));
  expect((await daw.track('mel')).notes.map((n: any) => n[3])).toEqual([30, 30, 30]);
});

/** 変化のない操作は、履歴に残さない。
 * 決定: ユーザー(欠陥として修正、2026-12-29)
 */
test('棒のない所をクリックしても元に戻す対象は増えない', async ({ daw }) => {
  await daw.open(project([melody()]), { only: C, track: 'mel' });
  await daw.click(await at(daw, 3.5, 60));
  expect(await daw.st('hist', 'x.length')).toEqual(0);
});
