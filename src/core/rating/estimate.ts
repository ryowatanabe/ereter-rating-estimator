import { computeFeatures, playedCharts, type LampEntry } from "./features";
import { predict } from "./model";
import type { RatingParams } from "./params";

export interface RatingEstimate {
  /** 下限を適用する前のモデルの出力 */
  raw: number;
  rating: number;
  /** 登録者のほぼ全員より弱い入力。rating は下限になる */
  belowRange: boolean;
  /** 登録者の上位 1% より強い入力 */
  aboveRange: boolean;
  fewCharts: boolean;
  playedCount: number;
  absErrorMedian: number;
  absErrorP90: number;
}

export function estimateRating(params: RatingParams, lamps: readonly LampEntry[]): RatingEstimate {
  const { range_check, output, uncertainty_by_played: bins } = params;
  const x = computeFeatures(params, lamps);
  const m3 = x[params.features.names.indexOf("m3")]!;
  const raw = predict(params.model, x);
  const n = playedCharts(params, lamps).length;
  const belowRange = m3 < range_check.m3_low;
  const bin = bins.find((b) => b.n_min <= n && n < b.n_max) ?? bins.at(-1)!;
  return {
    raw,
    rating: belowRange ? output.floor : Math.max(raw, output.floor),
    belowRange,
    aboveRange: m3 > range_check.m3_high,
    fewCharts: n < range_check.min_played,
    playedCount: n,
    absErrorMedian: bin.abs_error_median,
    absErrorP90: bin.abs_error_p90,
  };
}
