import { useState, type DragEvent } from "react";
import { CsvError } from "../core/csv/parse";
import { evaluateCsv, type Evaluation } from "../core/evaluate";
import { Breakdown } from "./Breakdown";
import { EreterDistribution, UnofficialDistribution } from "./Distribution";
import { Highlights } from "./Highlights";
import { PasteForm } from "./PasteForm";
import { Result } from "./Result";
import type { MatchSettings } from "../core/matching/match";
import { matchSettings as defaultSettings, params, unofficialLevels } from "./settings";

type State =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "done"; /** 貼り付けたときは null */ fileName: string | null; evaluation: Evaluation };

const NO_CHARTS_MESSAGE =
  "計算に使える ☆12 のプレイ記録が見つかりません。DP のスコアデータか確認してください。";

/** source はファイルか、貼り付けたテキスト */
async function load(source: File | string, settings: MatchSettings): Promise<State> {
  try {
    const [text, fileName] = typeof source === "string" ? [source, null] : [await source.text(), source.name];
    return { kind: "done", fileName, evaluation: evaluateCsv(params, settings, text) };
  } catch (e) {
    if (e instanceof CsvError) return { kind: "error", message: e.message };
    console.error(e);
    return { kind: "error", message: "スコアデータを読み込めませんでした。もう一度やり直してください。" };
  }
}

/** YYYYMMDD を「2026年12月」の形にする */
const formatMonth = (snapshot: string) => `${snapshot.slice(0, 4)}年${Number(snapshot.slice(4, 6))}月`;

/** settings は別名表と除外の設定。テストで差し替えるためだけに受け取る */
export function App({ settings = defaultSettings }: { settings?: MatchSettings }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);

  const open = async (source: File | string | undefined) => {
    if (source !== undefined) setState(await load(source, settings));
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void open(e.dataTransfer.files[0]);
  };

  return (
    <>
      <main
        className="shell"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <header className="topbar">
          <p className="eyebrow">BEATMANIA IIDX INFINITAS / DP ☆12</p>
          <h1>ereter レーティング推定</h1>
          <p className="lead">
            INFINITAS の DP スコアデータから、ereter.net の DP ☆12 レーティングを推定します。
          </p>
        </header>

        <section className="inputs" aria-label="スコアデータの読み込み">
          <div className={dragging ? "panel drop dragging" : "panel drop"}>
            <label className="button">
              CSV ファイルを選ぶ
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  void open(e.target.files?.[0]);
                  e.target.value = ""; // 同じファイルを選び直しても読み込めるようにする
                }}
              />
            </label>
            <p>
              INFINITAS 公式サイトの <strong>DP</strong> のスコアデータ CSV を選ぶか、ここにドロップしてください。
            </p>
          </div>
          <PasteForm onSubmit={(text) => void open(text)} />
          <p className="note">
            スコアデータはこのブラウザの中だけで処理します。外部への送信や保存はしません。
          </p>
        </section>

        {state.kind === "error" && (
          <p role="alert" className="error">
            {state.message}
          </p>
        )}
        {state.kind === "done" &&
          (state.evaluation.estimate ? (
            <>
              <Result estimate={state.evaluation.estimate} fileName={state.fileName} params={params} />
              <EreterDistribution matches={state.evaluation.matches} threshold={params.features.gauge_threshold} />
              <UnofficialDistribution
                matches={state.evaluation.matches}
                infinitasOnly={state.evaluation.infinitasOnly}
                clearThreshold={params.features.gauge_threshold.ec}
                unofficialLevels={unofficialLevels}
              />
              <Highlights matches={state.evaluation.matches} threshold={params.features.gauge_threshold} />
            </>
          ) : (
            <p role="alert" className="error">
              {NO_CHARTS_MESSAGE}
            </p>
          ))}
        {state.kind === "done" && (
          <Breakdown
            matches={state.evaluation.matches}
            infinitasOnly={state.evaluation.infinitasOnly}
            unofficialLevels={unofficialLevels}
          />
        )}
      </main>

      <footer className="shell">
        <ul>
          <li>
            推定には <a href="https://ereter.net/">ereter.net</a> の公開データ({formatMonth(params.data_snapshot)}時点)を使っています。
            それより新しい曲は計算に含まれません。
          </li>
          <li>
            一覧の非公式難易度は <a href={unofficialLevels.source}>beatmania IIDX DP 非公式難易度表 (SNJ@KMZS)</a>{" "}
            のデータ({formatMonth(unofficialLevels.snapshot)}時点)です。推定には使っていません。
          </li>
          <li>ereter.net の公式ツールではありません。計算式を再現したものではなく、統計的な推定です。</li>
          <li>INFINITAS の実際の収録曲での精度は、まだ検証していません。</li>
        </ul>
      </footer>
    </>
  );
}
