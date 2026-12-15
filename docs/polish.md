# スマホ縦画面の操作と見せ場の改修

2026年12月15日。ホームの5枚の画像は改修版のプレイ画面から更新した。ゲームは各30面。各面へはホームから、または `/?stage=G01` の形式で直接入れる。インストールは不要。

|ゲーム|画面で確かめる操作|音声付きの連続プレイ|
|---|---|---|
|数字ゲート|G01で左→右を選ぶと6→14→28機。増援が左右から入り、前列からの射撃が当たった位置でブロックが欠ける。反対側の壁を残したまま隊列が穴を通る。ロボットの背面装甲もBlenderから再出力した。|[変更前](../evidence/polish/G01-before.webm)・[変更後](../evidence/polish/G01-after.webm)|
|ピン抜き|P01でA→B。最初の水滴が溶岩に当たった場所から左右へ固まり、足場が通じる。続けて押したBは順番どおりに処理される。|[変更後](../evidence/polish/P01-tab-audio.webm)|
|採掘ドリル|D01の硬い結晶で刃が失速し、接点からひびが伸びる。売却後に強化して次の結晶を掘ると、刃の送りと回転が変わる。売却所の縁で同時に採掘・売却した場合も精算される。|[変更前](../evidence/polish/D01-before.webm)・[変更後](../evidence/polish/D01-after.webm)|
|数字の塔|敵の数字が主人公に移り、合計が光った後に次の橋が点灯する。T05ではT04の右寄りの経路を繰り返すと戦力64、必要66で止まる。7→18→31→65の経路で頂上に届く。|[変更後](../evidence/polish/T01-tab-audio.webm)|
|ネジ外し|S01で右のネジを逃がす。板が左のネジを軸に加速し、露出した穴に輪が出る。木と金属は着地音と跳ね幅が異なる。一手戻しで支点と姿勢も戻る。|[変更後](../evidence/polish/S01-polish.webm)・[同じ時刻の前後比較](../evidence/polish/S-comparison.png)|

## 計測条件と結果

Windows版Chromeのタッチ模擬入力。G・P・T・Sの比較は360×740、Dは360×800 CSS px。フレーム時間はブラウザの画面更新間隔。GとDでは固定ステップのゲーム進行に合わせて描画位置を補間し、負荷が続くと描画の細部と解像度を段階的に下げる。操作・スコア・制限時間の判定は共通のまま。

|場面|中央値|95パーセンタイル|結果|
|---|---:|---:|---|
|G01・28機経路、壁への射撃中|16.7ms|16.8ms|リトライから初期状態まで8.9ms。4つのゲート経路で増員後28・20・24・18機、壁通過後28・20・24・15機。|
|G27・最後の増員から出口|16.7ms|17.1ms|218機が到達。|
|D01・強化と売却を含む45秒|16.7ms|17.0ms|変更前後とも165コイン。操作反転から車体の表示位置が反転するまで変更後2.7ms（1回）。|

[数字ゲートの経路別結果](../evidence/polish/evidence/gate-tests.json)・[G27計測](../evidence/polish/evidence/campaign/gate-peak.json)・[ドリルの比較と検証条件](../evidence/polish/D-drill.md)・[150面の起動記録](../evidence/polish/evidence/campaign/entries.json)・[中断、失敗と再挑戦](../evidence/polish/evidence/navigation.json)

各動画は通常速度のブラウザ操作とゲームの音をタブから収録した。映像は可変フレームレートで、特に静止の長いパズルでは保存されるフレームが少ない。ゲームと録画の数値は別々に保存した。[動画のフレーム数](../evidence/polish/recording-frames.json)

今回の見た目の比較は同一サイズの改修前後の画面で行った。参考広告の出典と過去の比較時刻は[参考広告との比較](references.md)に記載。iPhone Safari・Android Chrome実機での指への追従、発熱後のフレーム時間、スピーカーでの音のバランス、参考広告と同等以上かの判定、初見試遊は保留。

## 再現

Node.js 24で `npm ci`、`npm run build`、`node tests/serve.mjs`。PowerShellで `$env:TEST_ORIGIN='http://localhost:3098'` と設定して、別のターミナルから `node tests/gates.mjs --all`、`node tests/drill-dock-cut.mjs` を実行する。自動画質切替の閾値・復帰・停止は `node tests/render-quality.mjs`。ステージデータと素材の編集場所は[README](../README.md)に記載した。
