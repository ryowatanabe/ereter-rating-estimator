import { describe, expect, it } from "vitest";
import { estimateRating, type RatingEstimate } from "../src/core/rating/estimate";
import { GAUGES, type ClearProbabilityItem, type GaugeCurve, type RatingParams } from "../src/core/rating/params";
import { clearProbabilities, formatProbability, lampProbability } from "../src/core/rating/probability";
import { loadParams, loadVectors } from "./helpers";

const params = loadParams();
const cp = params.clear_probability;
const { vectors, clear_probability_vectors: probabilityVectors } = loadVectors();

/** レーティング 7 での値が u / 2 になる曲線 */
const curve = (u: number, low_confidence = false): GaugeCurve => ({ a: 1, d: 7, u, low_confidence });

describe("獲得確率: 参照実装との一致 (clear_probability_vectors)", () => {
  it("検証ベクトルが 90 件ある", () => {
    expect(probabilityVectors).toHaveLength(90);
  });

  it.each(probabilityVectors)("譜面 $chart_id の $gauge、レーティング $rating", ({ chart_id, gauge, rating, expected }) => {
    const item = cp.items.find((i) => i.chart_id === chart_id)!;
    expect(Math.abs(clearProbabilities(cp, item, rating)[gauge]! - expected)).toBeLessThanOrEqual(1e-9);
  });

  it("譜面表のすべての譜面に、獲得確率のパラメータが 1 つずつある", () => {
    const ids = (list: { chart_id: number }[]) => list.map((e) => e.chart_id).sort((a, b) => a - b);
    expect(ids(cp.items)).toEqual(ids(params.charts));
  });
});

describe("獲得確率: ゲージの順序と null", () => {
  const at7 = (ec: GaugeCurve | null, hc: GaugeCurve | null, exh: GaugeCurve | null) =>
    clearProbabilities(cp, { chart_id: 1, ec, hc, exh }, 7);

  it("上のゲージが下のゲージを超えないよう切り下げる", () => {
    expect(at7(curve(0.4), curve(0.8), curve(0.6))).toEqual({ ec: 0.2, hc: 0.2, exh: 0.2 });
    expect(at7(curve(0.8), curve(0.6), curve(0.4))).toEqual({ ec: 0.4, hc: 0.3, exh: 0.2 });
  });

  it("null のゲージは null のままにし、その下のゲージと比べる", () => {
    expect(at7(curve(0.4), null, curve(0.8))).toEqual({ ec: 0.2, hc: null, exh: 0.2 });
    expect(at7(null, curve(0.4), curve(0.8))).toEqual({ ec: null, hc: 0.2, exh: 0.2 });
    expect(at7(null, null, curve(0.8))).toEqual({ ec: null, hc: null, exh: 0.4 });
    expect(at7(null, null, null)).toEqual({ ec: null, hc: null, exh: null });
  });
});

describe("獲得確率: 表示の出し分け", () => {
  const withItem = (item: Partial<ClearProbabilityItem> = {}): RatingParams => ({
    ...params,
    clear_probability: {
      ...cp,
      items: [{ chart_id: 1, ec: curve(0.9), hc: curve(0.8), exh: curve(0.7), ...item }],
    },
  });
  const base: RatingEstimate = {
    raw: 7,
    rating: 7,
    belowRange: false,
    aboveRange: false,
    fewCharts: false,
    playedCount: 100,
    absErrorMedian: 0.1,
    absErrorP90: 0.3,
  };
  /** ゲージごとの表示 (— は非表示、* は参考値) */
  const shown = (estimate: Partial<RatingEstimate>, item?: Partial<ClearProbabilityItem>) =>
    GAUGES.map((g) => {
      const p = lampProbability(withItem(item), { ...base, ...estimate }, 1, g);
      return p === null ? "—" : p.reference ? "*" : "表示";
    });

  it("通常は、すべてのゲージを参考値とせずに表示する", () => {
    expect(shown({})).toEqual(["表示", "表示", "表示"]);
    expect(lampProbability(withItem(), base, 1, "hc")!.value).toBe(0.4);
  });

  it("レーティングが下限より低いときは表示しない", () => {
    expect(shown({ belowRange: true, rating: 0.5 })).toEqual(["—", "—", "—"]);
  });

  it("上位 1% を超えるときは EXH だけ表示しない", () => {
    expect(shown({ aboveRange: true, rating: 14 })).toEqual(["表示", "表示", "—"]);
  });

  it("レーティング 13 以上では EXH だけ参考値にする", () => {
    expect(shown({ rating: 12.999 })).toEqual(["表示", "表示", "表示"]);
    expect(shown({ rating: 13 })).toEqual(["表示", "表示", "*"]);
  });

  it("low_confidence のゲージだけ参考値にする", () => {
    expect(shown({}, { hc: curve(0.8, true) })).toEqual(["表示", "*", "表示"]);
  });

  it("null のゲージだけ表示しない", () => {
    expect(shown({}, { hc: null })).toEqual(["表示", "—", "表示"]);
  });

  it("パラメータのない譜面は表示しない", () => {
    expect(lampProbability(withItem(), base, 2, "ec")).toBeNull();
  });

  it.each([
    [29, "—"],
    [30, "*"],
    [99, "*"],
    [100, "表示"],
  ])("プレイ %i 譜面なら %s", (count, expected) => {
    const { lamps } = vectors.find((v) => /θ=7\.0, 譜面の 100%/.test(v.description))!;
    const estimate = estimateRating(params, lamps.filter(([, lamp]) => lamp > 0).slice(0, count));
    expect(estimate).toMatchObject({ playedCount: count, belowRange: false, aboveRange: false });
    expect(shown(estimate)).toEqual([expected, expected, expected]);
  });
});

describe("獲得確率: 書式", () => {
  it.each([
    [0, "<1%"],
    [0.0099, "<1%"],
    [0.01, "1%"],
    [0.624, "62%"],
    [0.625, "63%"],
    [0.9899, "99%"],
    [0.99, "99%"],
    [0.9901, ">99%"],
    [1, ">99%"],
  ])("%d は「%s」", (value, text) => {
    expect(formatProbability(value)).toBe(text);
  });
});
