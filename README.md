# HTML Game Lab

HTML / CSS / JavaScript でブラウザゲームを作るためのリポジトリです。

## Neon Strike 3D

Three.js 製の三人称3Dシューティング。ドローンとロボットのウェーブを生き延びます。

- **公開URL**: https://yoshiaki1973.github.io/html-game-lab/
- 操作：マウス照準、クリック長押し射撃、WASD移動、Shiftダッシュ、Spaceジャンプ、Rリロード、M音ON/OFF
- 敵は弾を撃ってきます。HPが0になったら終了。緑の回復パックでHP回復
- ウェーブ制、スコア／コンボ、射撃・爆発の効果音つき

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
