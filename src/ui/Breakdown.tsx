import type { ChartMatch, InfinitasOnlyMatch, MatchStatus } from "../core/matching/match";
import type { Difficulty, Lamp } from "../core/types";

/** ゲーム内で使われる短い表記 */
const LAMP_LABELS: Record<Lamp, string> = {
  "NO PLAY": "NO PLAY",
  FAILED: "FAILED",
  "ASSIST CLEAR": "A-CLEAR",
  "EASY CLEAR": "E-CLEAR",
  CLEAR: "CLEAR",
  "HARD CLEAR": "H-CLEAR",
  "EX HARD CLEAR": "EXH-CLEAR",
  "FULLCOMBO CLEAR": "F-COMBO",
};

interface ListItem {
  key: string;
  title: string;
  difficulty: Difficulty;
  note: string | null;
  /** クリア状況を表示する項目だけに付ける */
  lamp?: Lamp;
}

/** クリア状況付きの項目。CSV に曲がなければ (null) NO PLAY とする */
function lampItem(key: string, title: string, difficulty: Difficulty, csvLamp: Lamp | null): ListItem {
  const lamp = csvLamp ?? "NO PLAY";
  return { key, title, difficulty, note: LAMP_LABELS[lamp], lamp };
}

export function Breakdown({ matches, infinitasOnly }: { matches: ChartMatch[]; infinitasOnly: InfinitasOnlyMatch[] }) {
  const select = (status: MatchStatus): ListItem[] =>
    matches
      .filter((m) => m.status === status)
      .map(({ chart, reason }) => ({ key: String(chart.chart_id), title: chart.title, difficulty: chart.difficulty, note: reason }));
  const used = matches
    .filter((m) => m.status === "used")
    .map(({ chart, lamp }) => lampItem(String(chart.chart_id), chart.title, chart.difficulty, lamp));
  const unplayed = select("unplayed");
  const acOnly = select("ac-only");
  const excluded = select("excluded");
  const infinitas = infinitasOnly.map(({ title, difficulty, lamp }) =>
    lampItem(`${title}\t${difficulty}`, title, difficulty, lamp),
  );
  const rows: [label: string, english: string, count: number][] = [
    ["計算に使用", "USED", used.length],
    ["未プレイ", "UNPLAYED", unplayed.length],
    ["AC 専用", "AC ONLY", acOnly.length],
    // 個別の除外は普段は登録がないため、あるときだけ出す
    ...(excluded.length > 0 ? [["除外", "EXCLUDED", excluded.length] as [string, string, number]] : []),
    ["INFINITAS 専用", "INFINITAS ONLY", infinitas.length],
  ];

  return (
    <section aria-label="譜面の内訳" className="panel breakdown">
      <p className="eyebrow">CHART BREAKDOWN</p>
      <h2>☆12 譜面の内訳</h2>
      <dl className="counters">
        {rows.map(([label, english, count]) => (
          <div key={label} className={english === "USED" ? "counter used" : "counter"}>
            {/* 英字の補助ラベルは飾りなので、CSS で表示して読み上げの文字列に含めない */}
            <dt data-label={english}>{label}</dt>
            <dd>
              {count}
              <span> 譜面</span>
            </dd>
          </div>
        ))}
      </dl>
      <ChartList
        label="計算に使用した譜面"
        description="プレイ済みで、レーティングの推定に使った譜面です。FAILED の譜面も含みます。"
        items={used}
      />
      <ChartList
        label="未プレイの譜面"
        description="INFINITAS に収録されていて、まだプレイしていない譜面です。CSV に曲がない (曲ごと未プレイの) 譜面も含みます。"
        items={unplayed}
      />
      <ChartList
        label="INFINITAS 専用の ☆12"
        description="INFINITAS では ☆12 ですが、ereter.net の難易度表にない譜面です。難易度の値がないため、計算には使いません。"
        items={infinitas}
      />
      <ChartList
        label="AC 専用の譜面"
        description="ereter.net の難易度表にあり、INFINITAS には ☆12 として収録されていない譜面です。INFINITAS で別のレベルの旧譜面をプレイしていても、計算には使いません。"
        items={acOnly}
      />
      <ChartList label="除外した譜面" description="個別の理由で計算に使っていない譜面です。" items={excluded} />
    </section>
  );
}

function ChartList({ label, description, items }: { label: string; description: string; items: ListItem[] }) {
  if (items.length === 0) return null;
  return (
    <details className="chart-list">
      <summary>
        {label} <span className="count">{items.length}</span>
      </summary>
      <p className="note">{description}</p>
      <ul aria-label={label}>
        {items.map(({ key, title, difficulty, note, lamp }) => (
          <li key={key}>
            <span className="title">{title}</span>
            <span className="difficulty" data-difficulty={difficulty}>
              {difficulty}
            </span>
            {note && (
              <small className={lamp ? "lamp" : "reason"} data-lamp={lamp}>
                {note}
              </small>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
