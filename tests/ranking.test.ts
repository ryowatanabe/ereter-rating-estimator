import { describe, expect, it } from "vitest";
import type { ChartMatch, MatchStatus } from "../src/core/matching/match";
import { countByLevel, countLampsByLevel } from "../src/core/ranking/distribution";
import { rankLamps } from "../src/core/ranking/lamps";
import type { Lamp } from "../src/core/types";
import { loadParams } from "./helpers";

const threshold = loadParams().features.gauge_threshold;
const match = (
  chart_id: number,
  [ec, hc, exh]: [number, number, number],
  lamp: Lamp | null,
  status: MatchStatus = lamp === null || lamp === "NO PLAY" ? "unplayed" : "used",
): ChartMatch => ({ chart: { chart_id, title: `曲${chart_id}`, difficulty: "ANOTHER", ec, hc, exh }, status, lamp, reason: null });
const summary = (list: ReturnType<typeof rankLamps>["earned"]) => list.map((e) => [e.match.chart.chart_id, e.gauge, e.level]);

describe("課題ランプと会心のランプ", () => {
  it.each<[Lamp | null, string[]]>([
    [null, []],
    ["NO PLAY", []],
    ["FAILED", []],
    ["ASSIST CLEAR", []],
    ["EASY CLEAR", ["ec"]],
    ["CLEAR", ["ec"]],
    ["HARD CLEAR", ["ec", "hc"]],
    ["EX HARD CLEAR", ["ec", "hc", "exh"]],
    ["FULLCOMBO CLEAR", ["ec", "hc", "exh"]],
  ])("%s で獲得済みなのは %j", (lamp, gauges) => {
    const { earned, unearned } = rankLamps([match(1, [1, 2, 3], lamp)], threshold);
    expect(earned.map((e) => e.gauge).sort()).toEqual([...gauges].sort());
    expect(unearned.map((e) => e.gauge)).toEqual(["ec", "hc", "exh"].filter((g) => !gauges.includes(g)));
  });

  it("譜面とランプの組ごとに、未獲得は難易度の低い順、獲得済みは高い順に並べる", () => {
    const { unearned, earned } = rankLamps(
      [match(1, [2, 5, 9], "EASY CLEAR"), match(2, [6, 8, 11], "HARD CLEAR"), match(3, [4, 7, 10], "NO PLAY")],
      threshold,
    );
    expect(summary(unearned)).toEqual([[3, "ec", 4], [1, "hc", 5], [3, "hc", 7], [1, "exh", 9], [3, "exh", 10], [2, "exh", 11]]);
    expect(summary(earned)).toEqual([[2, "hc", 8], [2, "ec", 6], [1, "ec", 2]]);
  });

  it("AC 専用と除外の譜面は、ランプがあっても入れない", () => {
    const r = rankLamps([match(1, [1, 2, 3], "CLEAR", "ac-only"), match(2, [1, 2, 3], "CLEAR", "excluded")], threshold);
    expect(r).toEqual({ unearned: [], earned: [] });
  });

  it("難易度が同じなら、どちらの一覧でも chart_id の順に並べる", () => {
    const matches = [match(9, [5, 6, 7], "EASY CLEAR"), match(2, [5, 6, 7], "EASY CLEAR")];
    const { unearned, earned } = rankLamps(matches, threshold);
    expect(summary(earned)).toEqual([[2, "ec", 5], [9, "ec", 5]]);
    expect(summary(unearned).slice(0, 2)).toEqual([[2, "hc", 6], [9, "hc", 6]]);
  });
});

describe("難易度帯ごとの獲得状況", () => {
  const none = { ec: 0, hc: 0, exh: 0 };

  it("譜面とランプの組を難易度帯に分け、獲得済みと未獲得をランプごとに数える", () => {
    const matches = [match(1, [1.2, 2.5, 3.9], "HARD CLEAR"), match(2, [1.7, 2.1, 3.0], "CLEAR"), match(3, [1.0, 3.2, 3.3], null)];
    expect(countByLevel(matches, threshold, 1)).toEqual([
      { from: 1, to: 1.99, earned: { ...none, ec: 2 }, unearned: { ...none, ec: 1 }, total: 3 },
      { from: 2, to: 2.99, earned: { ...none, hc: 1 }, unearned: { ...none, hc: 1 }, total: 2 },
      { from: 3, to: 3.99, earned: none, unearned: { ec: 0, hc: 1, exh: 3 }, total: 4 },
    ]);
  });

  it("0.5 刻みにでき、間に譜面のない難易度帯も空のまま残す", () => {
    const bands = countByLevel([match(1, [0.8, 1.5, 3.0], "EASY CLEAR")], threshold, 0.5);
    expect(bands.map((b) => [b.from, b.to, b.total])).toEqual([
      [0.5, 0.99, 1], [1, 1.49, 0], [1.5, 1.99, 1], [2, 2.49, 0], [2.5, 2.99, 0], [3, 3.49, 1],
    ]);
  });

  it("画面に出す小数 2 桁の値で分ける (1.4949 は 1.49、1.496 は 1.50)", () => {
    const bands = countByLevel([match(1, [1.4949, 1.496, 1.9951], null)], threshold, 0.5);
    expect(bands.map((b) => [b.from, b.unearned])).toEqual([
      [1, { ...none, ec: 1 }], [1.5, { ...none, hc: 1 }], [2, { ...none, exh: 1 }],
    ]);
  });

  it("AC 専用と除外の譜面は数えず、対象がなければ空を返す", () => {
    expect(countByLevel([match(1, [1, 2, 3], "CLEAR", "ac-only"), match(2, [1, 2, 3], "CLEAR", "excluded")], threshold, 1)).toEqual([]);
  });
});

describe("非公式難易度ごとのクリアランプ", () => {
  it("難易度ごとにランプの譜面数を数え、難易度の昇順で返す。値のない譜面は数えない", () => {
    const rows = countLampsByLevel([
      { level: 12.3, lamp: "CLEAR" },
      { level: 11.8, lamp: null },
      { level: 12.3, lamp: "CLEAR" },
      { level: undefined, lamp: "HARD CLEAR" },
      { level: 12.3, lamp: "FULLCOMBO CLEAR" },
      { level: 11.8, lamp: "NO PLAY" },
    ]);
    expect(rows.map((r) => [r.level, r.total])).toEqual([[11.8, 2], [12.3, 3]]);
    // CSV に曲がない (null) 譜面は NO PLAY に数える
    expect(rows[0]!.counts).toMatchObject({ "NO PLAY": 2, CLEAR: 0 });
    expect(rows[1]!.counts).toMatchObject({ "NO PLAY": 0, CLEAR: 2, "HARD CLEAR": 0, "FULLCOMBO CLEAR": 1 });
  });

  it("対象がなければ空を返す", () => {
    expect(countLampsByLevel([{ level: undefined, lamp: "CLEAR" }])).toEqual([]);
  });
});
