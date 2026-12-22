import { describe, expect, it } from "vitest";
import { estimateRating } from "../src/core/rating/estimate";
import { computeFeatures } from "../src/core/rating/features";
import { predict } from "../src/core/rating/model";
import { parseRatingParams, type RatingParams } from "../src/core/rating/params";
import { loadParams, loadRawParams, loadVectors } from "./helpers";

const params = loadParams();
const { vectors, ...vectorMeta } = loadVectors();
const TOLERANCE = 1e-9;

describe("参照実装との一致 (test_vectors.json)", () => {
  it("パラメータと検証ベクトルが同じデータから作られている", () => {
    expect(vectors.length).toBeGreaterThan(0);
    expect(vectorMeta.schema_version).toBe(params.schema_version);
    expect(vectorMeta.data_snapshot).toBe(params.data_snapshot);
  });

  it.each(vectors)("特徴量: $description", ({ lamps, features }) => {
    const actual = computeFeatures(params, lamps);
    expect(Object.keys(features).sort()).toEqual([...params.features.names].sort());
    params.features.names.forEach((name, i) => {
      const want = features[name];
      if (want === null) expect(actual[i], name).toBeNaN();
      else expect(Math.abs(actual[i]! - want!), name).toBeLessThanOrEqual(TOLERANCE);
    });
  });

  it.each(vectors)("推定結果: $description", ({ lamps, expected }) => {
    const r = estimateRating(params, lamps);
    expect(Math.abs(r.raw - expected.raw)).toBeLessThanOrEqual(TOLERANCE);
    expect(Math.abs(r.rating - expected.rating)).toBeLessThanOrEqual(TOLERANCE);
    expect({
      below_range: r.belowRange,
      above_range: r.aboveRange,
      few_charts: r.fewCharts,
      n_played: r.playedCount,
      abs_error_median: r.absErrorMedian,
      abs_error_p90: r.absErrorP90,
    }).toEqual({
      below_range: expected.below_range,
      above_range: expected.above_range,
      few_charts: expected.few_charts,
      n_played: expected.n_played,
      abs_error_median: expected.abs_error_median,
      abs_error_p90: expected.abs_error_p90,
    });
  });
});

/** 譜面表だけを差し替えた小さなパラメータ */
const withCharts = (values: [ec: number, hc: number, exh: number][]): RatingParams => ({
  ...params,
  charts: values.map(([ec, hc, exh], i) => ({
    chart_id: i + 1,
    title: `song${i + 1}`,
    difficulty: "ANOTHER",
    ec,
    hc,
    exh,
  })),
});

const feature = (p: RatingParams, lamps: [number, number][], name: string) => {
  const i = p.features.names.indexOf(name);
  expect(i, name).toBeGreaterThanOrEqual(0);
  return computeFeatures(p, lamps)[i];
};

describe("特徴量の境界", () => {
  it("譜面が 0 なら能力は事前平均、集計は 0、割合は欠損になる", () => {
    const p = withCharts([]);
    for (const m of ["m3", "m_ec", "m_hc", "m_exh"]) expect(feature(p, [], m)).toBe(7);
    for (const m of ["logn", "top10", "top50", "decay95"]) expect(feature(p, [], m)).toBe(0);
    expect(feature(p, [], "frac_ec_0")).toBeNaN();
  });

  it("NO PLAY と譜面表にない譜面は計算に影響しない", () => {
    const p = withCharts([[3, 5, 7], [4, 6, 8]]);
    expect(computeFeatures(p, [[1, 4], [2, 0], [999, 7]])).toEqual(computeFeatures(p, [[1, 4]]));
  });

  it("ASSIST CLEAR は未クリア、EASY CLEAR は EC クリアとして数える", () => {
    const p = withCharts([[3, 5, 7]]);
    expect(feature(p, [[1, 2]], "frac_ec_3")).toBe(0);
    expect(feature(p, [[1, 2]], "top10")).toBe(0);
    expect(feature(p, [[1, 3]], "frac_ec_3")).toBe(1);
    expect(feature(p, [[1, 3]], "frac_hc_5")).toBe(0);
    expect(feature(p, [[1, 3]], "top10")).toBe(3);
  });

  it("クリアした最も高いゲージの値を使う", () => {
    const p = withCharts([[3, 5, 7]]);
    expect(feature(p, [[1, 4]], "top10")).toBe(3);
    expect(feature(p, [[1, 5]], "top10")).toBe(5);
    expect(feature(p, [[1, 6]], "top10")).toBe(7);
    expect(feature(p, [[1, 7]], "top10")).toBe(7);
  });

  it("top10 は上位 10 個だけを平均し、decay95 は順位で重み付けする", () => {
    const p = withCharts(Array.from({ length: 11 }, (_, i) => [i + 1, 12, 13]));
    const lamps = p.charts.map((c): [number, number] => [c.chart_id, 3]);
    expect(feature(p, lamps, "top10")).toBeCloseTo(6.5, 12); // 2〜11 の平均
    const two = withCharts([[2, 12, 13], [4, 12, 13]]);
    expect(feature(two, [[1, 3], [2, 3]], "decay95")).toBeCloseTo((4 + 2 * 0.95) / 1.95, 12);
  });

  it("範囲外の難易度値は端の帯に入る", () => {
    const p = withCharts([[-0.5, 14.99, 16.2]]);
    expect(feature(p, [[1, 7]], "frac_ec_0")).toBe(1);
    expect(feature(p, [[1, 7]], "frac_hc_14")).toBe(1);
    expect(feature(p, [[1, 7]], "frac_exh_14")).toBe(1);
  });
});

