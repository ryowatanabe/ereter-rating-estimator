import type { ChartMatch, MatchStatus } from "../core/matching/match";

export function Breakdown({ matches }: { matches: ChartMatch[] }) {
  const select = (status: MatchStatus) => matches.filter((m) => m.status === status);
  const unplayed = select("unplayed");
  const excluded = select("excluded");
  const unavailable = select("unavailable");
  const missing = select("missing");
  const rows = [
    ["計算に使用", "USED", select("used").length],
    ["未プレイ", "UNPLAYED", unplayed.length],
    ["除外", "EXCLUDED", excluded.length],
    ["INFINITAS 未収録", "UNAVAILABLE", unavailable.length],
    ["CSV にない", "NOT IN CSV", missing.length],
  ] as const;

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
        label="未プレイの譜面"
        description="CSV に曲はあるものの、まだプレイしていない譜面です。INFINITAS にその譜面がない場合も、ここに含まれます。"
        matches={unplayed}
      />
      <ChartList
        label="CSV にない譜面"
        description="INFINITAS の未収録の一覧にない、CSV に曲が見つからない譜面です。新しく収録された曲か、曲名の表記の違いで対応付けられていない可能性があります。"
        matches={missing}
      />
      <ChartList
        label="INFINITAS 未収録の譜面"
        description="INFINITAS に収録されていない譜面です。計算には使いません。"
        matches={unavailable}
      />
      <ChartList
        label="除外した譜面"
        description="INFINITAS と AC で譜面が違うなどの理由で、計算に使っていません。"
        matches={excluded}
      />
      <p className="note">
        INFINITAS のスコアデータにはレベルが含まれないため、INFINITAS だけの ☆12 や新曲は検出できず、ここにも表示されません。
      </p>
    </section>
  );
}

function ChartList({ label, description, matches }: { label: string; description: string; matches: ChartMatch[] }) {
  if (matches.length === 0) return null;
  return (
    <details className="chart-list">
      <summary>
        {label} <span className="count">{matches.length}</span>
      </summary>
      <p className="note">{description}</p>
      <ul aria-label={label}>
        {matches.map(({ chart, reason }) => (
          <li key={chart.chart_id}>
            <span className="title">{chart.title}</span>
            <span className="difficulty" data-difficulty={chart.difficulty}>
              {chart.difficulty}
            </span>
            {reason && <small className="reason">{reason}</small>}
          </li>
        ))}
      </ul>
    </details>
  );
}
