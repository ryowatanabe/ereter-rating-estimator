# ereter レーティング推定

beatmania IIDX INFINITAS の DP スコアデータ CSV から、[ereter.net](https://ereter.net/) の DP ☆12 レーティング(Clear ability)を推定する Web アプリです。
ereter.net に登録できない九段以下や INFINITAS のプレイヤーが、自分のレーティングの目安を知るために使えます。

**公開ページ: https://ryowatanabe.github.io/ereter-rating-estimator/**

- CSV はファイルで選ぶか、テキストを貼り付けて読み込みます(スマートフォンでは公式サイトの CSV がコピーになるため)。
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

### 曲名の別名と譜面の設定

- `data/aliases.json`: `charts` の曲名と CSV の曲名の表記が違うときに、`"charts の曲名": "CSV の曲名"` を追加します。
- `data/exclusions.json`: 個別の理由で計算に使わない譜面を追加します(現在は登録なし)。

  ```json
  { "chart_id": 1515, "title": "Kailua", "difficulty": "ANOTHER", "reason": "AC と譜面が異なる" }
  ```

  `chart_id`、`title`、`difficulty` は `data/rating_params.json` の `charts` に合わせます(上は書式の例です)。

- `data/infinitas_charts.json`: AC 専用の譜面(INFINITAS に ☆12 として収録されていない譜面)と、INFINITAS 専用の ☆12 です。INFINITAS の ☆9 以上の全譜面を管理するスプレッドシートを正として、次のコマンドで作り直せます。

  ```sh
  npm run generate:infinitas-charts            # スプレッドシートを取得する
  npm run generate:infinitas-charts -- <CSV>   # 保存したスプレッドシートの CSV を使う
  ```

  シートの曲名が `charts` や INFINITAS の CSV と違うときは、`data/sheet_aliases.json` に追加します。警告と差分を確認してからコミットしてください。

- `data/unofficial_levels.json`: 一覧に表示する非公式難易度です。[スクレイパー](https://github.com/ryowatanabe/iidx-dp-unofficial-difficulty-scraper)のデータを更新して main に反映した後、次のコマンドで作り直します。`rating_params.json` や `infinitas_charts.json` を更新したときも実行してください。

  ```sh
  npm run generate:unofficial-levels
  ```

  非公式難易度表の曲名の表記が違うときは、`data/unofficial_aliases.json` に追加します。「見つからない譜面」と警告、差分を確認してからコミットしてください。

設定の誤りは `npm test` で検出します。

### 推定パラメータの更新

分析リポジトリで出力した `rating_params.json` と `test_vectors.json` を、**必ず同時に** `data/` へコピーし、`npm test` で参照実装との一致を確認します。

## ライセンス

コードは [MIT ライセンス](LICENSE)です。
`data/rating_params.json`、`data/test_vectors.json`、`data/unofficial_levels.json` は対象外です。`rating_params.json` は [ereter.net](https://ereter.net/) の公開データから、`unofficial_levels.json` は [beatmania IIDX DP 非公式難易度表](https://zasa.sakura.ne.jp/dp/rank.php)(SNJ@KMZS)から作成しています。
