import type { RatingEstimate } from "./estimate";
import { GAUGES, type ClearProbabilityItem, type ClearProbabilityParams, type Gauge, type RatingParams } from "./params";

/** プレイ譜面数がこれ未満なら参考値とする */
const RELIABLE_PLAYED = 100;
/** レーティングがこれ以上なら、EXH は参考値とする (狙うかどうかの個人差が大きいため) */
const EXH_REFERENCE_RATING = 13;

/**
 * レーティング rating の登録者のうち、その譜面をプレイ済みの人が、現在そのランプ以上を持っている割合。
 * 1 回のプレイで成功する確率でも、未獲得の人が今後獲得する確率でもない。
 * 推定できないゲージは null。
 */
export function clearProbabilities(
  { rating_min, rating_max }: ClearProbabilityParams,
  item: ClearProbabilityItem,
  rating: number,
): Record<Gauge, number | null> {
  const r = Math.min(Math.max(rating, rating_min), rating_max);
  const result: Record<Gauge, number | null> = { ec: null, hc: null, exh: null };
  // ゲージごとに独立に推定した値なので、下のゲージ (GAUGES は低い順) を超えないように切り下げる
  let cap = 1;
  for (const gauge of GAUGES) {
    const curve = item[gauge];
    if (curve === null) continue;
    cap = Math.min(cap, curve.u / (1 + Math.exp(-curve.a * (r - curve.d))));
    result[gauge] = cap;
  }
  return result;
}

/** 獲得確率を表示できる推定結果か。レーティングが当てにならないときは、どのランプにも表示しない */
export const canShowProbability = (estimate: RatingEstimate) => !estimate.belowRange && !estimate.fewCharts;

export interface LampProbability {
  value: number;
  /** ずれが大きいおそれがあり、参考値とするもの */
  reference: boolean;
}

/** 画面に出す獲得確率。表示しない場合は null */
export function lampProbability(
  params: RatingParams,
  estimate: RatingEstimate,
  chartId: number,
  gauge: Gauge,
): LampProbability | null {
  if (!canShowProbability(estimate) || (estimate.aboveRange && gauge === "exh")) return null;
  const cp = params.clear_probability;
  const item = cp.items.find((i) => i.chart_id === chartId);
  const curve = item?.[gauge];
  if (!item || !curve) return null;
  const value = clearProbabilities(cp, item, estimate.rating)[gauge];
  if (value === null) return null;
  return {
    value,
    reference:
      curve.low_confidence ||
      estimate.playedCount < RELIABLE_PLAYED ||
      (gauge === "exh" && estimate.rating >= EXH_REFERENCE_RATING),
  };
}

/** 整数の %。言い切りになる 0% と 100% は使わない */
export function formatProbability(value: number): string {
  if (value < 0.01) return "<1%";
  if (value > 0.99) return ">99%";
  return `${Math.round(value * 100)}%`;
}
