# HTML Game Lab

HTML / CSS / JavaScript でブラウザゲームを作るためのリポジトリです。

## Neon Drift GP

Three.js 製の3Dドリフトレース。ネオンサーキットを3周してベストラップを狙います。

- **公開URL**: https://yoshiaki1973.github.io/html-game-lab/
- 操作：WASD / 矢印キー＝運転、スペース＝ドリフト（離すとブースト）、R＝コース復帰、M＝音ON/OFF
- ドリフトでブーストゲージが溜まり、離した瞬間に加速。壁に当たると大きく減速
- ラップタイム／ベストラップ計測、ミニマップ、エンジン音・ドリフト音つき

## 構成

```
.
├── index.html      # エントリーポイント（Three.js は CDN から読み込み）
├── css/
│   └── style.css   # HUD・オーバーレイのスタイル
├── js/
│   └── main.js     # ゲーム本体（Three.js / WebGL）
└── assets/         # 画像・音声など
```

## ローカルで動かす

ES Modules を使うため、簡易サーバー経由で開いてください。

```bash
python3 -m http.server 8000
# http://localhost:8000 を開く
```

## 公開

GitHub Pages（ブランチ `main` / フォルダ `/ (root)`）で公開しています。
`main` に push すると自動で更新されます。
