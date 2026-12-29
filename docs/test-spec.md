# テスト(仕様書)の書き方

画面(DAW)の仕様は `tests/ui/` のテストで書く。テストは **動く仕様書** で、AI エージェントは機能を足す・変える前にこの文書を読み、この形式に合わせる。

```bash
uv run pytest tests/ui -q                      # すべて(約 70 秒。Google Chrome が要る)
uv run pytest tests/ui/test_piano_roll.py -q   # 部品 1 つ
uv run pytest tests/ui --runxfail              # 欠陥(xfail)が、どう失敗するかを見る
```

## 構成: 部品ごとに 1 ファイル

| 部品(`scripts/daw_static/components/`) | テスト(`tests/ui/`) |
|---|---|
| `control-bar.js`(再生系・LCD・道具・☰) | `test_control_bar.py` |
| `ruler.js`(小節・ループ・セクション名) | `test_ruler.py` |
| `chord-track.js` | `test_chord_track.py` |
| `track-header.js` | `test_track_header.py` |
| `track-lane.js`(ドラム・サイドチェインの音) | `test_track_lane.py` |
| `arrangement.js`(上の 4 つを組み立てる) | `test_arrangement.py` |
| `piano-roll.js` | `test_piano_roll.py` |
| `velocity-lane.js` | `test_velocity_lane.py` |
| `inspector.js`(左の設定) | `test_inspector.py` |
| `library.js`(stem・プリセット) | `test_library.py` |
| `code-pane.js` | `test_code_pane.py` |
| `bottom-panel.js`(タブ・高さ) | `test_bottom_panel.py` |

- 部品のテストは、その部品だけを置いた土台(`tests/ui/harness.html`)で動かす: `daw.open(曲, only="piano-roll", track="mel")`。
- **部品をまたぐ動き**(全体のキー、D の削除、⌘Z、拡大、ある部品の操作が別の部品に出ること)は `test_app.py` に書き、画面全体を開く(`daw.open()`)。
- 部品を足したら、テストファイルと `harness.html` の `MOUNT` も足す(`test_spec_coverage.py` がファイルの不足を検出する)。

## 書き方

```python
def test_選択モードで空白をクリックしても音は増えない(daw):
    """選択モードは今ある音を直すモードで、空白のクリックは何も置かない。
    決定: ユーザー(鉛筆モードと選択モードを分ける)
    """
    daw.open(project(), only=C)
    daw.click(daw.cell("kick", 2))
    assert daw.hits() == [0, 1, 2, 3]
```

1. **1 テスト = 1 操作**。準備 → 操作 1 つ → 結果、の順。「クリックして、さらに D を押す」は 2 つのテストにする。同じ結果の操作が 2 通り(D と Delete)あれば、テストも 2 つ。
2. **テスト名は仕様の 1 文**(日本語)。「どの状態で・何をすると・どうなる」が名前だけで分かるようにする。
3. **docstring に意味**。何のための動きか(理由)と、`決定:`(誰が決めたか)を必ず書く。理由を推測で作らない。
   - `決定: ユーザー(…)` … ユーザーが決めた・頼んだ動き。
   - `決定: AGENTS.md に記載` … 説明書に書いてある動き。
   - `決定: 未確認` … 今のコードから書き起こしただけの動き。ユーザーが確認したら書き換える。
4. **「起きないこと」も書く**(音が増えない・消えない・上書きしない)。
5. **結果は曲のデータで確かめる**(`daw.hits()`・`daw.notes()`・`daw.track(id)`・`daw.saved()`・`daw.posts(path)`)。画面の見た目は、見た目が仕様のときだけ。
6. 画面の内部(セレクタや座標の計算)は、`conftest.py` の `daw` に寄せる。

## 欠陥と、決まっていない仕様

- **欠陥**を見つけたら、直す前に「こうあるべき」を期待値にしたテストを書き、`@pytest.mark.xfail(strict=True, reason="欠陥: …")` を付ける。直したら印を外す(直ったのに印が残っていると、テストが失敗する)。`決定: 未確認(期待する動きの案)` と書き、ユーザーに確認する。
- 良いか悪いか分からない今の動きは、今のとおりにテストを書き、`決定: 未確認(このままでよいかは要確認)` と書く。

## 守ること

- **テストを通すために期待値を書き換えたり、テストを消したりしない。** 仕様を変えるときは、先にテストを直してユーザーに確認する。
- テストは `work/` に触れない。サーバーも Sonic Pi も起動しない(`FakeServer` が API に答える)。**音は鳴らさない。**
- 各テストは新しい画面と新しい曲で始める(前のテストの状態に頼らない)。
- テストで確かめられないもの: 実際の音、実際のトラックパッド、Safari のピンチ、`record_video.py` の録画。これらは「未確認」として伝える。
