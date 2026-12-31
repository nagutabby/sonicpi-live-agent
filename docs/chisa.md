# 知声 / Chis-A(VoiSona Song)の準備・利用条件・ファイルの流れ

調べた日: 2026-12-31。版や規約は変わるので、使う前に公式ページを読み直す。
調声(抑揚・ビブラート・自然な歌わせ方)は `docs/vocal-tuning.md`、歌詞は `docs/lyric-guide.md`。

## 1. 2 つの声
テクノスピーチの歌声合成ソフト **VoiSona Song** の、無料のボイスライブラリ。VOCALOID(ヤマハの製品)ではない。

| | 知声(ちせい) | Chis-A(英語版) |
|---|---|---|
| JSON の `voice` | `chisei`(省略時) | `chis-a` |
| このプロジェクトで歌わせる言語 | 日本語 | 英語 |
| 公式の推奨音域(C4 = 中央のド) | G3〜D5 | F3〜D5 |
| 公式の推奨テンポ | 80〜145 BPM | 70〜145 BPM |
| 雛形 | `work/vocals/template.tssln` | `work/vocals/template_en.tssln` |

- Chis-A は日本語と中国語も歌える(v2.2.0 以降。音符ごとに言語を選ぶ)が、ファイル上の指定方法が未確認なので、
  このスクリプトからは英語だけを書く。日本語は知声を使う。
