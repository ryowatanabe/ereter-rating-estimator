import { describe, expect, it } from "vitest";
import type { ChartMatch, MatchStatus } from "../src/core/matching/match";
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
