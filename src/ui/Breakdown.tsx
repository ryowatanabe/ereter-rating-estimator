import type { ChartMatch, MatchStatus } from "../core/matching/match";

export function Breakdown({ matches }: { matches: ChartMatch[] }) {
  const select = (status: MatchStatus) => matches.filter((m) => m.status === status);
  const unplayed = select("unplayed");
  const excluded = select("excluded");
  const unavailable = select("unavailable");
  const missing = select("missing");
  const rows = [
    ["計算に使用", select("used").length],
    ["未プレイ", unplayed.length],
    ["除外", excluded.length],
    ["INFINITAS 未収録", unavailable.length],
    ["CSV にない", missing.length],
  ] as const;

  return (
    <section aria-label="譜面の内訳">
      <h2>☆12 譜面の内訳</h2>
      <dl>
        {rows.map(([label, count]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{count} 譜面</dd>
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
    <details>
      <summary>
        {label}({matches.length})
      </summary>
      <p className="note">{description}</p>
      <ul aria-label={label}>
        {matches.map(({ chart, reason }) => (
          <li key={chart.chart_id}>
            {chart.title} <small>[{chart.difficulty}]</small>
            {reason && <small> {reason}</small>}
          </li>
        ))}
      </ul>
    </details>
  );
}
