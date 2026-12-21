import { describe, expect, it } from "vitest";
import { parseScoreCsv } from "../src/core/csv/parse";
import { listUnavailableCharts } from "../src/core/matching/unavailable";
import type { RatingChart } from "../src/core/rating/params";
import { infinitasCsv, infinitasRow } from "./helpers";

const chart = (chart_id: number, title: string, difficulty: RatingChart["difficulty"] = "ANOTHER"): RatingChart => ({
  chart_id, title, difficulty, ec: 1, hc: 2, exh: 3,
});

describe("未収録の一覧の生成", () => {
  const charts = [chart(3, "曲C"), chart(1, "曲A"), chart(2, "曲A", "LEGGENDARIA"), chart(4, "ACT0"), chart(5, "曲D")];
  const songs = parseScoreCsv(infinitasCsv([infinitasRow("曲A", { HYPER: "CLEAR" }), infinitasRow("ACTØ")])).songs;
  const list = (exclusions: { chart_id: number; title: string; difficulty: string; reason: string }[] = []) =>
    listUnavailableCharts(charts, songs, { aliases: { ACT0: "ACTØ" }, exclusions, unavailable: [] });

  it("CSV に曲がない譜面だけを chart_id 順に挙げ、曲があれば NO PLAY でも挙げない", () => {
    expect(list()).toEqual([
      { chart_id: 3, title: "曲C", difficulty: "ANOTHER" },
      { chart_id: 5, title: "曲D", difficulty: "ANOTHER" },
    ]);
  });

  it("除外した譜面は挙げない", () => {
    expect(list([{ chart_id: 5, title: "曲D", difficulty: "ANOTHER", reason: "理由" }]).map((e) => e.chart_id)).toEqual([3]);
  });
});
