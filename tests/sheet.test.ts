import { describe, expect, it } from "vitest";
import { buildInfinitasCharts, parseSheetCsv, type SheetChart } from "../src/core/infinitas/sheet";
import type { RatingChart } from "../src/core/rating/params";
import type { Difficulty } from "../src/core/types";

const HEADER = '☆,非公式,"ereter\nEC","ereter\nHC","ereter\nEXH",難易度,ver,パック,曲名,LAMP,OPTION';
const row = (level: number, difficulty: string, title: string) =>
  [level, "", "", "", "", difficulty, "", "", title.includes(",") || title.includes('"') ? `"${title.replaceAll('"', '""')}"` : title, "NO PLAY", ""].join(",");

describe("スプレッドシートの CSV の読み込み", () => {
  it("改行を含む見出しと、引用符・カンマを含む曲名を読み、レベル・譜面種別・曲名を返す", () => {
    const text = [HEADER, row(12, "ANOTHER", "曲A"), row(11, "HYPER", 'Say "Hi", all'), ""].join("\r\n");
    expect(parseSheetCsv(text)).toEqual([
      { level: 12, difficulty: "ANOTHER", title: "曲A" },
      { level: 11, difficulty: "HYPER", title: 'Say "Hi", all' },
    ]);
  });

  it("必要な列がなければエラーにする", () => {
    expect(() => parseSheetCsv("☆,難易度\n12,ANOTHER\n")).toThrow(/曲名/);
  });

  it("レベルが数値でない行はエラーにする", () => {
    expect(() => parseSheetCsv([HEADER, row(12, "ANOTHER", "曲A").replace(/^12/, "x")].join("\n"))).toThrow(/2 行目/);
  });

  it("未知の譜面種別はエラーにする", () => {
    expect(() => parseSheetCsv([HEADER, row(12, "EXTRA", "曲A")].join("\n"))).toThrow(/EXTRA/);
  });
});

const chart = (chart_id: number, title: string, difficulty: Difficulty = "ANOTHER"): RatingChart => ({
  chart_id, title, difficulty, ec: 1, hc: 2, exh: 3,
});
const sheet = (level: number, title: string, difficulty: Difficulty = "ANOTHER"): SheetChart => ({ level, title, difficulty });
const noAliases = { to_charts: {}, to_csv: {} };

describe("AC 専用・INFINITAS 専用の一覧の生成", () => {
  it("シートに ☆12 としてない譜面を AC 専用に、譜面表にないシートの ☆12 を INFINITAS 専用にする", () => {
    const r = buildInfinitasCharts(
      [chart(2, "曲B"), chart(1, "曲A"), chart(3, "曲A", "LEGGENDARIA"), chart(4, "曲C")],
      [sheet(12, "曲A"), sheet(11, "曲A", "HYPER"), sheet(12, "曲B"), sheet(12, "新曲", "LEGGENDARIA"), sheet(11, "新曲")],
      noAliases,
    );
    expect(r.acOnly).toEqual([
      { chart_id: 3, title: "曲A", difficulty: "LEGGENDARIA" },
      { chart_id: 4, title: "曲C", difficulty: "ANOTHER" },
    ]);
    expect(r.infinitasOnly).toEqual([{ title: "新曲", difficulty: "LEGGENDARIA" }]);
    expect(r.warnings).toEqual([]);
  });

  it("シートで ☆12 以外の譜面は AC 専用とし、確認のために警告する", () => {
    const r = buildInfinitasCharts([chart(1, "ミッドナイト堕天使")], [sheet(11, "ミッドナイト堕天使")], noAliases);
    expect(r.acOnly.map((e) => e.chart_id)).toEqual([1]);
    expect(r.warnings).toEqual([expect.stringMatching(/ミッドナイト堕天使.*☆11/)]);
  });

  it("曲名の正規化と別名表で対応付け、INFINITAS 専用には CSV の曲名を使う", () => {
    const r = buildInfinitasCharts(
      [chart(1, "A MINSTREL ～ ver. short-scape ～", "LEGGENDARIA"), chart(2, "Ｘ↑Ｘ↓")],
      [sheet(12, "A MINSTREL ～ver.short-scape～", "LEGGENDARIA"), sheet(12, "X↑X↓"), sheet(12, "炸裂 (COP)")],
      { to_charts: { "A MINSTREL ～ver.short-scape～": "A MINSTREL ～ ver. short-scape ～" }, to_csv: { "炸裂 (COP)": "炸裂" } },
    );
    expect(r.acOnly).toEqual([]);
    expect(r.infinitasOnly).toEqual([{ title: "炸裂", difficulty: "ANOTHER" }]);
  });

  it("使われなかった別名を警告する", () => {
    const r = buildInfinitasCharts([chart(1, "曲A")], [sheet(12, "曲A")], {
      to_charts: { 古い曲名: "曲A" },
      to_csv: { 消えた曲: "x" },
    });
    expect(r.warnings).toEqual([expect.stringContaining("古い曲名"), expect.stringContaining("消えた曲")]);
  });
});
