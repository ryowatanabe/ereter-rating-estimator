import { describe, expect, it } from "vitest";
import { CsvError, parseScoreCsv } from "../src/core/csv/parse";
import { AC_HEADER, INFINITAS_HEADER, infinitasCsv, infinitasRow } from "./helpers";

const errorCode = (text: string) => {
  try {
    parseScoreCsv(text);
  } catch (e) {
    if (e instanceof CsvError) return e.code;
    throw e;
  }
  return null;
};

describe("INFINITAS 版 CSV の読み込み", () => {
  it("曲と譜面の全項目を保持し、INFINITAS にない項目は null にする", () => {
    const data = parseScoreCsv(infinitasCsv([infinitasRow("曲A", { ANOTHER: "HARD CLEAR" }, "作者")]));
    expect(data.source).toBe("infinitas");
    expect(data.songs).toHaveLength(1);
    const song = data.songs[0]!;
    expect(song).toMatchObject({
      version: "INFINITAS", title: "曲A", artist: "作者", genre: null, playCount: null, lastPlayedAt: null,
    });
    expect(song.charts.ANOTHER).toEqual({
      level: null, lamp: "HARD CLEAR", score: 1234, missCount: 5, playCount: 6,
      scoreUpdatedAt: "2025-01-02 03:04", lastPlayedAt: "2025-07-08 09:10",
      pgreat: null, great: null, djLevel: null,
    });
  });

  it("--- は null にし、0 とは区別する", () => {
    const song = parseScoreCsv(infinitasCsv([infinitasRow("曲A")])).songs[0]!;
    expect(song.charts.LEGGENDARIA).toMatchObject({
      lamp: "NO PLAY", score: 0, playCount: 0, missCount: null, scoreUpdatedAt: null, lastPlayedAt: null,
    });
  });

  it("引用符を特別扱いせず、項目の先頭にあっても後続の行を巻き込まない", () => {
    const { songs } = parseScoreCsv(
      infinitasCsv([infinitasRow('"始まり', {}, 'BEMANI Sound Team "TAG"'), infinitasRow("次の曲")]),
    );
    expect(songs.map((s) => [s.title, s.artist])).toEqual([
      ['"始まり', 'BEMANI Sound Team "TAG"'],
      ["次の曲", "artist"],
    ]);
  });

  it("曲名の表記を変えない (n/a や末尾のノーブレークスペース)", () => {
    const { songs } = parseScoreCsv(infinitasCsv([infinitasRow("n/a"), infinitasRow("曲B\u00a0")]));
    expect(songs.map((s) => s.title)).toEqual(["n/a", "曲B\u00a0"]);
  });

  it("CRLF、BOM なし、ヘッダーの末尾カンマなしでも読める", () => {
    const text = `${INFINITAS_HEADER.slice(0, -1)}\r\n${infinitasRow("曲A", { HYPER: "CLEAR" })}\r\n`;
    expect(parseScoreCsv(text).songs[0]!.charts.HYPER).toMatchObject({
      lamp: "CLEAR", lastPlayedAt: "2025-07-08 09:10",
    });
  });

  it("データ行がなければ空の一覧を返す", () => {
    expect(parseScoreCsv(infinitasCsv([])).songs).toEqual([]);
  });
});

describe("読み込みのエラー", () => {
  it("列数が合わない行は行番号を示す", () => {
    const text = infinitasCsv([infinitasRow("曲A"), infinitasRow("曲,B")]);
    expect(() => parseScoreCsv(text)).toThrow(/3 行目.*列の数/);
    expect(errorCode(text)).toBe("invalid-row");
  });

  it("未知のクリアタイプを NO PLAY とみなさない", () => {
    const text = infinitasCsv([infinitasRow("曲A", { ANOTHER: "NEW CLEAR" })]);
    expect(() => parseScoreCsv(text)).toThrow(/2 行目.*NEW CLEAR/);
  });

  it("数値でないスコアを拒否する", () => {
    const text = infinitasCsv([infinitasRow("曲A", { ANOTHER: "CLEAR" }).replace("1234", "12x4")]);
    expect(() => parseScoreCsv(text)).toThrow(/2 行目.*12x4/);
  });

  it("AC 版は未対応として区別する", () => {
    expect(errorCode(`\uFEFF${AC_HEADER}\n`)).toBe("ac-unsupported");
  });

  it.each([
    ["空ファイル", ""],
    ["無関係な CSV", "a,b,c\n1,2,3\n"],
    ["必要な列が欠けた CSV", INFINITAS_HEADER.replace("HYPER クリアタイプ", "HYPER ランプ")],
  ])("%s は対応していない形式とする", (_, text) => {
    expect(errorCode(text)).toBe("unknown-format");
  });
});
