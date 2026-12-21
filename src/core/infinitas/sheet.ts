import { createTitleFinder } from "../matching/titles";
import type { RatingChart } from "../rating/params";
import { DIFFICULTIES, type Difficulty } from "../types";

/** INFINITAS の全譜面を管理するスプレッドシートの 1 譜面 (☆9 以上) */
export interface SheetChart {
  level: number;
  difficulty: Difficulty;
  title: string;
}

export interface SheetAliases {
  /** シートの曲名 → 譜面表 (ereter) の曲名 */
  to_charts: Readonly<Record<string, string>>;
  /** シートの曲名 → INFINITAS の CSV の曲名 (INFINITAS 専用の ☆12 にだけ使う) */
  to_csv: Readonly<Record<string, string>>;
}

export interface InfinitasCharts {
  /** INFINITAS に ☆12 として収録されていない譜面表の譜面 (chart_id 順) */
  acOnly: { chart_id: number; title: string; difficulty: Difficulty }[];
  /** 譜面表にない INFINITAS の ☆12。曲名は CSV の表記 */
  infinitasOnly: { title: string; difficulty: Difficulty }[];
  /** 人が確認すべき点 */
  warnings: string[];
}

const COLUMNS = { level: "☆", difficulty: "難易度", title: "曲名" } as const;

/** スプレッドシートを CSV で書き出したものを読む。曲名などは引用符で囲まれ、見出しには改行を含む */
export function parseSheetCsv(text: string): SheetChart[] {
  const [header = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ""));
  const index = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, name]) => {
      const i = header.indexOf(name);
      if (i < 0) throw new Error(`スプレッドシートに「${name}」の列がありません`);
      return [key, i];
    }),
  ) as Record<keyof typeof COLUMNS, number>;

  return rows.flatMap((cells, i) => {
    if (cells.every((c) => c === "")) return [];
    const fail = (detail: string) => new Error(`スプレッドシートの ${i + 2} 行目を読み込めません: ${detail}`);
    const level = cells[index.level] ?? "";
    const difficulty = cells[index.difficulty] ?? "";
    if (!/^\d+$/.test(level)) throw fail(`☆が数値ではありません(${level})`);
    if (!(DIFFICULTIES as readonly string[]).includes(difficulty)) throw fail(`難易度が不明です(${difficulty})`);
    return [{ level: Number(level), difficulty: difficulty as Difficulty, title: cells[index.title] ?? "" }];
  });
}

/**
 * スプレッドシートを正として、譜面表と INFINITAS の ☆12 の違いを求める。
 * 譜面表の譜面は、シートに同じ譜面種別の ☆12 があれば INFINITAS にも収録されているとみなす。
 */
export function buildInfinitasCharts(
  charts: readonly RatingChart[],
  sheet: readonly SheetChart[],
  aliases: SheetAliases,
): InfinitasCharts {
  const warnings: string[] = [];
  const sheetSongs = [...Map.groupBy(sheet, (s) => s.title)];
  // シート → 譜面表の別名を、譜面表の曲名で引けるように逆にする
  const chartToSheet = Object.fromEntries(Object.entries(aliases.to_charts).map(([s, c]) => [c, s]));
  const findSong = createTitleFinder(
    sheetSongs,
    ([title]) => title,
    charts.map((c) => c.title),
    chartToSheet,
  );

  const matched = new Set<SheetChart>();
  const acOnly = charts.flatMap((chart) => {
    const row = findSong(chart.title)?.[1].find((s) => s.difficulty === chart.difficulty);
    if (row) matched.add(row);
    if (row?.level === 12) return [];
    if (row) warnings.push(`${chart.title} [${chart.difficulty}] はシートでは ☆${row.level} のため、AC 専用とします`);
    return [{ chart_id: chart.chart_id, title: chart.title, difficulty: chart.difficulty }];
  });

  const infinitasOnly = sheet
    .filter((s) => s.level === 12 && !matched.has(s))
    .map((s) => ({ title: aliases.to_csv[s.title] ?? s.title, difficulty: s.difficulty }));

  const sheetTitles = new Set(sheet.map((s) => s.title));
  for (const [kind, map] of Object.entries(aliases)) {
    for (const title of Object.keys(map)) {
      if (!sheetTitles.has(title)) warnings.push(`sheet_aliases.json の ${kind} の「${title}」はシートにありません`);
    }
  }
  return { acOnly: acOnly.sort((a, b) => a.chart_id - b.chart_id), infinitasOnly, warnings };
}

/** RFC 4180 の CSV を読む (引用符で囲まれた項目の中のカンマ・改行・"" に対応) */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  return rows;
}
