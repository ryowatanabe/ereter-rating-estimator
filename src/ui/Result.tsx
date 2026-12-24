import type { RatingEstimate } from "../core/rating/estimate";
import type { RatingParams } from "../core/rating/params";

interface Props {
  estimate: RatingEstimate;
  /** 貼り付けたときは null */
  fileName: string | null;
  params: RatingParams;
}

export function Result({ estimate, fileName, params }: Props) {
  const { floor } = params.output;
  const notes = [
    fileName !== null &&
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
