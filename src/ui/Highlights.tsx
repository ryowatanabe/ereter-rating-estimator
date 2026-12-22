import { useMemo, useState } from "react";
import type { ChartMatch } from "../core/matching/match";
import { rankLamps, type RankedLamp } from "../core/ranking/lamps";
import type { Gauge } from "../core/rating/params";
import type { Lamp } from "../core/types";
import { DifficultyBadge, LampBadge } from "./badges";
import type { UnofficialLevelLookup } from "./settings";

const COUNTS = [10, 15, 20, 25, 30];
const DEFAULT_COUNT = 20;

const GAUGE_LAMPS: Record<Gauge, Lamp> = { ec: "EASY CLEAR", hc: "HARD CLEAR", exh: "EX HARD CLEAR" };

interface Props {
  matches: ChartMatch[];
  threshold: Record<Gauge, number>;
  unofficialLevels: UnofficialLevelLookup;
}

export function Highlights({ matches, threshold, unofficialLevels }: Props) {
  const [count, setCount] = useState(DEFAULT_COUNT);
  const { unearned, earned } = useMemo(() => rankLamps(matches, threshold), [matches, threshold]);

  return (
    <section aria-label="課題ランプと会心のランプ" className="panel">
      <p className="eyebrow">LAMP HIGHLIGHTS</p>
      <div className="heading">
        <h2>課題ランプと会心のランプ</h2>
        <label>
          表示件数{" "}
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {COUNTS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="note">
        E-CLEAR・H-CLEAR・EXH-CLEAR を ereter.net の難易度(EC / HC / EXH)で比べます。同じ譜面が、ランプごとに複数並ぶことがあります。
      </p>
      <LampList
        label="課題ランプ"
        description="まだ獲得していないランプのうち、難易度が低いものです。未プレイの譜面も含みます。"
        entries={unearned.slice(0, count)}
        lampHeader="目標"
        showCurrent
        unofficialLevels={unofficialLevels}
      />
      <LampList
        label="会心のランプ"
        description="獲得したランプのうち、難易度が高いものです。"
        entries={earned.slice(0, count)}
        lampHeader="獲得ランプ"
        unofficialLevels={unofficialLevels}
      />
    </section>
  );
}

interface LampListProps {
  label: string;
  description: string;
  entries: RankedLamp[];
  /** 対象のランプの列の見出し */
  lampHeader: string;
  /** 現在のランプの列を出す */
  showCurrent?: boolean;
  unofficialLevels: UnofficialLevelLookup;
}

function LampList({ label, description, entries, lampHeader, showCurrent = false, unofficialLevels }: LampListProps) {
  return (
    <details className="chart-list" open>
      <summary>{label}</summary>
      <p className="note">{description}</p>
      {entries.length === 0 ? (
        <p>まだありません。</p>
      ) : (
        <table aria-label={label}>
          <thead>
            <tr>
              <th scope="col">曲名</th>
              <th scope="col">譜面</th>
              {showCurrent && <th scope="col">現在</th>}
              <th scope="col">{lampHeader}</th>
              <th scope="col" className="level-header">
                難易度
              </th>
              <th scope="col" className="level-header">
                非公式
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map(({ match: { chart, lamp }, gauge, level }) => (
              <tr key={`${chart.chart_id}-${gauge}`}>
                <td className="title">{chart.title}</td>
                <td>
                  <DifficultyBadge difficulty={chart.difficulty} />
                </td>
                {showCurrent && (
                  <td>
                    <LampBadge lamp={lamp ?? "NO PLAY"} />
                  </td>
                )}
                <td>
                  <LampBadge lamp={GAUGE_LAMPS[gauge]} />
                </td>
                <td className="level">{level.toFixed(2)}</td>
                <td className="level">{unofficialLevels.ofChart(chart.chart_id)?.toFixed(1) ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}