- 知声には歌い方のスタイル(Sweet などの混合)はない(保存ファイルの感情は `Normal` の 1 つ)。
- 公式: [知声](https://voisona.com/song/artist/chis-a_ja_JP) / [Chis-A](https://voisona.com/song/artist/chis-a_en_US) / [ダウンロード](https://voisona.com/song/download/)

## 2. 準備(最初の 1 回。ユーザーが行う)
1. [ダウンロードページ](https://voisona.com/song/download/)でユーザー登録し、macOS 版を入れる。
   公式の対応 OS は macOS 11〜26(これより新しい macOS は記載がない。このプロジェクトでは macOS 27 で起動と再生を確かめた)。起動にはネット接続とログインが要る。
2. VoiSona でログインし、「ボイスを選択」で知声と Chis-A をダウンロードする。
3. 声ごとに雛形を保存する(版やボイスの情報を引き継ぐ。中の音符は `build` で置き換わる)。
   - 新規プロジェクトで知声を選び、**`work/vocals/template.tssln`** で保存する。
   - 新規プロジェクトで Chis-A を選び、**`work/vocals/template_en.tssln`** で保存する。

雛形がなくても `chisa.py build` は MusicXML を作るので、VoiSona の「インポート」で読み込める。ただし表情の曲線は入らない。

## 3. ファイルの流れ
VoiSona にはコマンド操作も API もない。合成と WAV の書き出しは、VoiSona の画面でユーザーが行う。

| 順 | だれが | 何をする | ファイル(`work/vocals/`) |
|---|---|---|---|
| 1 | AI | メロディを譜面にして、シラブル → 歌詞 → 表情の順に書く(`syllables` `lyrics` `live-vocal`) | `NN_x.json` |
| 2 | AI | `lyric_check.py` → `chisa.py build` | `NN_x_vN.tssln` / `.musicxml` / `.build.json` |
| 3 | ユーザー | `.tssln` を VoiSona で開いて聴く。気になる所を伝える(または画面で直す) | |
| 4 | ユーザー | 「ファイル」>「エクスポート」で WAV を書き出す。名前は `.tssln` と同じ | `NN_x_vN.wav` |
| 5 | AI | `chisa.py clip NN_x_vN.wav`(頭の 1 小節を捨て、拍数で切り、`gain_db` の抑揚をかける) | `NN_x_vN_clip.wav` |
| 6 | AI | `sample` で鳴らす提案を書く | `work/proposals/NN_vocal_*.rb` |

- `build` は毎回、雛形から作り直す。**VoiSona の画面で直した内容は、次の版に引き継がれない。**
  画面で仕上げ始めたら作り直さない。直した値を残したいときは、保存して `chisa.py inspect <file>.tssln` で数値を読み、JSON に写す。
- `.musicxml` は公式の読み込み形式で、音符・歌詞・テンポ・ブレス・強弱記号などを持つ(VoiSona がどこまで取り込むかはマニュアルに記載がない)。
- 曲は 4/4・テンポ一定。曲の頭に 1 小節の無音を置いて作る。

## 4. 利用条件(VoiSona 利用規約 2026-12-08 改定 / 知声ガイドライン 2026-12-11 改定)
原文: [利用規約](https://voisona.com/static/pdf/ja/terms.pdf) / [知声の二次創作ガイドライン](https://voisona.com/static/pdf/ja/chis-a_guidelines.pdf)

**できること**
- 知声の合成音声は、商用・非商用、個人・法人を問わず無料・許諾不要(第7条3(1)、ガイドライン)。
  曲の一部として、ボーカルチョップにして使うのもよい。クレジット表記の義務は、読んだ範囲では見当たらない。
- Chis-A(英語版)の合成音声: 規約の第7条3(1)は、無料の「デフォルトボイスライブラリ」の合成音声を、商用を含めて無料で使えるとしている。
  公式ページは Chis-A を「知声と同様に無料」とする。ただし、ガイドラインの本文が名指ししているのは知声で、
  Chis-A 専用のガイドラインは見つからなかった。商用で出す前に公式に確かめる。

**してはいけないこと**
- 合成音声を素材・音源にして配る・売る・機器やソフトに組み込む(第7条3(2)、第13条(17)。事前許諾が要る)。
  書き出した wav は git に入れず配らない。`work/samples/` の楽器(音名つき wav)に作り替えない。
- 合成音声を AI・機械学習の入力や学習データにする(第7条3(4)、第13条(16))。
- 反社会的・公序良俗に反する内容、第三者の権利や名誉を害する内容(第13条)。
- キャラクター「知声」(名前・絵・設定)を使う場合、法人利用と個人の商用利用は別の条件がある(ガイドライン)。

**解釈が分かれうる点**
- 規約は、リバースエンジニアリング(第13条(20))と「本サービスに関するデータ」の改変(同(21))を禁じている。
- このプロジェクトは、公開されている変換ソフトのソースで分かる形式で、**ユーザー自身のプロジェクトファイル**を作る。
  ソフト本体の解析や改変はしないが、`.tssln` を外部で作ることは公式の機能ではなく、規約上問題ないと確認できてはいない。
- 気になる場合は `chisa.py build --musicxml-only` にして、表情は画面で付ける(公式の機能だけで済む)。

## 5. `.tssln` の形(`scripts/tssln.py` / `scripts/chisa.py`)
JUCE の ValueTree のバイナリ。歌の中身は、トラックの `PluginData` に入った別の ValueTree(`StateInformation`)。
- 音符: `Song > Score > Note`(`Clock`・`Duration` は 1 拍 = 960、`PitchStep` 0〜11、`PitchOctave`(C4 は 4)、`Lyric`)。
- 全体の値: `GlobalParameters`(`GlobalTune` `GlobalVibAmp` `GlobalVibFrq` `GlobalAlpha` `GlobalHusky`)。
- 曲線: `Parameter > LogF0 / VibAmp / VibFrq > Data(Index, Repeat, Value)`。`Index` は曲の頭から 5ms 単位。
  `LogF0` は Hz の自然対数、`VibAmp` はセント、`VibFrq` は Hz。
- 確認の範囲: 読み書きは、公開されている知声の実物 2 ファイルを 1 バイトも違わず再現した。
  このプロジェクトで保存した知声・Chis-A の雛形も同じく再現した(VoiSona 1.20.0.5。知声 2.1.0 `ja_JP` / Chis-A 2.2.0 `en_US`)。
- 2026-12-31 に、作ったファイル(日本語・英語の試験フレーズ)を VoiSona で開いて聴き、問題ないことをユーザーが確認した。
  英語は、歌詞を書くだけで英語の発音になった(音素の指定も、言語の指定も書いていない。雛形の `en_US` が使われる)。
- 未確認: WAV の書き出しと `clip` の頭出し、強弱記号の数値、音素指定 `ph`・ストレス・語末の `/`、VoiSona が英語の歌詞を保存し直す形。
- タイミング(TMG)と音量(VOL)の曲線は、値の形式が分からないので書かない。
- 出典: [UtaFormatix3](https://github.com/sdercolin/utaformatix3)、[LibreSVIP](https://github.com/SoulMelody/LibreSVIP)(tssln プラグイン)、
  [VoiSona Song マニュアル](https://manual.voisona.com/ja/song/pc/294e9bc7efb180959e49c39da85ba607)
