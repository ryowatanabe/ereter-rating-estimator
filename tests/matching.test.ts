import { describe, expect, it } from "vitest";
import aliases from "../data/aliases.json";
import exclusions from "../data/exclusions.json";
import unavailable from "../data/unavailable.json";
import { parseScoreCsv } from "../src/core/csv/parse";
import { matchCharts, toLampEntries, type MatchSettings } from "../src/core/matching/match";
import type { RatingChart } from "../src/core/rating/params";
import type { Difficulty } from "../src/core/types";
import { infinitasCsv, infinitasRow, loadParams } from "./helpers";

const chart = (chart_id: number, title: string, difficulty: Difficulty = "ANOTHER"): RatingChart => ({
  chart_id, title, difficulty, ec: 1, hc: 2, exh: 3,
});
const none: MatchSettings = { aliases: {}, exclusions: [], unavailable: [] };
const run = (charts: RatingChart[], rows: string[], settings: Partial<MatchSettings> = {}) =>
  matchCharts(charts, parseScoreCsv(infinitasCsv(rows)).songs, { ...none, ...settings });
const summary = (r: ReturnType<typeof run>) => r.map((m) => [m.chart.chart_id, m.status, m.lamp]);

describe("譜面の対応付け", () => {
  it("曲名と譜面種別で対応付け、プレイ状況で分類する", () => {
    const r = run(
      [chart(1, "曲A"), chart(2, "曲A", "LEGGENDARIA"), chart(3, "曲B", "HYPER"), chart(4, "曲C")],
      [infinitasRow("曲A", { ANOTHER: "CLEAR" }), infinitasRow("曲B", { HYPER: "FAILED", ANOTHER: "CLEAR" })],
    );
    expect(summary(r)).toEqual([
      [1, "used", "CLEAR"],
      [2, "unplayed", "NO PLAY"],
      [3, "used", "FAILED"],
      [4, "missing", null],
    ]);
  });

  it("全角・半角、空白、大文字・小文字の違いを吸収する", () => {
    const r = run(
      [chart(1, "Ｘ↑Ｘ↓"), chart(2, "foo  bar"), chart(3, "Any％")],
      ["X↑X↓", "Foo bar\u00a0", "ANY%"].map((t) => infinitasRow(t, { ANOTHER: "CLEAR" })),
    );
    expect(r.map((m) => m.status)).toEqual(["used", "used", "used"]);
  });

  const twins = [
    infinitasRow("Shooting Star", { ANOTHER: "CLEAR" }),
    infinitasRow("SHOOTING STAR", { ANOTHER: "FAILED" }),
  ];

  it("大文字・小文字だけ違う 2 曲があるときは完全一致を選ぶ", () => {
    expect(summary(run([chart(1, "SHOOTING STAR")], twins))).toEqual([[1, "used", "FAILED"]]);
  });

  it("正規化した候補が複数あるときは対応付けない", () => {
    expect(summary(run([chart(1, "shooting star")], twins))).toEqual([[1, "missing", null]]);
  });

  it("別の譜面が完全一致で使った曲は、正規化の候補にしない", () => {
    const r = run([chart(1, "shooting star"), chart(2, "SHOOTING STAR")], [twins[1]!]);
    expect(summary(r)).toEqual([[1, "missing", null], [2, "used", "FAILED"]]);
  });

  it("別名表を完全一致より優先し、別名の曲がなければ通常の照合に戻る", () => {
    const charts = [chart(1, "ACT0")];
    const settings = { aliases: { ACT0: "ACTØ" } };
    const rows = [infinitasRow("ACT0", { ANOTHER: "FAILED" }), infinitasRow("ACTØ", { ANOTHER: "CLEAR" })];
    expect(summary(run(charts, rows, settings))).toEqual([[1, "used", "CLEAR"]]);
    expect(summary(run(charts, rows.slice(0, 1), settings))).toEqual([[1, "used", "FAILED"]]);
  });

  it("別名表にない似た曲名は対応付けない", () => {
    const r = run([chart(1, "ACT0")], [infinitasRow("ACT", { ANOTHER: "CLEAR" }), infinitasRow("ACTØ", { ANOTHER: "CLEAR" })]);
    expect(r[0]!.status).toBe("missing");
  });

  it("除外した譜面は計算に渡さない", () => {
    const r = run(
      [chart(1, "曲A"), chart(2, "曲B")],
      [infinitasRow("曲A", { ANOTHER: "CLEAR" }), infinitasRow("曲B", { ANOTHER: "HARD CLEAR" })],
      { exclusions: [{ chart_id: 1, title: "曲A", difficulty: "ANOTHER", reason: "AC と譜面が異なる" }] },
    );
    expect(r.map((m) => [m.status, m.reason])).toEqual([["excluded", "AC と譜面が異なる"], ["used", null]]);
    expect(toLampEntries(r)).toEqual([[2, 5]]);
  });
});

