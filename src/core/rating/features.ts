import { GAUGES, type FeatureSettings, type Gauge, type RatingChart, type RatingParams } from "./params";

/** [chart_id, ランプコード] */
export type LampEntry = readonly [chartId: number, lampCode: number];

interface PlayedChart {
  chart: RatingChart;
  lamp: number;
}

interface Observation {
  value: number;
  cleared: boolean;
}

/** 計算に使う譜面 (譜面表にあり、NO PLAY でないもの) */
export function playedCharts(params: RatingParams, lamps: readonly LampEntry[]): PlayedChart[] {
  const byId = new Map(params.charts.map((c) => [c.chart_id, c]));
  return lamps.flatMap(([id, lamp]) => {
    const chart = byId.get(id);
    return chart && lamp > 0 ? [{ chart, lamp }] : [];
  });
}

/** ロジスティックモデルでの能力の MAP 推定。目的関数は凹なので解は一意。 */
function estimateAbility(observations: readonly Observation[], mle: FeatureSettings["mle"]): number {
  const { slope: s, prior_mean, prior_weight, max_iter, tol, max_step } = mle;
  let theta = prior_mean;
  for (let i = 0; i < max_iter; i++) {
    let residual = 0;
    let information = 0;
    for (const { value, cleared } of observations) {
      const p = 1 / (1 + Math.exp(-s * (theta - value)));
      residual += (cleared ? 1 : 0) - p;
      information += p * (1 - p);
    }
    const grad = s * residual - prior_weight * (theta - prior_mean);
    const hess = s * s * information + prior_weight;
    const step = Math.min(Math.max(grad / hess, -max_step), max_step);
    theta += step;
    if (Math.abs(step) < tol) break;
  }
  return theta;
}

/** 重み付き平均。対象がなければ 0。 */
function weightedMean(values: readonly number[], weight: (rank: number) => number): number {
  let num = 0;
  let den = 0;
  values.forEach((v, rank) => {
    const w = weight(rank);
    num += v * w;
    den += w;
  });
  return den > 0 ? num / den : 0;
}

/** 特徴量を params.features.names の順に返す。欠損は NaN。 */
export function computeFeatures(params: RatingParams, lamps: readonly LampEntry[]): number[] {
  const { gauge_threshold, mle, top_k, decay, band_edges } = params.features;
  const played = playedCharts(params, lamps);

  const observe = (g: Gauge): Observation[] =>
    played.map(({ chart, lamp }) => ({ value: chart[g], cleared: lamp >= gauge_threshold[g] }));
  const byGauge = GAUGES.map(observe);

  // 譜面ごとに、クリアした中で最も高いゲージの値 (GAUGES は低い順)
  const best = played
    .flatMap(({ chart, lamp }) => {
      const gauge = GAUGES.findLast((g) => lamp >= gauge_threshold[g]);
      return gauge ? [chart[gauge]] : [];
    })
    .sort((a, b) => b - a);

  const lowest = band_edges[0]!;
  const highest = band_edges.at(-1)!;
  const clearRates = byGauge.flatMap((observations) =>
    band_edges.map((band) => {
      const inBand = observations.filter(
        ({ value }) => Math.min(Math.max(Math.floor(value), lowest), highest) === band,
      );
      // 0 / 0 は NaN (欠損)。クリア 0 の場合の 0 とは区別する
      return inBand.filter((o) => o.cleared).length / inBand.length;
    }),
  );

  return [
    estimateAbility(byGauge.flat(), mle),
    ...byGauge.map((observations) => estimateAbility(observations, mle)),
    Math.log(Math.max(played.length, 1)),
    ...top_k.map((k) => weightedMean(best.slice(0, k), () => 1)),
    weightedMean(best, (rank) => decay ** rank),
    ...clearRates,
  ];
}
