# sonicpi-live-agent

[Sonic Pi](https://sonic-pi.net) でライブコーディングして曲を作る人を支援する **AI エージェント用リポジトリ**です。
ユーザーがコードを書き、エージェントが

1. **現在の音を改善**する小さな案を出し、
2. **次の音(ステム)**をコードで提示し、
3. 最後に**全体レビュー**する

という流れで、「なぜそう聞こえるか」を理論と数値で学べます。決めるのは常にユーザーです。

- エージェント向けルール: [AGENTS.md](AGENTS.md)(`CLAUDE.md` から参照)
- **制作スタイルは2つ**: ① 自分でコードを書く(AI は提案と解説)/ ② AI がコードを書く(あなたは聴いて方向を決める)。最初に選び、途中で切り替えられます。
- 案は**5つ**出し、あなたが選んだ案は、音楽理論に基づく意味と使った技法・用語を [docs/learning-log.md](docs/learning-log.md) に残します(`uv run scripts/learning_log.py search <語>` で検索)。
- 曲が単調にならないよう、**セクションごとのコード進行と内容を、完成までに必ず聞きます**([docs/structure-template.md](docs/structure-template.md)、検証は `uv run scripts/check_structure.py --final`)。
- コードの書き方(拍に基づくグリッド記法・変数の再利用)は [docs/coding-rules.md](docs/coding-rules.md)(ヘルパー `docs/live-grid.rb`、検証は `uv run scripts/live_check.py <file.rb>`)。
- 技法メモ: [docs/live-coding.md](docs/live-coding.md) / [docs/music-theory.md](docs/music-theory.md) / [docs/workflow.md](docs/workflow.md)

## セットアップ
```sh
brew install uv ffmpeg mpv ruby node pnpm
brew install --cask sonic-pi
uv sync
cd web && pnpm install && pnpm build && cd ..   # DAW の画面(Astro + Svelte)をビルド。画面のソースを直したあとも実行する
scripts/setup.sh        # 不足の確認
```

## 使い方
```sh
# Sonic Pi のコードを work/current.rb に保存し、エージェントに伝える
uv run scripts/live_check.py work/current.rb             # 名前・sleep の簡易検査
uv run scripts/live_render.py current.rb --seconds 16    # 実時間で録音(音が鳴ります)
uv run scripts/wav_stats.py work/renders/current_v1.wav
scripts/play.sh work/renders/current_v1.wav              # 試聴
```

## DAW(画面で作曲・確認)
```sh
uv run scripts/daw_server.py --open   # http://127.0.0.1:8765/
```

音色 `noise_eq` を選ぶと、ホワイトノイズを EQ で削って自分の音源を作れます([docs/noise-eq.md](docs/noise-eq.md))。

## 開発
- Python: `uv run ruff check .` / `uv run pytest`
- 画面(`web/` に移動して実行): `pnpm check`(型)/ `pnpm test`(仕様テスト。Google Chrome が要る)/ `pnpm dev`(開発サーバー。API は起動中の `daw_server.py` に中継する)
- シェル: `shellcheck scripts/*.sh`

## ライセンス
| 対象 | ライセンス |
|---|---|
| コード(`scripts/`、ドキュメントなど) | MIT([LICENSE-MIT](LICENSE-MIT)) |
| 曲の録音 | CC BY 4.0([LICENSE-CC-BY-4.0](LICENSE-CC-BY-4.0)) |
