import { describe, expect, it } from "vitest";
import infinitasCharts from "../data/infinitas_charts.json";
import unofficialLevels from "../data/unofficial_levels.json";
import type { RatingChart } from "../src/core/rating/params";
import type { Difficulty } from "../src/core/types";
import {
  buildUnofficialLevels,
  parseEreterUnofficialCsv,
  parseUnofficialCsv,
  type UnofficialChart,
} from "../src/core/unofficial/levels";
import { loadParams } from "./helpers";

describe("非公式難易度表の CSV の読み込み", () => {
  it("引用符・カンマを含む曲名と、公式レベル・非公式難易度を読む", () => {
    const text = 'song_id,name,difficulty,level,unofficial_diff,version\n1-7-1,"20,November ""x""",ANOTHER,12,12.3,1\n2-5-0,曲B,HYPER,8,8.0,\n';
    expect(parseUnofficialCsv(text)).toEqual([
      { title: '20,November "x"', difficulty: "ANOTHER", officialLevel: 12, level: 12.3 },
      { title: "曲B", difficulty: "HYPER", officialLevel: 8, level: 8 },
    ]);
  });

  it("列の不足・不正な数値・未知の譜面種別は、行を示してエラーにする", () => {
    const header = "song_id,name,difficulty,level,unofficial_diff,version";
    expect(() => parseUnofficialCsv("song_id,name\n1,曲A\n")).toThrow(/difficulty/);
    expect(() => parseUnofficialCsv(`${header}\n1,曲A,ANOTHER,12,,1\n`)).toThrow(/2 行目/);
    expect(() => parseUnofficialCsv(`${header}\n1,曲A,ANOTHER,x,12.0,1\n`)).toThrow(/2 行目/);
    expect(() => parseUnofficialCsv(`${header}\n1,曲A,EXTRA,12,12.0,1\n`)).toThrow(/EXTRA/);
  });

  it("ereter の CSV から、譜面 ID ごとの非公式難易度を読む", () => {
    const text = "song_id,name,difficulty,unofficial_diff,ec_diff\n61,era,HYPER,12.0,1.5\n";
    expect(parseEreterUnofficialCsv(text)).toEqual(new Map([[61, 12]]));
  });
});

const chart = (chart_id: number, title: string, difficulty: Difficulty = "ANOTHER"): RatingChart => ({
  chart_id, title, difficulty, ec: 1, hc: 2, exh: 3,
});
const row = (title: string, level: number, difficulty: Difficulty = "ANOTHER", officialLevel = 12): UnofficialChart => ({
  title, difficulty, officialLevel, level,
});
const build = (input: Partial<Parameters<typeof buildUnofficialLevels>[0]>) =>
  buildUnofficialLevels({ charts: [], infinitasOnly: [], table: [], ereter: new Map(), aliases: {}, ...input });

