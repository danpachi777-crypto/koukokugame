# Pocket Foundry ｜手のひらの遊技工房

スマートフォン縦持ち向けの5作品・各30面、全150面。ホームでゲームを選び、面を選んで開始する。数字ゲートと採掘はゲーム画面に触れると時計が動く。音量ボタン、再挑戦、面選択はプレイ画面にある。記録と消音設定は同じブラウザ・オリジンのlocalStorageに保存する。

[5作品の改修内容・プレイ動画・タッチ操作の検証結果](docs/polish.md)

## 起動

WindowsのPowerShell、Node.js 24で確認。

```powershell
# リポジトリを開いたターミナルで実行
npm.cmd ci
npm.cmd run dev -- -p 3097
```

[開発版のホーム](http://localhost:3097/)を開く。配布用ファイルとローカル確認サーバーは次の手順で起動する。

```powershell
npm.cmd run build
node tests/serve.mjs
```

[配布ビルドのホーム](http://127.0.0.1:3098/)を開く。同じWi-Fiの実機から開く場合は、起動前に `$env:HOST='0.0.0.0'` を設定して、スマホでPCのLANアドレスの3098番ポートへアクセスする。HTTPSの静的ホストには `out/` の内容を配置できる。

## 150面の入口

各ゲームは6面ずつ5章。面選択で章を開くと全30面を選べる。クリア画面の「次の面へ」で連続して遊べる。面選択では端末内の記録から最初の未クリア面を案内する。

| ゲーム | 面選択 | 第1面 | 第10面 | 第20面 | 最終面 |
|---|---|---|---|---|---|
| 数字ゲート | [30面の一覧](http://127.0.0.1:3098/?game=G) | [G01](http://127.0.0.1:3098/?stage=G01) | [G10](http://127.0.0.1:3098/?stage=G10) | [G20](http://127.0.0.1:3098/?stage=G20) | [G30](http://127.0.0.1:3098/?stage=G30) |
| ピン抜き | [30面の一覧](http://127.0.0.1:3098/?game=P) | [P01](http://127.0.0.1:3098/?stage=P01) | [P10](http://127.0.0.1:3098/?stage=P10) | [P20](http://127.0.0.1:3098/?stage=P20) | [P30](http://127.0.0.1:3098/?stage=P30) |
| 採掘ドリル | [30面の一覧](http://127.0.0.1:3098/?game=D) | [D01](http://127.0.0.1:3098/?stage=D01) | [D10](http://127.0.0.1:3098/?stage=D10) | [D20](http://127.0.0.1:3098/?stage=D20) | [D30](http://127.0.0.1:3098/?stage=D30) |
| 数字の塔 | [30面の一覧](http://127.0.0.1:3098/?game=T) | [T01](http://127.0.0.1:3098/?stage=T01) | [T10](http://127.0.0.1:3098/?stage=T10) | [T20](http://127.0.0.1:3098/?stage=T20) | [T30](http://127.0.0.1:3098/?stage=T30) |
| ネジ外し | [30面の一覧](http://127.0.0.1:3098/?game=S) | [S01](http://127.0.0.1:3098/?stage=S01) | [S10](http://127.0.0.1:3098/?stage=S10) | [S20](http://127.0.0.1:3098/?stage=S20) | [S30](http://127.0.0.1:3098/?stage=S30) |

任意の面は `?stage=G01` 形式で01〜30を指定する。[難易度分析と再現試験](docs/campaign.md)に、追加135面の編集場所と検証結果を記載した。

## 原本と調整

- [数字ゲート](game/gate-data.ts)で初期機数、通過時刻、演算、障害物、耐久、接触時損失、救援報酬を編集する。描画と操作は[gate.ts](game/gate.ts)。
- [採掘場データとシミュレーション](game/drill-rules.ts)で鉱脈の位置、採掘時間、価値、目標、容量、移動速度と強化を編集する。
- [パズルデータ](game/puzzle-data.ts)にピン・流路・溶岩、塔の有向接続・敵の値、ネジ穴・板の重なりと形状がある。描画は[puzzles.ts](game/puzzles.ts)。
- [Blender生成原本](blender/generate.py)に自作モデルの形状、材質、カメラ、照明がある。Blender 4.3.2で `blender -b -P blender/generate.py -- robot truck props sprites` を実行し、`node blender/atlas.mjs` でアトラスを生成する。[GLB](public/models) と [部品画像・アトラス](public/art) が書き出し先。[ホーム画像](public/covers)は本編のスクリーンショット。
- [合成音源](game/sound.ts)はWeb Audioの発振器と振幅・周波数の時間変化で動作する。外部広告素材の転載は使用していない。
- [共通画面](app/page.tsx)は固定60Hzのシミュレーション、画面移動、停止、再開、ベスト記録を管理する。Three.jsとPixiJSのシーンは必要なゲームを選んだときにロードする。

## 検証

[検証結果](docs/qa.md)・[参考資料との比較](docs/references.md)・[録画／計測の原データ](evidence)を参照。

```powershell
node tests/puzzle-rules.mjs
node tests/drill-rules.mjs
node tests/gates.mjs --all
node tests/navigation.mjs
node tests/puzzle-play.mjs
node tests/drill-browser.mjs
```

ブラウザ試験にはローカルChromeとPlaywrightのFFmpegを使用する。録画ツールは `npx.cmd playwright install ffmpeg` で用意できる。各試験のURL、入力方法、引数は `tests/` の冒頭を参照。
