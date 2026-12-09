# 説明用スライドの作り直し

`docs/` の PowerPoint 2本（アプリの使い方・スプシの仕様）を作るスクリプト。

1. `node shoot.js` … ダミーデータでアプリの画面を撮る（Playwright。GAS と天気はモック）
2. `node webapp.js` / `node sheet.js` … pptxgenjs でスライドを作る

パス（`/tmp/deck/...` など）は作ったときの環境のまま。使うときは直す。