describe("非公式難易度の対応付け", () => {
  it("完全一致・正規化一致・別名で対応付け、譜面種別ごとに値を返す", () => {
    const r = build({
      charts: [chart(1, "曲A"), chart(2, "曲A", "LEGGENDARIA"), chart(3, "Any％"), chart(4, "ACT0")],
      table: [row("曲A", 12.1), row("曲A", 12.6, "LEGGENDARIA"), row("Any%", 12.4), row("ACTØ", 12)],
      aliases: { ACT0: "ACTØ" },
    });
    expect(r.charts.map((c) => [c.chart_id, c.level])).toEqual([[1, 12.1], [2, 12.6], [3, 12.4], [4, 12]]);
    expect(r.unmatched).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("同じ曲でも、版名の付いた譜面にだけ別名を使う", () => {
    const r = build({
      charts: [chart(1, "State"), chart(2, "State", "LEGGENDARIA")],
      table: [row("State (SINO)", 12.3), row("State", 12.5, "LEGGENDARIA")],
      aliases: { State: "State (SINO)" },
    });
    expect(r.charts.map((c) => c.level)).toEqual([12.3, 12.5]);
    expect(r.warnings).toEqual([]);
  });

  it("譜面表の譜面は、☆12 でない同名の譜面 (旧譜面など) に対応付けない", () => {
    const r = build({ charts: [chart(1, "曲A")], table: [row("曲A", 10.2, "ANOTHER", 10)] });
    expect(r.charts).toEqual([]);
    expect(r.unmatched).toEqual([{ title: "曲A", difficulty: "ANOTHER" }]);
  });

  it("INFINITAS 専用の譜面は ☆12 を優先し、なければほかのレベルの譜面を警告付きで使う", () => {
    const r = build({
      infinitasOnly: [{ title: "曲A", difficulty: "ANOTHER" }, { title: "曲B", difficulty: "ANOTHER" }, { title: "曲C", difficulty: "ANOTHER" }],
      table: [row("曲A", 11, "ANOTHER", 11), row("曲A", 12.2), row("曲B", 11.4, "ANOTHER", 11)],
    });
    expect(r.infinitasOnly).toEqual([
      { title: "曲A", difficulty: "ANOTHER", level: 12.2 },
      { title: "曲B", difficulty: "ANOTHER", level: 11.4 },
    ]);
    expect(r.unmatched).toEqual([{ title: "曲C", difficulty: "ANOTHER" }]);
    expect(r.warnings).toEqual([expect.stringMatching(/曲B.*☆11/)]);
  });

  it("同じ曲名・譜面種別・レベルが 2 つあれば、どちらも使わず警告する", () => {
    const r = build({ charts: [chart(1, "曲A")], table: [row("曲A", 12.1), row("曲A", 12.4)] });
    expect(r.charts).toEqual([]);
    expect(r.warnings).toEqual([expect.stringMatching(/曲A.*2 つ/)]);
  });

  it("ereter に載っている値と違えば警告し、非公式難易度表の値を使う", () => {
    const r = build({ charts: [chart(1, "曲A"), chart(2, "曲B")], table: [row("曲A", 12.2), row("曲B", 12.3)], ereter: new Map([[1, 12.1], [2, 12.3]]) });
    expect(r.charts.map((c) => c.level)).toEqual([12.2, 12.3]);
    expect(r.warnings).toEqual([expect.stringMatching(/曲A.*12\.2.*12\.1/)]);
  });

  it("使われない別名は警告する", () => {
    const r = build({ charts: [chart(1, "曲A")], table: [row("曲A", 12.2)], aliases: { 曲A: "ない曲", 消えた曲: "曲A" } });
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings.join()).toMatch(/曲A.*消えた曲/s);
  });
});

describe("同梱する非公式難易度のデータ", () => {
  const params = loadParams();
  const levels = [...unofficialLevels.charts, ...unofficialLevels.infinitas_only].map((e) => e.level);

  it("譜面表のすべての譜面に値があり、曲名・譜面種別が譜面表と一致する", () => {
    const pick = ({ chart_id, title, difficulty }: { chart_id: number; title: string; difficulty: string }) => [chart_id, title, difficulty];
    const sort = (list: ReturnType<typeof pick>[]) => list.sort((a, b) => Number(a[0]) - Number(b[0]));
    expect(sort(unofficialLevels.charts.map(pick))).toEqual(sort(params.charts.map(pick)));
  });

  it("INFINITAS 専用の値は、INFINITAS 専用の一覧にある譜面だけで、重複しない", () => {
    const key = (e: { title: string; difficulty: string }) => `${e.title}\t${e.difficulty}`;
    const keys = unofficialLevels.infinitas_only.map(key);
    expect(infinitasCharts.infinitas_only.map(key)).toEqual(expect.arrayContaining(keys));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBeGreaterThan(0);
  });

  it("値は 5.9〜12.7 で小数 1 桁", () => {
    for (const level of levels) {
      expect(level).toBeGreaterThanOrEqual(5.9);
      expect(level).toBeLessThanOrEqual(12.7);
      expect(Number(level.toFixed(1))).toBe(level);
    }
  });
});
