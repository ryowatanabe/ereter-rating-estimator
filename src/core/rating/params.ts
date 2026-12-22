import { LAMPS, type Difficulty, type Lamp } from "../types";

export const GAUGES = ["ec", "hc", "exh"] as const;
export type Gauge = (typeof GAUGES)[number];

const SUPPORTED_SCHEMA_VERSION = 1;

export interface RatingChart extends Record<Gauge, number> {
  chart_id: number;
  title: string;
  difficulty: Difficulty;
}

export interface Tree {
  feature: number[];
  threshold: number[];
  missing_left: boolean[];
  left: number[];
  right: number[];
  is_leaf: boolean[];
  value: number[];
}

export interface Model {
  n_features: number;
  baseline: number;
  trees: Tree[];
}

export interface FeatureSettings {
  names: string[];
  gauge_threshold: Record<Gauge, number>;
  mle: {
    slope: number;
    prior_mean: number;
    prior_weight: number;
    max_iter: number;
    tol: number;
    max_step: number;
  };
  top_k: number[];
  decay: number;
  band_edges: number[];
}

/** 獲得確率の曲線 u / (1 + exp(-a (rating - d)))。d は 50% 点でも ereter の難易度でもない */
export interface GaugeCurve {
  a: number;
  d: number;
  u: number;
  low_confidence: boolean;
}

/** 推定できないゲージは null */
export interface ClearProbabilityItem extends Record<Gauge, GaugeCurve | null> {
  chart_id: number;
}

export interface ClearProbabilityParams {
  rating_min: number;
  rating_max: number;
  items: ClearProbabilityItem[];
}

/** rating_params.json のうち、このツールが使う部分 */
export interface RatingParams {
  schema_version: number;
  data_snapshot: string;
  charts: RatingChart[];
  lamp_codes: Record<Lamp, number>;
  features: FeatureSettings;
  model: Model;
  output: { floor: number };
  range_check: { m3_low: number; m3_high: number; min_played: number };
  uncertainty_by_played: {
    n_min: number;
    n_max: number;
    abs_error_median: number;
    abs_error_p90: number;
  }[];
  clear_probability: ClearProbabilityParams;
}

/** 実装が計算する特徴量の名前 (computeFeatures の並び順) */
export function featureNames({ top_k, band_edges }: FeatureSettings): string[] {
  return [
    "m3",
    ...GAUGES.map((g) => `m_${g}`),
    "logn",
    ...top_k.map((k) => `top${k}`),
    "decay95",
    ...GAUGES.flatMap((g) => band_edges.map((b) => `frac_${g}_${b}`)),
  ];
}

/**
 * rating_params.json の内容を、この実装で扱えることを確かめてから返す。
 * 同梱ファイルなので全項目の型は調べず、黙って誤った値を出しうる食い違いだけを検査する。
 */
export function parseRatingParams(value: unknown): RatingParams {
  if (typeof value !== "object" || value === null) {
    throw new Error("パラメータの形式が正しくありません");
  }
  const params = value as RatingParams;
  if (params.schema_version !== SUPPORTED_SCHEMA_VERSION) {
    throw new Error(`対応していない schema_version です: ${params.schema_version}`);
  }
  const expected = featureNames(params.features);
  const actual = params.features.names;
  if (actual.length !== expected.length || expected.some((name, i) => name !== actual[i])) {
    throw new Error("パラメータの特徴量の定義が、この実装と一致しません");
  }
  if (LAMPS.some((lamp, code) => params.lamp_codes[lamp] !== code)) {
    throw new Error("パラメータのランプコードの定義が、この実装と一致しません");
  }
  // schema_version を変えずに追加された項目なので、古いファイルにはない
  if (!params.clear_probability) {
    throw new Error("パラメータに獲得確率 (clear_probability) がありません");
  }
  return params;
}
