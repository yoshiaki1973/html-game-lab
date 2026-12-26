# HTML Game Lab

HTML / CSS / JavaScript でブラウザゲームを作るためのリポジトリです。

## Neon Orb Hunt 3D

Three.js 製の3Dアリーナゲーム。60秒以内に光るオーブを集めてスコアを競います。

- **公開URL**: https://yoshiaki1973.github.io/html-game-lab/
- 操作：WASD / 矢印キー＝移動、Shift＝ダッシュ、マウスドラッグ＝カメラ回転、スマホはスワイプで移動
- 赤いブロックにぶつかると3秒失います。連続でオーブを集めるとコンボボーナス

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
