# ereter レーティング推定ツール 設計書

INFINITAS の公式スコア CSV(DP)から、ereter.net の DP ☆12 レーティング(Clear ability)を推定する静的 Web アプリの設計です。

推定方法の仕様は、分析リポジトリ(サブモジュール `ereter-dp12-analysis`)の `data/analysis/rating/HANDOFF.md`(以下 HANDOFF)と、参照実装 `ereternet/rating.py` に従います。`HANDOFF.md` は Git 管理外の `data/` にあるため、サブモジュールを取得しただけでは手に入りません。

## 1. 範囲

### 最初のリリースに含めるもの

- INFINITAS の DP スコア CSV の読み込み
- ☆12 レーティングの推定と、注意書きの表示
- 譜面の対応付けの結果の表示
- GitHub Pages での一般公開

### 含めないもの

| 項目 | 扱い |
|---|---|
| AC 版 CSV | 形式を判別し「AC 版は未対応」と表示する。後のリリースで対応 |
| プレー回数やクリア状況の可視化 | 後のリリースで対応。必要なデータは最初から保持する(4.1) |
| スコアの保存・推移の表示 | 作らない。必要になったらブラウザ内保存を検討する |
| 利用者による譜面の除外 | 作らない。除外は開発者が設定する(5.3) |
| 日本語以外の表示 | 作らない |

## 2. 技術構成

| 項目 | 採用 | 理由 |
|---|---|---|
| 言語 | TypeScript(strict) | 数値は倍精度なので、HANDOFF の要件を満たす |
| UI | React | 可視化の追加で、絞り込みや複数画面の状態管理が増えるため |
| ビルド | Vite | 静的ファイルとして出力できる |
| テスト | Vitest | Vite の設定を共有できる |
| 公開 | GitHub Pages + GitHub Actions | サーバーが不要 |
| グラフ | 未定 | 可視化の内容が決まってから選ぶ |

- CSV はブラウザ内だけで処理し、CSV も結果も送信・保存しない。アクセス解析も入れない。
- GitHub Pages ではリポジトリ名のサブパスで配信されるため、Vite の `base` を設定する。

## 3. 構成

```
data/
  rating_params.json     分析リポジトリからコピー
  test_vectors.json      分析リポジトリからコピー(テスト専用。配信物に含めない)
  aliases.json           曲名の別名表
  exclusions.json        計算から除外する譜面
  infinitas_charts.json  AC 専用・INFINITAS 専用の譜面(スプレッドシートから生成)
  sheet_aliases.json     スプレッドシートの曲名の別名表
  unofficial_levels.json   非公式難易度(スクレイパーの CSV から生成)
  unofficial_aliases.json  非公式難易度表の曲名の別名表
scripts/
  generate-infinitas-charts.mjs  infinitas_charts.json を作る
  generate-unofficial-levels.mjs  unofficial_levels.json を作る
src/
  core/                  React にも DOM にも依存しない純粋な TypeScript
    csv/                 形式の判別、読み込み
    infinitas/           スプレッドシートの読み込み、AC 専用・INFINITAS 専用の判定
    matching/            曲名の対応付け、除外
    unofficial/          非公式難易度表の読み込み、対応付け
    ranking/             難易度別の獲得状況・ランプ状況、課題ランプと会心のランプ
    rating/              特徴量、モデル予測、出力ルール、ランプの獲得確率
  ui/                    React の画面
tests/
docs/design.md
```

依存の向きは `ui → core` だけとする。`core` は後から CLI などでも使える。

処理の流れ:

```
CSV ファイル
  → 形式の判別・読み込み   → PlayData(全曲・全譜面)  … 将来の可視化もここから
  → 対応付け・除外          → ランプ [chart_id, コード] と対応付けの結果
  → 特徴量 → モデル予測 → 出力ルール → 推定結果
```

### パラメータの更新

`rating_params.json` と `test_vectors.json` は必ず同時に差し替える。分析リポジトリでは `data/` が Git 管理外で、CI から取得できないため、このリポジトリにコピーしてコミットする。両者の `schema_version` と `data_snapshot` が一致することをテストで確認する。

