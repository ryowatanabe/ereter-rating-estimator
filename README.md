# ereter レーティング推定

beatmania IIDX INFINITAS の DP スコアデータ CSV から、[ereter.net](https://ereter.net/) の DP ☆12 レーティング(Clear ability)を推定する Web アプリです。
ereter.net に登録できない九段以下や INFINITAS のプレイヤーが、自分のレーティングの目安を知るために使えます。

**公開ページ: https://ryowatanabe.github.io/ereter-rating-estimator/**

- CSV はブラウザの中だけで処理し、送信も保存もしません。
- AC 版の CSV には、まだ対応していません。
- ereter.net の公式ツールではありません。計算式は公開されていないため、統計的に推定しています。
- INFINITAS の実際の収録曲での精度は、まだ検証していません。

## 開発

Node.js 24 以上が必要です。

```sh
npm ci
npm run dev        # 開発サーバー
npm test           # テスト
npm run lint
npm run build      # 型検査とビルド
```

設計は [docs/design.md](docs/design.md) を参照してください。
サブモジュール `ereter-dp12-analysis` は推定方法の参照用で、ビルドとテストには不要です。

**スコアデータには個人情報が含まれるため、コミットしないでください。** テストには合成データを使います。

### 曲名の別名と除外の設定

- `data/aliases.json`: `charts` の曲名と CSV の曲名の表記が違うときに、`"charts の曲名": "CSV の曲名"` を追加します。
- `data/exclusions.json`: INFINITAS と AC で譜面が違うなど、計算に使わない譜面を追加します。

  ```json
  { "chart_id": 1515, "title": "Kailua", "difficulty": "ANOTHER", "reason": "AC と譜面が異なる" }
  ```

  `chart_id`、`title`、`difficulty` は `data/rating_params.json` の `charts` に合わせます(上は書式の例です)。

- `data/unavailable.json`: INFINITAS に収録されていない譜面です。全曲をプレイ済みの INFINITAS 版 CSV から、次のコマンドで作り直せます。

  ```sh
  npm run generate:unavailable -- <INFINITAS 版のスコアデータ CSV>
  ```

  CSV に曲がない譜面を未収録とみなすため、曲名の表記ゆれも未収録に数えてしまいます。差分を確認してからコミットしてください。

設定の誤りは `npm test` で検出します。

### 推定パラメータの更新

分析リポジトリで出力した `rating_params.json` と `test_vectors.json` を、**必ず同時に** `data/` へコピーし、`npm test` で参照実装との一致を確認します。

## ライセンス

コードは [MIT ライセンス](LICENSE)です。
`data/rating_params.json` と `data/test_vectors.json` は対象外です。`rating_params.json` は [ereter.net](https://ereter.net/) の公開データから作成しています。
