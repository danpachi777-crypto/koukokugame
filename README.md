# Pocket Foundry ｜手のひらの遊技工房

スマートフォン縦持ち向けの5作品・各3面。ホームでゲームを選び、面を選んで開始する。数字ゲートと採掘はゲーム画面に触れると時計が動く。音量ボタン、再挑戦、面選択はプレイ画面にある。記録と消音設定は同じブラウザ・オリジンのlocalStorageに保存する。

## 起動

WindowsのPowerShell、Node.js 24で確認。

```powershell
cd C:\Users\shota\sites\pocket-foundry
npm.cmd ci
npm.cmd run dev -- -p 3097
```

[開発版のホーム](http://localhost:3097/)を開く。配布用ファイルとローカル確認サーバーは次の手順で起動する。

```powershell
npm.cmd run build
node tests/serve.mjs
```

[配布ビルドのホーム](http://127.0.0.1:3098/)を開く。同じWi-Fiの実機から開く場合は、起動前に `$env:HOST='0.0.0.0'` を設定して、スマホでPCのLANアドレスの3098番ポートへアクセスする。HTTPSの静的ホストには `out/` の内容を配置できる。

## 15面の入口

リンクはローカル配布ビルドを指す。配信先でも同じクエリ文字列を利用する。

|ゲーム|導入|変化|応用|記録|
|---|---|---|---|---|
|数字ゲート|[G01](http://127.0.0.1:3098/?stage=G01)|[G02](http://127.0.0.1:3098/?stage=G02)|[G03](http://127.0.0.1:3098/?stage=G03)|到達機数の最高値|
|ピン抜き|[P01](http://127.0.0.1:3098/?stage=P01)|[P02](http://127.0.0.1:3098/?stage=P02)|[P03](http://127.0.0.1:3098/?stage=P03)|クリア|
|採掘ドリル|[D01](http://127.0.0.1:3098/?stage=D01)|[D02](http://127.0.0.1:3098/?stage=D02)|[D03](http://127.0.0.1:3098/?stage=D03)|総売上の最高値|
|数字の塔|[T01](http://127.0.0.1:3098/?stage=T01)|[T02](http://127.0.0.1:3098/?stage=T02)|[T03](http://127.0.0.1:3098/?stage=T03)|クリア|
|ネジ外し|[S01](http://127.0.0.1:3098/?stage=S01)|[S02](http://127.0.0.1:3098/?stage=S02)|[S03](http://127.0.0.1:3098/?stage=S03)|クリア手数の最小値|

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