## 4. CSV の読み込み

### 4.1 共通のデータ形式

推定に使う項目だけでなく、CSV の情報をすべて保持する。元の形式にない項目は `null` とし、0 とは区別する。

```ts
type Difficulty = "BEGINNER" | "NORMAL" | "HYPER" | "ANOTHER" | "LEGGENDARIA";

interface PlayData {
  source: "infinitas" | "ac";
  songs: SongRecord[];
}

interface SongRecord {
  version: string;
  title: string;                 // CSV の表記のまま
  artist: string;
  genre: string | null;          // AC のみ
  playCount: number | null;      // 曲ごとのプレー回数。AC のみ
  lastPlayedAt: string | null;   // 曲ごとの最終プレー日時。AC のみ
  charts: Record<Difficulty, ChartRecord>;
}

interface ChartRecord {
  level: number | null;          // AC のみ
  lamp: Lamp;
  score: number;
  missCount: number | null;      // "---" は null
  playCount: number | null;      // INFINITAS のみ
  scoreUpdatedAt: string | null; // INFINITAS のみ
  lastPlayedAt: string | null;   // INFINITAS のみ
  pgreat: number | null;         // AC のみ
  great: number | null;          // AC のみ
  djLevel: string | null;        // AC のみ
}
```

日時は CSV の `YYYY-MM-DD HH:mm` のまま文字列で持つ。タイムゾーンの情報がなく、変換すると値が変わるおそれがあるため。

### 4.2 INFINITAS 版の形式(実物で確認済み)

- UTF-8、BOM 付き、改行は LF。
- 列は `バージョン, タイトル, アーティスト` に続き、5 つの譜面種別ごとに `スコア, 最終スコア更新時刻, ミスカウント, クリアタイプ, プレー回数, 最終プレー日時`。
- **レベルの列がない。**
- ヘッダー行だけ末尾に余分なカンマがある(ヘッダー 34 列、データ 33 列)。
- プレイ済みの曲だけが載る。全譜面が NO PLAY の行はなかった。
- クリアタイプの表記は `lamp_codes` のキーと一致する。
- **引用符のエスケープがない。** `BEMANI Sound Team "TAG"` のように、`"` がそのまま入る。曲名などの半角カンマは全角に置き換えられている(例 `19，November`)。
- 曲名の末尾にノーブレークスペースが付く行がある。

### 4.3 読み込みの方針

- **引用符を解釈せず、カンマで単純に分割する。** 一般的な CSV パーサは、`"` で始まる項目があると後続の行まで 1 項目とみなすおそれがあるため使わない。
- 列は位置ではなくヘッダーの列名で探す。BOM、CRLF、末尾の空列は許容する。
- データ行の列数が合わない場合は、行番号を示してエラーにする。黙って読み飛ばさない。
- 未知のクリアタイプもエラーにする。NO PLAY とみなすと推定値が静かに狂うため。

### 4.4 形式の判別

| 条件(ヘッダー) | 判定 |
|---|---|
| `ANOTHER クリアタイプ` と `ANOTHER 最終プレー日時` がある | INFINITAS |
| `ANOTHER クリアタイプ` と `ANOTHER 難易度` がある | AC(未対応と表示) |
| それ以外 | 対応していないファイルと表示 |

SP と DP の CSV は、列だけでは区別できない可能性がある。画面に「DP のスコアデータを選んでください」と明記し、ファイル名に `sp_score` を含む場合は警告する(ファイル名は変更できるため、エラーにはしない)。

## 5. 譜面の対応付け

### 5.1 HANDOFF からの変更点

HANDOFF 5.1 は「レベル 12 の行だけを使う」としているが、INFINITAS の CSV にはレベルがない。そこで向きを逆にし、**`charts` の各譜面について、CSV から対応する曲を探す**。`charts` は ☆12 だけの一覧なので、これで ☆12 に絞れる。

