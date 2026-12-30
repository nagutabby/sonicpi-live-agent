# テスト(仕様書)の書き方

画面(DAW)の仕様は `web/tests/` のテストで書く。テストは **動く仕様書** で、AI エージェントは機能を足す・変える前にこの文書を読み、この形式に合わせる。

テストは Vitest で、Playwright が本物の Google Chrome を動かす(実際のマウス・キー・確認ダイアログで確かめるため)。実行の前に、テスト用の画面を `web/dist-test/` に自動でビルドする。

```bash
cd web                          # 以下は web/ で実行する
pnpm test                       # すべて(約 40 秒。PC の負荷が高いと数分。Google Chrome が要る)
pnpm test piano-roll            # 部品 1 つ
pnpm test -t "空白をクリック"    # 名前で絞る
```

## 構成: 部品ごとに 1 ファイル

| 部品(`web/src/components/`) | テスト(`web/tests/`) |
|---|---|
| `ControlBar.svelte`(再生系・LCD・道具・☰) | `control-bar.test.ts` |
| `Ruler.svelte`(小節・ループ・セクション名) | `ruler.test.ts` |
| `TempoLane.svelte`(テンポの点) | `tempo-lane.test.ts` |
| `ChordTrack.svelte` | `chord-track.test.ts` |
| `TrackHeader.svelte` | `track-header.test.ts` |
| `TrackLane.svelte`(ドラム・サイドチェインの音) | `track-lane.test.ts` |
| `Arrangement.svelte`(上の 4 つを組み立てる) | `arrangement.test.ts` |
| `PianoRoll.svelte` | `piano-roll.test.ts` |
| `VelocityLane.svelte` | `velocity-lane.test.ts` |
| `Inspector.svelte`(左の設定) | `inspector.test.ts` |
| `Library.svelte`(stem・プリセット) | `library.test.ts` |
| `CodePane.svelte` | `code-pane.test.ts` |
| `BottomPanel.svelte`(タブ・高さ) | `bottom-panel.test.ts` |
| `MelodyMine.svelte`(メロディ採掘のタブ) | `melody-mine.test.ts` |

- 部品のテストは、その部品だけを置いた土台(`web/src/harness/`)で動かす: `daw.open(曲, { only: 'piano-roll', track: 'mel' })`。
- **部品をまたぐ動き**(全体のキー、D の削除、⌘Z、拡大、ある部品の操作が別の部品に出ること)は `app.test.ts` に書き、画面全体を開く(`daw.open()`)。
- `components/parts/` は部品の下請けで、使う側の部品のテストで確かめる。
- 部品を足したら、テストファイルと `Harness.svelte` の `MOUNT` も足す(`spec-coverage.test.ts` がファイルの不足を検出する)。

## 書き方

```ts
/** 選択モードは今ある音を直すモードで、空白のクリックは何も置かない。
 * 決定: ユーザー(鉛筆モードと選択モードを分ける)
 */
test('選択モードで空白をクリックしても音は増えない', async ({ daw }) => {
  await daw.open(project(), { only: C });
  await daw.click(await daw.cell('kick', 2));
  expect(await daw.hits()).toEqual([0, 1, 2, 3]);
});
```

1. **1 テスト = 1 操作**。準備 → 操作 1 つ → 結果、の順。「クリックして、さらに D を押す」は 2 つのテストにする。同じ結果の操作が 2 通り(D と Delete)あれば、テストも 2 つ。
2. **テスト名は仕様の 1 文**(日本語)。「どの状態で・何をすると・どうなる」が名前だけで分かるようにする。
3. **直前の `/** */` コメントに意味**。何のための動きか(理由)と、`決定:`(誰が決めたか)を必ず書く。理由を推測で作らない。
   - `決定: ユーザー(…)` … ユーザーが決めた・頼んだ動き。
   - `決定: AGENTS.md に記載` … 説明書に書いてある動き。
   - `決定: 未確認` … 今のコードから書き起こしただけの動き。ユーザーが確認したら書き換える。
4. **「起きないこと」も書く**(音が増えない・消えない・上書きしない)。
5. **結果は曲のデータで確かめる**(`daw.hits()`・`daw.notes()`・`daw.track(id)`・`daw.saved()`・`daw.posts(path)`)。画面の見た目は、見た目が仕様のときだけ。
6. 画面の内部(セレクタや座標の計算)は、`tests/daw.ts` の `Daw` に寄せる。

## 欠陥と、決まっていない仕様

- **欠陥**を見つけたら、直す前に「こうあるべき」を期待値にしたテストを書き、`test.fails(…)` にする(コメントに `欠陥: …` と書く)。直したら `test` に戻す(直ったのに `fails` のままだと、テストが失敗する)。`決定: 未確認(期待する動きの案)` と書き、ユーザーに確認する。
- 良いか悪いか分からない今の動きは、今のとおりにテストを書き、`決定: 未確認(このままでよいかは要確認)` と書く。

## 守ること

- **テストを通すために期待値を書き換えたり、テストを消したりしない。** 仕様を変えるときは、先にテストを直してユーザーに確認する。
- テストは `work/` に触れない。サーバーも Sonic Pi も起動しない(`FakeServer` が API に答える)。**音は鳴らさない。**
- 各テストは新しい画面と新しい曲で始める(前のテストの状態に頼らない)。
- テストで確かめられないもの: 実際の音、実際のトラックパッド、Safari のピンチ、`record_video.py` の録画。これらは「未確認」として伝える。
