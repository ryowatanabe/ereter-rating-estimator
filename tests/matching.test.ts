import { describe, expect, it } from "vitest";
import aliases from "../data/aliases.json";
import exclusions from "../data/exclusions.json";
import infinitasCharts from "../data/infinitas_charts.json";
import { parseScoreCsv } from "../src/core/csv/parse";
import {
  matchCharts,
  matchInfinitasOnly,
  toLampEntries,
  type MatchSettings,
} from "../src/core/matching/match";
import type { RatingChart } from "../src/core/rating/params";
import type { Difficulty } from "../src/core/types";
import { infinitasCsv, infinitasRow, loadParams } from "./helpers";

const chart = (chart_id: number, title: string, difficulty: Difficulty = "ANOTHER"): RatingChart => ({
  chart_id, title, difficulty, ec: 1, hc: 2, exh: 3,
});
const none: MatchSettings = { aliases: {}, exclusions: [], acOnly: [], infinitasOnly: [] };
const songsOf = (rows: string[]) => parseScoreCsv(infinitasCsv(rows)).songs;
const run = (charts: RatingChart[], rows: string[], settings: Partial<MatchSettings> = {}) =>
  matchCharts(charts, songsOf(rows), { ...none, ...settings });
const summary = (r: ReturnType<typeof run>) => r.map((m) => [m.chart.chart_id, m.status, m.lamp]);

describe("譜面の対応付け", () => {
  it("曲名と譜面種別で対応付け、CSV に曲がない譜面は未プレイとする", () => {
    const r = run(
      [chart(1, "曲A"), chart(2, "曲A", "LEGGENDARIA"), chart(3, "曲B", "HYPER"), chart(4, "曲C")],
      [infinitasRow("曲A", { ANOTHER: "CLEAR" }), infinitasRow("曲B", { HYPER: "FAILED", ANOTHER: "CLEAR" })],
    );
    expect(summary(r)).toEqual([
      [1, "used", "CLEAR"],
      [2, "unplayed", "NO PLAY"],
      [3, "used", "FAILED"],
      [4, "unplayed", null],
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
    expect(summary(run([chart(1, "shooting star")], twins))).toEqual([[1, "unplayed", null]]);
  });

  it("別の譜面が完全一致で使った曲は、正規化の候補にしない", () => {
    const r = run([chart(1, "shooting star"), chart(2, "SHOOTING STAR")], [twins[1]!]);
    expect(summary(r)).toEqual([[1, "unplayed", null], [2, "used", "FAILED"]]);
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
    expect(summary(r)).toEqual([[1, "unplayed", null]]);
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

describe("AC 専用の譜面", () => {
  const acOnly = (...ids: number[]) => ({ acOnly: ids.map((chart_id) => ({ chart_id, title: "", difficulty: "" })) });

  it("CSV にランプがあっても AC 専用とし、計算に使わない (INFINITAS の旧譜面のランプを使わないため)", () => {
    const r = run(
      [chart(1, "曲A"), chart(2, "曲B")],
      [infinitasRow("曲A", { ANOTHER: "EX HARD CLEAR" }), infinitasRow("曲B", { ANOTHER: "CLEAR" })],
      acOnly(1),
    );
    expect(summary(r)).toEqual([[1, "ac-only", "EX HARD CLEAR"], [2, "used", "CLEAR"]]);
    expect(toLampEntries(r)).toEqual([[2, 4]]);
  });

  it("CSV に曲がなくても AC 専用とする", () => {
    expect(summary(run([chart(1, "曲A")], [], acOnly(1)))).toEqual([[1, "ac-only", null]]);
  });

  it("除外は AC 専用より優先する", () => {
    const r = run([chart(1, "曲A")], [], {
      ...acOnly(1),
      exclusions: [{ chart_id: 1, title: "曲A", difficulty: "ANOTHER", reason: "理由" }],
    });
    expect(summary(r)).toEqual([[1, "excluded", null]]);
  });
});

describe("INFINITAS 専用の ☆12", () => {
  it("CSV からランプを探し、曲がなければ null にする", () => {
    const songs = songsOf([infinitasRow("新曲A", { ANOTHER: "HARD CLEAR" }), infinitasRow("新曲 b")]);
    const r = matchInfinitasOnly(
      [
        { title: "新曲A", difficulty: "ANOTHER" },
        { title: "新曲A", difficulty: "LEGGENDARIA" },
        { title: "新曲 B", difficulty: "ANOTHER" },
        { title: "未プレイの曲", difficulty: "HYPER" },
      ],
      songs,
    );
    expect(r.map((m) => [m.title, m.difficulty, m.lamp])).toEqual([
      ["新曲A", "ANOTHER", "HARD CLEAR"],
      ["新曲A", "LEGGENDARIA", "NO PLAY"],
      ["新曲 B", "ANOTHER", "NO PLAY"],
      ["未プレイの曲", "HYPER", null],
    ]);
  });
});

describe("設定ファイルの整合性", () => {
  const { charts } = loadParams();
  const titles = new Set(charts.map((c) => c.title));
  const byId = new Map(charts.map((c) => [c.chart_id, c]));
  const sameAsCharts = (e: { chart_id: number; title: string; difficulty: string }) => {
    const c = byId.get(e.chart_id);
    return c !== undefined && c.title === e.title && c.difficulty === e.difficulty;
  };

  it("別名表の曲がすべて譜面表にあり、別名が重複しない", () => {
    const entries = Object.entries(aliases.infinitas);
    expect(entries.filter(([title]) => !titles.has(title))).toEqual([]);
    expect(entries.filter(([title, alias]) => title === alias)).toEqual([]);
    expect(new Set(entries.map(([, alias]) => alias)).size).toBe(entries.length);
  });

  it("除外の譜面がすべて譜面表と一致し、理由がある", () => {
    const list: MatchSettings["exclusions"] = exclusions.infinitas;
    expect(list.filter((e) => !sameAsCharts(e) || !e.reason)).toEqual([]);
    expect(new Set(list.map((e) => e.chart_id)).size).toBe(list.length);
  });

  it("AC 専用の譜面がすべて譜面表と一致し、重複や除外との重なりがない", () => {
    const list: MatchSettings["acOnly"] = infinitasCharts.ac_only;
    expect(list.length).toBeGreaterThan(0);
    expect(list.filter((e) => !sameAsCharts(e))).toEqual([]);
    const ids = new Set(list.map((e) => e.chart_id));
    expect(ids.size).toBe(list.length);
    const excluded: MatchSettings["exclusions"] = exclusions.infinitas;
    expect(excluded.filter((e) => ids.has(e.chart_id))).toEqual([]);
  });

  it("INFINITAS 専用の ☆12 は譜面表になく、重複しない", () => {
    const list = infinitasCharts.infinitas_only;
    expect(list.length).toBeGreaterThan(0);
    const inCharts = new Set(charts.map((c) => `${c.title}\t${c.difficulty}`));
    expect(list.filter((e) => inCharts.has(`${e.title}\t${e.difficulty}`))).toEqual([]);
    expect(new Set(list.map((e) => `${e.title}\t${e.difficulty}`)).size).toBe(list.length);
  });
});