この方法では、`charts` にない ☆12 譜面(INFINITAS 限定の ☆12 や新曲)を検出できない。そのことを画面に明記する。

### 5.2 照合の順序

`charts` の曲名ごとに次の順で探し、見つかった時点で終える。

1. **別名表**: `aliases.json` にあれば、その CSV 表記で探す。
2. **完全一致**
3. **正規化して一致**: 両方に NFKC、空白の統一(連続する空白を 1 つにし、前後を除く)、小文字化をかける。**CSV 側の候補が 1 曲だけのときに限り採用**し、複数あれば対応なしとする。

3 で候補を 1 曲に限るのは、`Shooting Star` と `SHOOTING STAR`、`Take Me Higher` と `take me higher` のように、大文字・小文字だけが違う別の曲があるため。同じ理由で、`charts` の別の曲に完全一致または別名で対応済みの CSV の曲は、3 の候補から除く。

発音記号の除去や類似度による自動の対応付けはしない。`ACT` と `ACTØ` のような別の曲を取り違えるおそれがあるため、すべて別名表で明示する。

### 5.3 設定ファイル

**`aliases.json`** — 値は CSV の表記。

```json
{
  "infinitas": {
    "VOID": "VØID"
  }
}
```

最初の登録内容(22 曲。開発者が同じ曲と確認済み):

| `charts` | INFINITAS の CSV |
|---|---|
| `ACT0` | `ACTØ` |
| `Anisakis -somatic mutation type"Forza"-` | `Anisakis -somatic mutation typeForza-` |
| `ATHER` | `ÆTHER` |
| `Close the World feat.a☆ru` | `Close the World feat. a☆ru` |
| `Dans la nuit de l'eternite` | `Dans la nuit de l'éternité` |
| `Flamingo` | `Flämingo` |
| `Ignis†Irae` | `Ignis†Iræ` |
| `Macho Monky` | `Mächö Mönky` |
| `Ou Legends` | `Ōu Legends` |
| `Parvati` | `Pārvatī` |
| `POLKAMANIA` | `POLꞰAMAИIA` |
| `Raison d'etre～交差する宿命～` | `Raison d'être～交差する宿命～` |
| `RINNE` | `RINИE` |
| `satellite020712 from "CODED ARMS"` | `satellite020712 from CODED ARMS` |
| `Uaigh Gealai` | `Uaigh Gealaí` |
| `Ubertreffen` | `Übertreffen` |
| `uen` | `uən` |
| `VOID` | `VØID` |
| `キャトられ恋はモ～モク` | `キャトられ♥恋はモ～モク` |
| `旋律のドグマ～Miserables～` | `旋律のドグマ～Misérables～` |
| `表裏一体！？怪盗いいんちょの悩み` | `表裏一体！？怪盗いいんちょの悩み♥` |
| `火影` | `焱影` |

次の組は**別の曲**と確認済みなので、登録しない。

- `Gimme a Big Beat(青龍 Remix)` と `Gimme a Big Beat`
- `Plazma` と `PLASMA`

**`exclusions.json`** — INFINITAS と AC で譜面が違うなどの理由で、計算に使わない譜面。

```json
{
  "infinitas": [
    { "chart_id": 0, "title": "曲名", "difficulty": "ANOTHER", "reason": "AC と譜面が異なる" }
  ]
}
```

- 上は書式の例。現在は登録なし。INFINITAS で ☆12 として収録されているが AC と譜面が違うなど、次の `infinitas_charts.json` で扱えない例外に使う。
- 除外した譜面は NO PLAY と同じく計算から除き、プレイ譜面数にも数えない。
- `title` と `difficulty` は人が読むためのもの。`chart_id` の書き間違いに気付けるよう、`charts` の内容と一致することをテストで確認する。

