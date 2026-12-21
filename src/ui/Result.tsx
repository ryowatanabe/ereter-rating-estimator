import type { RatingEstimate } from "../core/rating/estimate";
import type { RatingParams } from "../core/rating/params";

interface Props {
  estimate: RatingEstimate;
  fileName: string;
  params: RatingParams;
}

/** 誤差を小さく見せないよう、小数 2 桁に切り上げる (1e-9 は 2 進小数の端数で余分に上がるのを防ぐため) */
function formatError(value: number): string {
  return (Math.ceil(value * 100 - 1e-9) / 100).toFixed(2);
}

export function Result({ estimate, fileName, params }: Props) {
  const { floor } = params.output;
  const notes = [
    /sp_score/i.test(fileName) &&
      "ファイル名が SP のスコアデータのようです。DP のスコアデータか確認してください。",
    estimate.belowRange &&
      `ereter のレーティングの下限(${floor})付近です。これより下は ereter の尺度では表せません。`,
    estimate.aboveRange && "登録者の上位 1% を超えるため、精度が下がる可能性があります。",
    estimate.fewCharts &&
      `☆12 のプレイ譜面が ${params.range_check.min_played} 未満のため、誤差が大きくなります。`,
  ].filter((note) => note !== false);

  return (
    <section aria-label="推定結果" className="panel result">
      <p className="eyebrow">ESTIMATED RATING</p>
      <h2>推定レーティング</h2>
      <p className="rating">{estimate.belowRange ? `${floor} 以下` : estimate.rating.toFixed(2)}</p>
      {!estimate.belowRange && (
        <p className="error-range">±{formatError(estimate.absErrorP90)} 程度(9 割の人がこの範囲)</p>
      )}
      <p className="note">計算に使った ☆12: {estimate.playedCount} 譜面</p>
      {notes.length > 0 && (
        <ul aria-label="注意" className="warnings">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
