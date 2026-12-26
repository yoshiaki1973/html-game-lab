# HTML Game Lab

HTML / CSS / JavaScript でブラウザゲームを作るためのリポジトリです。
ビルド不要で、`index.html` を開くだけで動きます。GitHub Pages でもそのまま公開できます。

## 遊び方（スターター）

- 矢印キー / WASD：移動
- スペースキー：スタート・リスタート
- オレンジの的を集めるとスコアが上がります

## 構成

```
.
├── index.html      # エントリーポイント
├── css/
│   └── style.css   # スタイル
├── js/
│   └── main.js     # ゲームループ（Canvas + requestAnimationFrame）
└── assets/         # 画像・音声など
```

## 開発の進め方

1. `js/main.js` の `update()` / `draw()` を書き換えてゲームを作る
2. ローカルで確認する場合は簡易サーバーを使うのがおすすめです

   ```bash
   python3 -m http.server 8000
   # http://localhost:8000 を開く
   ```

3. GitHub Pages で公開する場合は、リポジトリの Settings → Pages で
   ブランチ `main` / フォルダ `/ (root)` を選択してください。
