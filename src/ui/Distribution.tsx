import { useMemo, useState } from "react";
import type { ChartMatch } from "../core/matching/match";
import { countByLevel, type LevelBand } from "../core/ranking/distribution";
import { GAUGES, type Gauge } from "../core/rating/params";
import { GAUGE_LAMPS, LAMP_LABELS } from "./badges";

const STEPS = [1, 0.5];

/** 積み上げの順。獲得済み、未獲得のそれぞれを E・H・EXH の順に並べる */
const SEGMENTS = (["earned", "unearned"] as const).flatMap((state) =>
  GAUGES.map((gauge) => ({
    key: `${state}-${gauge}`,
    label: `${state === "earned" ? "獲得済み" : "未獲得"} ${LAMP_LABELS[GAUGE_LAMPS[gauge]]}`,
    count: (band: LevelBand) => band[state][gauge],
  })),
);

const bandLabel = ({ from, to }: LevelBand) => `${from.toFixed(2)}〜${to.toFixed(2)}`;

function earnedText({ earned, total }: LevelBand): string {
  if (total === 0) return "—";
  const count = earned.ec + earned.hc + earned.exh;
  // 残りがあるのに 100% と見せないよう切り捨てる
  return `${count} / ${total} (${Math.floor((count / total) * 100)}%)`;
}

interface Props {
  matches: ChartMatch[];
  threshold: Record<Gauge, number>;
}

export function Distribution({ matches, threshold }: Props) {
  const [step, setStep] = useState(STEPS[0]!);
  const [active, setActive] = useState<number | null>(null);
  // 難易度の高い帯を上に置く
  const bands = useMemo(() => countByLevel(matches, threshold, step).toReversed(), [matches, threshold, step]);

  return (
    <section aria-label="難易度別の獲得状況" className="panel">
      <p className="eyebrow">LAMP DISTRIBUTION</p>
      <div className="heading">
        <h2>難易度別の獲得状況</h2>
        <label>
          刻み{" "}
          <select
            value={step}
            onChange={(e) => {
              setStep(Number(e.target.value));
              setActive(null);
            }}
          >
            {STEPS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="note">
        ereter.net の難易度(EC / HC / EXH)の帯ごとに、E-CLEAR・H-CLEAR・EXH-CLEAR をどれだけ獲得したかの割合です。未獲得には、未プレイの譜面を含みます。
      </p>
      <ul className="legend" aria-label="凡例">
        {SEGMENTS.map(({ key, label }) => (
          <li key={key}>
            <span className="swatch" data-fill={key} />
            {label}
          </li>
        ))}
      </ul>
      <table className="distribution" aria-label="難易度別の獲得率">
        <thead>
          <tr>
            <th scope="col">難易度</th>
            <th scope="col">
              <span className="scale">
                <span>0%</span>
                <span>50%</span>
                <span>100%</span>
              </span>
            </th>
            <th scope="col" className="level">
              獲得率
            </th>
          </tr>
        </thead>
        <tbody>
          {bands.map((band, i) => (
            <tr key={band.from}>
              <th scope="row">{bandLabel(band)}</th>
              <td>
                {band.total > 0 && (
                  <div className="bar" onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}>
                    <div className="stack">
                      {SEGMENTS.filter(({ count }) => count(band) > 0).map(({ key, count }) => (
                        <span key={key} data-segment={key} data-fill={key} style={{ flexGrow: count(band) }} />
                      ))}
                    </div>
                    {active === i && <Tooltip band={band} above={i >= bands.length / 2} />}
                  </div>
                )}
              </td>
              <td className="level">{earnedText(band)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="chart-list">
        <summary>件数を表で見る</summary>
        <table aria-label="難易度別の件数">
          <thead>
            <tr>
              <th scope="col">難易度</th>
              {SEGMENTS.map(({ key, label }) => (
                <th key={key} scope="col" className="level">
                  {label.split(" ").map((line) => (
                    <span key={line} className="line">
                      {line}
                    </span>
                  ))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bands.map((band) => (
              <tr key={band.from}>
                <th scope="row">{bandLabel(band)}</th>
                {SEGMENTS.map(({ key, count }) => (
                  <td key={key} className="level">
                    {count(band)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

/** 画面の外にはみ出さないよう、下半分の帯では棒の上に出す */
function Tooltip({ band, above }: { band: LevelBand; above: boolean }) {
  return (
    <div role="tooltip" className={above ? "tooltip above" : "tooltip"}>
      <p>{bandLabel(band)}</p>
      <ul>
        {SEGMENTS.map(({ key, label, count }) => (
          <li key={key}>
            <span className="swatch" data-fill={key} />
            <b>{count(band)}</b> {label}
          </li>
        ))}
      </ul>
    </div>
  );
}
