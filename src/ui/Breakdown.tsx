import { useState } from "react";
import type { ChartMatch, InfinitasOnlyMatch, MatchStatus } from "../core/matching/match";
import { GAUGES, type Gauge } from "../core/rating/params";
import { DIFFICULTIES, LAMPS, type Difficulty, type Lamp } from "../core/types";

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

interface Row {
  key: string;
  title: string;
  difficulty: Difficulty;
  /** クリア状況を表示する一覧だけに付ける */
  lamp?: Lamp;
  /** ereter の難易度。難易度表にない譜面にはない */
  levels?: Record<Gauge, number>;
  /** 除外の理由 */
  reason?: string | null;
}

type SortKey = "title" | "lamp" | Gauge;

const collator = new Intl.Collator("ja", { numeric: true });
const byTitle = (a: Row, b: Row) =>
  collator.compare(a.title, b.title) || DIFFICULTIES.indexOf(a.difficulty) - DIFFICULTIES.indexOf(b.difficulty);

/** 値が同じ譜面は、昇順でも降順でも曲名順に並べる */
function sortRows(rows: Row[], key: SortKey, descending: boolean): Row[] {
  const compare = (a: Row, b: Row): number => {
    if (key === "title") return byTitle(a, b);
    if (key === "lamp") return LAMPS.indexOf(a.lamp ?? "NO PLAY") - LAMPS.indexOf(b.lamp ?? "NO PLAY");
    return (a.levels?.[key] ?? 0) - (b.levels?.[key] ?? 0);
  };
  return [...rows].sort((a, b) => (descending ? -compare(a, b) : compare(a, b)) || byTitle(a, b));
}

const toRow = ({ chart, reason }: ChartMatch): Row => ({
  key: String(chart.chart_id),
  title: chart.title,
  difficulty: chart.difficulty,
  levels: chart,
  reason,
});

export function Breakdown({ matches, infinitasOnly }: { matches: ChartMatch[]; infinitasOnly: InfinitasOnlyMatch[] }) {
  const select = (status: MatchStatus) => matches.filter((m) => m.status === status);
  // CSV に曲がなければ (null) NO PLAY とする
  const used = select("used").map((m): Row => ({ ...toRow(m), lamp: m.lamp ?? "NO PLAY" }));
  const unplayed = select("unplayed").map(toRow);
  const acOnly = select("ac-only").map(toRow);
  const excluded = select("excluded").map(toRow);
  const infinitas = infinitasOnly.map(({ title, difficulty, lamp }): Row => ({
    key: `${title}\t${difficulty}`,
    title,
    difficulty,
    lamp: lamp ?? "NO PLAY",
  }));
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
        description="プレイ済みで、レーティングの推定に使った譜面です。FAILED の譜面も含みます。EC / HC / EXH は ereter.net の難易度です。"
        rows={used}
      />
      <ChartList
        label="未プレイの譜面"
        description="INFINITAS に収録されていて、まだプレイしていない譜面です。CSV に曲がない (曲ごと未プレイの) 譜面も含みます。"
        rows={unplayed}
      />
      <ChartList
        label="INFINITAS 専用の ☆12"
        description="INFINITAS では ☆12 ですが、ereter.net の難易度表にない譜面です。難易度の値がないため、計算には使いません。"
        rows={infinitas}
      />
      <ChartList
        label="AC 専用の譜面"
        description="ereter.net の難易度表にあり、INFINITAS には ☆12 として収録されていない譜面です。INFINITAS で別のレベルの旧譜面をプレイしていても、計算には使いません。"
        rows={acOnly}
      />
      <ChartList label="除外した譜面" description="個別の理由で計算に使っていない譜面です。" rows={excluded} />
    </section>
  );
}

function ChartList({ label, description, rows }: { label: string; description: string; rows: Row[] }) {
  if (rows.length === 0) return null;
  return (
    <details className="chart-list">
      <summary>
        {label} <span className="count">{rows.length}</span>
      </summary>
      <p className="note">{description}</p>
      <ChartTable label={label} rows={rows} />
    </details>
  );
}

function ChartTable({ label, rows }: { label: string; rows: Row[] }) {
  const has = (key: "lamp" | "levels" | "reason") => rows.some((row) => row[key]);
  const [hasLamp, hasLevels, hasReason] = [has("lamp"), has("levels"), has("reason")];
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({
    key: hasLevels ? "ec" : "title",
    descending: false,
  });

  const sortable = (key: SortKey, name: string, className?: string) => {
    const active = sort.key === key;
    return (
      <th
        key={key}
        scope="col"
        className={className}
        aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}
      >
        {/* 並び順の矢印は aria-sort と重なるので、CSS で表示する */}
        <button type="button" onClick={() => setSort({ key, descending: active && !sort.descending })}>
          {name}
        </button>
      </th>
    );
  };

  return (
    <table aria-label={label}>
      <thead>
        <tr>
          {sortable("title", "曲名")}
          <th scope="col">譜面</th>
          {hasLamp && sortable("lamp", "クリア")}
          {hasLevels && GAUGES.map((g) => sortable(g, g.toUpperCase(), "level-header"))}
          {hasReason && <th scope="col">理由</th>}
        </tr>
      </thead>
      <tbody>
        {sortRows(rows, sort.key, sort.descending).map(({ key, title, difficulty, lamp, levels, reason }) => (
          <tr key={key}>
            <td className="title">{title}</td>
            <td>
              <span className="difficulty" data-difficulty={difficulty}>
                {difficulty}
              </span>
            </td>
            {hasLamp && (
              <td>
                {lamp && (
                  <span className="lamp" data-lamp={lamp}>
                    {LAMP_LABELS[lamp]}
                  </span>
                )}
              </td>
            )}
            {hasLevels &&
              GAUGES.map((g) => (
                <td key={g} className="level">
                  {levels?.[g].toFixed(2)}
                </td>
              ))}
            {hasReason && <td className="reason">{reason}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