**`infinitas_charts.json`** — AC 専用の譜面と、INFINITAS 専用の ☆12。開発者が INFINITAS の ☆9 以上の全曲全譜面のプレイ状況を管理している[スプレッドシート](https://docs.google.com/spreadsheets/d/1kEu06IjLlYAhOYndpmQggaibqFtBRIiG8bI1UAl-BNU/)を正として作る。

```json
{
  "source": "https://docs.google.com/spreadsheets/d/…/",
  "data_snapshot": "20261220",
  "ac_only": [{ "chart_id": 261, "title": "Cheer Train", "difficulty": "ANOTHER" }],
  "infinitas_only": [{ "title": "GHEL NAGARAJA", "difficulty": "ANOTHER" }]
}
```

- `ac_only`: `charts` の譜面のうち、シートに同じ譜面種別の ☆12 がないもの。INFINITAS に未収録の曲・譜面のほか、INFINITAS では別のレベルの旧譜面しかないもの(`ミッドナイト堕天使` ANOTHER は INFINITAS では ☆9)も含む。
- `infinitas_only`: シートの ☆12 のうち、`charts` に対応する譜面がないもの。曲名は INFINITAS の CSV の表記にする。
- 確認済みの例: `MAX 300`(ANOTHER)は AC 専用(INFINITAS は HYPER まで)。`Skreaming for Salvation`(ANOTHER)は AC から削除されたため `charts` になく、INFINITAS 専用になる(シートにある ereter の値は削除前のもの)。
- `npm run generate:infinitas-charts` で作る。シートの CSV 出力(`export?format=csv&gid=0`)を取得する。引数に CSV のパスを渡すと、保存したファイルを使う。
- シートの曲名は `charts` と同じ照合(5.2 の別名 → 完全一致 → 正規化一致)で対応付ける。シートの曲名が `charts` とも CSV とも違うときは `sheet_aliases.json` に登録する。
  - `to_charts`(シートの曲名 → `charts` の曲名): `A MINSTREL ～ver.short-scape～` → `A MINSTREL ～ ver. short-scape ～`
  - `to_csv`(シートの曲名 → CSV の曲名。`infinitas_only` にだけ使う): `炸裂！イェーガー電光チョップ！！(JAEGER FINAL ATTACK) (COP)` → 同じ曲名から ` (COP)` を除いたもの
- シートでは ☆12 以外の譜面と対応した場合や、使われなかった別名があった場合は警告を出す。結果の差分を確認してからコミットする。
- シートにはプレイ記録も含まれるが、書き出すのは曲名と譜面種別だけ。
- 初期データは `ac_only` 158 譜面、`infinitas_only` 72 譜面(シートは 2,992 譜面、うち ☆12 は 677)。
- `ac_only` は `exclusions.json` と同じく `charts` との一致をテストで確認し、除外との重複も禁止する。`infinitas_only` は `charts` にないことを確認する。

**`unofficial_levels.json`** — [非公式難易度表](https://zasa.sakura.ne.jp/dp/rank.php)(SNJ@KMZS)の値。一覧の表示にだけ使い、推定には使わない。

- `npm run generate:unofficial-levels` で作る。[スクレイパー](https://github.com/ryowatanabe/iidx-dp-unofficial-difficulty-scraper)の main にある `unofficial_difficulty.csv` を取得する。先にスクレイパーのデータを更新しておく。
- 値は非公式難易度表を正とする。ereter.net にも非公式難易度が載っているが、AC から削除された曲がなく、新曲の反映も遅れるため、値には使わない。
- 曲名は、譜面種別ごとに 5.2 と同じ照合(別名 → 完全一致 → 正規化一致)で対応付ける。非公式難易度表では、譜面が変わった曲の旧譜面などに版名が付くため、同じ曲でも譜面種別によって曲名が違う(`State Of The Art` の ANOTHER は `State Of The Art (SINO)`、LEGGENDARIA は `State Of The Art`)。
  - `charts` の譜面は、非公式難易度表の公式レベルが ☆12 の譜面にだけ対応付ける。INFINITAS 専用の譜面は ☆12 を優先し、なければほかのレベルの譜面を使って警告する(`CALDERA` ANOTHER は AC では ☆11)。
  - 同じ曲名・譜面種別の譜面が 2 つ以上あれば、どれも使わずに警告する。
- `unofficial_aliases.json`(`charts` か `infinitas_only` の曲名 → 非公式難易度表の曲名)には、照合できない 33 曲を登録している。
- 検算として、同じ `chart_id` で ereter.net に載っている非公式難易度と比べ、違えば警告する。別名の登録間違いのほか、ereter.net への反映の遅れでも出る。
- 見つからない譜面は一覧で表示する。INFINITAS 専用には、AC に譜面がないため載っていないものが多い。
- 初期データ(2026-12-09 時点)は `charts` の 763 譜面すべてと、INFINITAS 専用の 72 譜面中 19 譜面。警告は `Gimme a Big Beat(青龍 Remix)`(12.2、ereter.net では 12.1)と `CALDERA` の 2 件。

パラメータの更新で `charts` から消えた曲が設定に残っていないかも、テストで確認する。

### 5.4 対応付けの結果

`charts` の譜面を次のどれかに分類する。

| 分類 | 意味 | 計算 |
|---|---|---|
| 除外 | `exclusions.json` にある | 使わない |
| AC 専用 | `infinitas_charts.json` の `ac_only` にある | 使わない |
| 使用 | 対応する曲があり、NO PLAY 以外 | 使う |
| 未プレイ | 対応する曲があり NO PLAY、または CSV に曲がない | 使わない |

分類は上の行ほど優先する。AC 専用の譜面は、CSV にランプがあっても使わない(INFINITAS の旧譜面のランプを AC の難易度で評価しないため)。

シートを正とするため、AC 専用でない譜面は INFINITAS に収録されている。CSV にはプレイ済みの曲しか載らないので、CSV に曲がない譜面は「曲ごと未プレイ」とみなす。表記ゆれで対応付けられない場合も未プレイに数えてしまうため、見つかりしだい別名表に登録する。

これとは別に、`infinitas_only` の各譜面について CSV のランプを探し、一覧に表示する。`charts` に難易度の値がないため、計算には使わない。

開発時に実物の CSV で試したところ、763 譜面中 650 譜面が対応した(完全一致 624、別名 26)。

## 6. 推定

HANDOFF 5.2〜5.4 のとおりに実装する。特に注意する点:

- 起動時に `schema_version` が 1 であることと、`features.names` が実装の特徴量と一致することを確かめ、違えばエラーにする。
- 定数(`features.mle` など)は JSON から読み、コードに書かない。
- 帯にプレイ譜面がないときの `frac_*` は `NaN` とし、0 と区別する。
- below_range の判定は `m3` で行い、該当すれば `raw` によらず `rating` を下限にする。
- 使用する譜面が 0 のときは推定せず、その旨を表示する(参照実装は値を返すが、利用者には意味がないため)。計算する関数自体は参照実装と同じ値を返す。

## 7. 画面

1 画面で、読み込み前は入力欄と説明、読み込み後は結果を表示する。スマートフォンの幅でも使えるようにする。

見た目は [IIDX Input Visualizer](https://ryowatanabe.github.io/iidx-input-visualizer/) と同じトーンにそろえる(濃紺の背景、角丸のパネル、シアンの英字の見出し、ミントグリーンの数値)。譜面の一覧は 1 行 1 譜面の表にし、列に収まらない曲名は「…」で省略し、全文はマウスを重ねると出る(`title` 属性)。ページの最小幅は 640px とする(スマートフォンでは全体が収まるように縮小する)。譜面種別のバッジは IIDX の慣例どおり色分けする(HYPER は黄、ANOTHER は赤、LEGGENDARIA は紫)。計算に使用した譜面と INFINITAS 専用の ☆12 のクリア状況は、ゲーム内の短い表記(NO PLAY / FAILED / A-CLEAR / E-CLEAR / CLEAR / H-CLEAR / EXH-CLEAR / F-COMBO)で示し、背景を IIDX のクリアランプの色にする(順に灰、赤、紫、緑、青、白、黄、水色)。文字色は背景とのコントラスト比が 4.5 以上になる方を使う。

1. **入力**: ファイル選択とドラッグ&ドロップ。CSV を外部に送信しないことを明記する。
2. **推定結果**: レーティング(小数 2 桁)。below_range のときは「0.5 以下」とする。誤差の目安と計算に使った譜面数は表示しない。
3. **注意書き**: 該当するものだけ表示する。文言は HANDOFF 6 に従う(below_range / above_range / few_charts)。
4. **ereter 難易度別の獲得状況**: 譜面とランプ(EC / HC / EXH)の組を ereter の難易度の帯(1 刻みか 0.5 刻み。最初は 1)に分け、獲得済みと未獲得の割合を 100% 積み上げの横棒で示す。難易度の高い帯を上に置く。
   - 積み上げの順は、獲得済みの E・H・EXH、未獲得の E・H・EXH。対象の譜面と獲得の判定は、次の「課題ランプと会心のランプ」と同じ(未獲得は未プレイを含む)。
   - 帯は、画面に出す小数 2 桁の難易度で分ける。帯ごとに譜面数が違うので、件数と獲得率(小数点以下切り捨て)を横に出す。
   - 獲得済みはクリアランプの色、未獲得は同じ系統の暗い色に斜線を重ねる。棒に触れると内訳を出し、同じ件数を表でも見られるようにする。
5. **非公式難易度別のランプ状況**: 非公式難易度ごとに、今のクリアランプ(8 種類)の割合を 100% 積み上げの横棒で示す。難易度の高いものを上に、棒はランプの良い順に並べる。
   - 非公式難易度は譜面に 1 つだけなので、ランプごとではなく譜面ごとに数える。横には E-CLEAR 以上の件数と割合を出す。
   - 対象は「計算に使用」「未プレイ」と INFINITAS 専用の譜面のうち、非公式難易度のあるもの。ない譜面は数えない。
6. **課題ランプと会心のランプ**: 譜面とランプ(EC / HC / EXH)の組を ereter の難易度で並べ、未獲得の難易度が低いもの(課題ランプ)と、獲得済みの難易度が高いもの(会心のランプ)を出す。件数は 10・15・20・25・30 から選ぶ(最初は 20。保存はしない)。
   - 獲得の判定は推定と同じ `features.gauge_threshold` を使う(EC は EASY CLEAR 以上、HC は HARD CLEAR 以上、EXH は EX HARD CLEAR 以上)。フルコンボには難易度の値がないため対象にしない。
   - 対象は「計算に使用」と「未プレイ」の譜面。同じ譜面がランプごとに複数並ぶことがある。
   - 「会心」は、まぐれでも一度取れば残るというランプの性質に合わせた名前。得意な曲を表すものではない。
   - 各ランプに「登録者の獲得率」(HANDOFF 9 の獲得確率)を出す。同じレーティングの登録者のうち、その譜面をプレイ済みの人が、現在そのランプ以上を持っている割合である。課題ランプでは「自分が取れる見込み」と読まれやすいので、「登録者の」と見出しに付け、見込みではないことを注記する。「成功率」「クリアできる確率」とは書かない。
   - 整数の % で示し、1% 未満は「<1%」、99% を超えるものは「>99%」とする。
   - below_range と few_charts(30 譜面未満)では、列ごと出さず理由を示す。above_range の EXH と、パラメータが `null` のゲージは「—」とする。
   - `low_confidence`、プレイ 100 譜面未満、レーティング 13 以上の EXH には「参考値」と付ける。
7. **譜面の内訳**: 5.4 の分類ごとの数(除外は 1 譜面以上あるときだけ)と INFINITAS 専用の ☆12 の数、「計算に使用した譜面」(CSV のランプ付き)「未プレイ」「AC 専用」「INFINITAS 専用の ☆12」(CSV のランプ付き)「除外」の一覧(折りたたみ)。数と一覧は同じ順に並べる。すべての一覧に非公式難易度(小数 1 桁。ない譜面は「—」)を、INFINITAS 専用以外には ereter の難易度(EC / HC / EXH、小数 2 桁)も出す。見出しを押すと、難易度・曲名・クリアランプで並べ替える(もう一度押すと逆順。値が同じなら曲名順、値のない譜面は常に最後)。最初は EC の昇順、INFINITAS 専用は曲名順。
8. **データについて**: データの時点(`data_snapshot`)、出典(ereter.net と非公式難易度表)、ereter.net の公式ツールではないこと、INFINITAS の実際の収録曲での精度は未検証であること。

エラーは、原因と次にすることを日本語で示す。

将来は読み込み後の画面に「レーティング」「プレー状況」などのタブを足す。INFINITAS の CSV にはレベルがないため、レベル別の可視化には ☆11 以下も含むレベル表が別途必要になる。

## 8. テスト

失敗するテストから書き始める。実際のプレイヤーの CSV はコミットせず、同じ形式の合成データを使う。

| 対象 | 確認すること |
|---|---|
| 推定 | `test_vectors.json` の 9 件すべてで、特徴量(欠損は `null`)と raw が許容誤差 1e-9 以内。rating・フラグ・譜面数・誤差の目安も一致 |
| 特徴量の境界 | 譜面 0、クリア 0、帯の端(0 未満、15 以上)、ASSIST CLEAR が未クリア扱い |
| 獲得確率 | `clear_probability_vectors` の 90 件が許容誤差 1e-9 以内。ゲージの順序の補正、`null` のゲージ、非表示と参考値の出し分け(29 / 30 / 99 / 100 譜面、レーティング 13)、書式 |
| パラメータの検証 | 未対応の `schema_version`、特徴量名の不一致、`clear_probability` の欠落を拒否する |
| CSV | BOM、CRLF、末尾カンマ、項目の先頭や途中の `"`、`---`、列数の不一致、未知のクリアタイプ、空ファイル |
| 形式の判別 | INFINITAS、AC、無関係なファイル |
| 対応付け | 別名、完全一致、正規化一致、大文字・小文字だけ違う 2 曲、除外、AC 専用(CSV にランプがある場合も)、未プレイ、INFINITAS 専用のランプ |
| スプレッドシート | 改行を含む見出し、引用符・カンマを含む曲名、列の不足、不正なレベル・譜面種別、AC 専用・INFINITAS 専用の判定、別名、警告 |
| 設定ファイル | 5.3 の整合性 |
| 画面 | 合成 CSV を読み込んで結果が出る、AC 版の案内、各注意書き |

CI(GitHub Actions)では、型検査・lint・テスト・ビルドを行い、`main` で成功したときだけ公開する。

## 9. ライセンスと出典

- コードは MIT ライセンス。
- `data/rating_params.json` と `data/test_vectors.json` は MIT の対象外とし、README に明記する。前者は ereter.net の公開データから作ったものである。
- 出典(ereter.net)を README と画面に明記する。

## 10. 実装の順序

1. プロジェクトの準備(Vite、React、Vitest、lint、CI)
2. 推定(`core/rating`)。`test_vectors.json` で参照実装との一致を確認する
3. CSV の読み込み(`core/csv`)
4. 対応付けと設定ファイル(`core/matching`)
5. 画面
6. README、LICENSE、GitHub Pages での公開

## 11. 残っている課題

- INFINITAS の収録曲の追加・削除への追従。スプレッドシートの更新後に `npm run generate:infinitas-charts` で作り直す
- 非公式難易度の更新への追従。スクレイパーのデータの更新後と、`rating_params.json`・`infinitas_charts.json` の更新後に `npm run generate:unofficial-levels` で作り直す
- 未プレイの曲の表記ゆれ。CSV にはプレイ済みの曲しか載らないため、見つかりしだい別名表に追加する
- INFINITAS の実際の収録曲での精度の検証(分析リポジトリ側の作業)