describe("モデルの予測", () => {
  const model = {
    n_features: 1,
    baseline: 10,
    trees: [
      {
        feature: [0, 0, 0],
        threshold: [2, 0, 0],
        missing_left: [false, false, false],
        left: [1, 0, 0],
        right: [2, 0, 0],
        is_leaf: [false, true, true],
        value: [0, 1, -1],
      },
    ],
  };
  const missingLeft = {
    ...model,
    trees: [{ ...model.trees[0]!, missing_left: [true, false, false] }],
  };

  it("しきい値と等しい値は左、超える値は右に進む", () => {
    expect(predict(model, [2])).toBe(11);
    expect(predict(model, [2.0000001])).toBe(9);
  });

  it("欠損は missing_left に従う", () => {
    expect(predict(model, [NaN])).toBe(9);
    expect(predict(missingLeft, [NaN])).toBe(11);
  });

  it("特徴量の数が合わなければエラーにする", () => {
    expect(() => predict(model, [1, 2])).toThrow(/特徴量/);
  });
});

describe("出力ルール", () => {
  const lamps = vectors[1]!.lamps;
  const m3 = vectors[1]!.features.m3!;
  const withRange = (m3_low: number, m3_high: number) => ({
    ...params,
    range_check: { ...params.range_check, m3_low, m3_high },
  });

  it("m3 が下限未満なら raw によらず rating を下限にする", () => {
    const r = estimateRating(withRange(m3 + 0.1, 99), lamps);
    expect(r.raw).toBeGreaterThan(params.output.floor);
    expect(r).toMatchObject({ belowRange: true, aboveRange: false, rating: params.output.floor });
  });

  it("m3 が上限を超えても推定値は変えず、フラグだけ立てる", () => {
    const r = estimateRating(withRange(-99, m3 - 0.1), lamps);
    expect(r).toMatchObject({ belowRange: false, aboveRange: true, rating: r.raw });
  });

  it("プレイ譜面数 30 を境に few_charts と誤差の目安が切り替わる", () => {
    const played = lamps.filter(([, lamp]) => lamp > 0);
    const at29 = estimateRating(params, played.slice(0, 29));
    const at30 = estimateRating(params, played.slice(0, 30));
    expect(at29).toMatchObject({ fewCharts: true, absErrorP90: 2.279 });
    expect(at30).toMatchObject({ fewCharts: false, absErrorP90: 0.619 });
  });

  it("誤差の区間の範囲外では最後の区間を使う", () => {
    const [first] = params.uncertainty_by_played;
    const r = estimateRating({ ...params, uncertainty_by_played: [first!] }, lamps);
    expect(r.absErrorP90).toBe(first!.abs_error_p90);
  });
});

describe("パラメータの検証", () => {
  it("対応していない schema_version を拒否する", () => {
    expect(() => parseRatingParams({ ...loadRawParams(), schema_version: 2 })).toThrow(/schema_version/);
  });

  it("特徴量の定義が実装と違えば拒否する", () => {
    const raw = loadRawParams();
    const features = raw.features as { names: string[] };
    const names = [...features.names];
    [names[0], names[1]] = [names[1]!, names[0]!];
    expect(() => parseRatingParams({ ...raw, features: { ...features, names } })).toThrow(/特徴量/);
  });

  it("ランプコードの定義が実装と違えば拒否する", () => {
    const raw = loadRawParams();
    const lamp_codes = { ...(raw.lamp_codes as object), CLEAR: 5 };
    expect(() => parseRatingParams({ ...raw, lamp_codes })).toThrow(/ランプ/);
  });

  it("獲得確率のパラメータがなければ拒否する", () => {
    const raw = loadRawParams();
    delete raw.clear_probability;
    expect(() => parseRatingParams(raw)).toThrow(/獲得確率/);
  });

  it("オブジェクトでない値を拒否する", () => {
    expect(() => parseRatingParams(null)).toThrow(/形式/);
  });
});