describe("INFINITAS 未収録の譜面", () => {
  const listed = (...ids: number[]) => ({ unavailable: ids.map((chart_id) => ({ chart_id, title: "", difficulty: "" })) });

  it("CSV に曲がなく、未収録リストにある譜面を未収録とする", () => {
    const r = run([chart(1, "曲A"), chart(2, "曲B")], [], listed(1));
    expect(summary(r)).toEqual([[1, "unavailable", null], [2, "missing", null]]);
  });

  it("未収録リストにあっても、CSV に曲があればそのランプを使う", () => {
    const r = run(
      [chart(1, "曲A"), chart(2, "曲B")],
      [infinitasRow("曲A", { ANOTHER: "CLEAR" }), infinitasRow("曲B")],
      listed(1, 2),
    );
    expect(summary(r)).toEqual([[1, "used", "CLEAR"], [2, "unplayed", "NO PLAY"]]);
  });

  it("除外は未収録より優先する", () => {
    const r = run([chart(1, "曲A")], [], {
      ...listed(1),
      exclusions: [{ chart_id: 1, title: "曲A", difficulty: "ANOTHER", reason: "理由" }],
    });
    expect(summary(r)).toEqual([[1, "excluded", null]]);
  });
});

describe("設定ファイルの整合性", () => {
  const { charts } = loadParams();
  const titles = new Set(charts.map((c) => c.title));

  it("別名表の曲がすべて譜面表にあり、別名が重複しない", () => {
    const entries = Object.entries(aliases.infinitas);
    expect(entries.filter(([title]) => !titles.has(title))).toEqual([]);
    expect(entries.filter(([title, alias]) => title === alias)).toEqual([]);
    expect(new Set(entries.map(([, alias]) => alias)).size).toBe(entries.length);
  });

  it("除外の譜面がすべて譜面表と一致し、理由がある", () => {
    const byId = new Map(charts.map((c) => [c.chart_id, c]));
    const list: MatchSettings["exclusions"] = exclusions.infinitas;
    const invalid = list.filter((e) => {
      const c = byId.get(e.chart_id);
      return !c || c.title !== e.title || c.difficulty !== e.difficulty || !e.reason;
    });
    expect(invalid).toEqual([]);
    expect(new Set(list.map((e) => e.chart_id)).size).toBe(list.length);
  });

  it("未収録の譜面がすべて譜面表と一致し、重複や除外との重なりがない", () => {
    const byId = new Map(charts.map((c) => [c.chart_id, c]));
    const list: MatchSettings["unavailable"] = unavailable.infinitas;
    expect(list.length).toBeGreaterThan(0);
    const invalid = list.filter((e) => {
      const c = byId.get(e.chart_id);
      return !c || c.title !== e.title || c.difficulty !== e.difficulty;
    });
    expect(invalid).toEqual([]);
    const ids = new Set(list.map((e) => e.chart_id));
    expect(ids.size).toBe(list.length);
    expect(exclusions.infinitas.filter((e) => ids.has(e.chart_id))).toEqual([]);
  });
});
