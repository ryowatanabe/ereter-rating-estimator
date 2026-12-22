import { useState } from "react";

export interface Segment {
  /** 色 (style.css の data-fill) と対応する */
  key: string;
  label: string;
}

export interface BarRow {
  label: string;
  /** segments と同じ順の件数 */
  counts: number[];
  /** 達成とみなす件数 */
  achieved: number;
}

interface Props {
  /** 表の名前の前半 (「ereter 難易度別」など) */
  name: string;
  segments: Segment[];
  /** 凡例と内訳の行数 */
  legendRows: number;
  rows: BarRow[];
  /** 右端の割合の見出し */
  rateHeader: string;
  /** 棒の表の名前の後半 */
  rateName: string;
}

const sum = (counts: number[]) => counts.reduce((a, b) => a + b, 0);

function rateText({ counts, achieved }: BarRow): string {
  const total = sum(counts);
  // 残りがあるのに 100% と見せないよう切り捨てる
  return total === 0 ? "—" : `${achieved} / ${total} (${Math.floor((achieved / total) * 100)}%)`;
}

/** 凡例、100% 積み上げの横棒、件数の表 */
export function StackedBars({ name, segments, legendRows, rows, rateHeader, rateName }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const columns = { gridTemplateRows: `repeat(${legendRows}, auto)` };

  return (
    <>
      <ul className="legend" aria-label="凡例" style={columns}>
        {segments.map(({ key, label }) => (
          <li key={key}>
            <span className="swatch" data-fill={key} />
            {label}
          </li>
        ))}
      </ul>
      <table className="distribution" aria-label={`${name}の${rateName}`}>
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
              {rateHeader}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td>
                {sum(row.counts) > 0 && (
                  <div className="bar" onPointerEnter={() => setActive(row.label)} onPointerLeave={() => setActive(null)}>
                    <div className="stack">
                      {segments.map(
                        ({ key }, j) =>
                          row.counts[j]! > 0 && (
                            <span key={key} data-segment={key} data-fill={key} style={{ flexGrow: row.counts[j] }} />
                          ),
                      )}
                    </div>
                    {active === row.label && (
                      // 画面の外にはみ出さないよう、下半分では棒の上に出す
                      <div role="tooltip" className={i >= rows.length / 2 ? "tooltip above" : "tooltip"}>
                        <p>{row.label}</p>
                        <ul style={columns}>
                          {segments.map(({ key, label }, j) => (
                            <li key={key}>
                              <span className="swatch" data-fill={key} />
                              <b>{row.counts[j]}</b> {label}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </td>
              <td className="level">{rateText(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="chart-list">
        <summary>件数を表で見る</summary>
        <table className="counts" aria-label={`${name}の件数`}>
          <thead>
            <tr>
              <th scope="col">難易度</th>
              {segments.map(({ key, label }) => (
                <th key={key} scope="col" className="level">
                  {/* 「獲得済み E-CLEAR」のような見出しは 2 行にする */}
                  {(label === "NO PLAY" ? [label] : label.split(" ")).map((line) => (
                    <span key={line} className="line">
                      {line}
                    </span>
                  ))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {segments.map(({ key }, j) => (
                  <td key={key} className="level">
                    {row.counts[j]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
