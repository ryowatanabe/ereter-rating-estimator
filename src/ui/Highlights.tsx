import { useMemo, useState } from "react";
import type { ChartMatch } from "../core/matching/match";
import { rankLamps, type RankedLamp } from "../core/ranking/lamps";
import type { RatingEstimate } from "../core/rating/estimate";
import type { RatingParams } from "../core/rating/params";
import { canShowProbability, formatProbability, lampProbability, type LampProbability } from "../core/rating/probability";
import { DifficultyBadge, GAUGE_LAMPS, LampBadge } from "./badges";

const COUNTS = [10, 15, 20, 25, 30];
const DEFAULT_COUNT = 20;

interface Props {
  matches: ChartMatch[];
  estimate: RatingEstimate;
  params: RatingParams;
}

export function Highlights({ matches, estimate, params }: Props) {
  const [count, setCount] = useState(DEFAULT_COUNT);
  const threshold = params.features.gauge_threshold;
  const { unearned, earned } = useMemo(() => rankLamps(matches, threshold), [matches, threshold]);
  const probabilityOf = canShowProbability(estimate)
    ? ({ match, gauge }: RankedLamp) => lampProbability(params, estimate, match.chart.chart_id, gauge)
    : undefined;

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
      <ProbabilityNotes estimate={estimate} minPlayed={params.range_check.min_played} />
      <LampList
        label="課題ランプ"
        description="まだ獲得していないランプのうち、難易度が低いものです。未プレイの譜面も含みます。"
        entries={unearned.slice(0, count)}
        lampHeader="目標"
        probabilityOf={probabilityOf}
        showCurrent
      />
      <LampList
        label="会心のランプ"
        description="獲得したランプのうち、難易度が高いものです。"
        entries={earned.slice(0, count)}
        lampHeader="獲得ランプ"
        probabilityOf={probabilityOf}
      />
    </section>
  );
}

/** 登録者の獲得率の読み方。出さないときは、その理由 */
function ProbabilityNotes({ estimate, minPlayed }: { estimate: RatingEstimate; minPlayed: number }) {
  if (!canShowProbability(estimate)) {
    const reason = estimate.belowRange ? "レーティングが下限付近の" : `☆12 のプレイ譜面が ${minPlayed} 未満の`;
    return <p className="note">{reason}ため、登録者の獲得率は表示しません。</p>;
  }
  return (
    <ul className="note" aria-label="登録者の獲得率について">
      <li>
        <strong>登録者の獲得率</strong>
        は、あなたの推定レーティングと同じレーティングの ereter.net 登録者のうち、その譜面をプレイ済みの人が、現在そのランプ以上を獲得している割合です。
        <strong>1 回のプレイで獲得できる確率でも、あなたがこれから獲得できる見込みでもありません。</strong>
      </li>
      <li>
        獲得率は ereter の難易度値とは別に推定しています。レーティングが難易度値と同じでも、50% になるとは限りません。
      </li>
      {estimate.aboveRange ? (
        <li>登録者の上位 1% を超えるレーティングでは実際との差が大きいため、EXH-CLEAR の獲得率は表示しません。</li>
      ) : (
        <li>EXH-CLEAR は、挑戦していない人も母数に含むため低めに出ます。</li>
      )}
      <li>「参考値」は、実際との差が大きいおそれがあるものです。</li>
    </ul>
  );
}

function ProbabilityCell({ probability }: { probability: LampProbability | null }) {
  if (probability === null) return <td className="level probability">—</td>;
  const text = formatProbability(probability.value);
  return (
    <td className="level probability" title={`同じレーティングの登録者の ${text} が獲得済み`}>
      {probability.reference && <span className="reference">参考値</span>}
      {text}
    </td>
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
  /** 登録者の獲得率。なければ列を出さない */
  probabilityOf?: (lamp: RankedLamp) => LampProbability | null;
}

function LampList({ label, description, entries, lampHeader, showCurrent = false, probabilityOf }: LampListProps) {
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
              {probabilityOf && (
                <th scope="col" className="level-header">
                  登録者の
                  <br />
                  獲得率
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const { match: { chart, lamp }, gauge, level } = entry;
              return (
                <tr key={`${chart.chart_id}-${gauge}`}>
                  <td className="title" title={chart.title}>
                    {chart.title}
                  </td>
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
                  {probabilityOf && <ProbabilityCell probability={probabilityOf(entry)} />}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </details>
  );
}
