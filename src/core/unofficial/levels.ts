import { parseCsv } from "../csv/rfc4180";
import { createTitleFinder } from "../matching/titles";
import type { RatingChart } from "../rating/params";
import { DIFFICULTIES, type Difficulty } from "../types";

/** 非公式難易度表の 1 譜面 */
export interface UnofficialChart {
  title: string;
  difficulty: Difficulty;
  /** ゲームの公式レベル (☆) */
  officialLevel: number;
  /** 非公式難易度 */
  level: number;
}

interface ChartKey {
  title: string;
  difficulty: Difficulty;
}

export interface UnofficialLevels {
  charts: (ChartKey & { chart_id: number; level: number })[];
  infinitasOnly: (ChartKey & { level: number })[];
  /** 非公式難易度表に見つからない譜面 */
  unmatched: ChartKey[];
  /** 人が確認すべき点 */
  warnings: string[];
}

/** 見出しの列名で値を引ける行にする */
function readTable(text: string, name: string, columns: readonly string[]) {
  const [header = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ""));
  for (const column of columns) {
    if (!header.includes(column)) throw new Error(`${name}に「${column}」の列がありません`);
  }
  return rows.map((cells, i) => {
    const get = (column: string) => cells[header.indexOf(column)] ?? "";
    const fail = (detail: string) => new Error(`${name}の ${i + 2} 行目を読み込めません: ${detail}`);
    const number = (column: string) => {
      if (!/^\d+(\.\d+)?$/.test(get(column))) throw fail(`${column} が数値ではありません(${get(column)})`);
      return Number(get(column));
    };
    return { get, number, fail };
  });
}

/** スクレイパーの unofficial_difficulty.csv を読む */
export function parseUnofficialCsv(text: string): UnofficialChart[] {
  return readTable(text, "非公式難易度表の CSV", ["name", "difficulty", "level", "unofficial_diff"]).map((row) => {
    const difficulty = row.get("difficulty");
    if (!(DIFFICULTIES as readonly string[]).includes(difficulty)) throw row.fail(`譜面種別が不明です(${difficulty})`);
    return {
      title: row.get("name"),
      difficulty: difficulty as Difficulty,
      officialLevel: row.number("level"),
      level: row.number("unofficial_diff"),
    };
  });
}

/** スクレイパーの ereternet_difficulty.csv から、ereter に載っている非公式難易度を読む (chart_id → 値) */
export function parseEreterUnofficialCsv(text: string): Map<number, number> {
  const rows = readTable(text, "ereter の CSV", ["song_id", "unofficial_diff"]);
  return new Map(rows.map((row) => [row.number("song_id"), row.number("unofficial_diff")]));
}

/**
 * 譜面表と INFINITAS 専用の ☆12 に、非公式難易度表の値を対応付ける。
 * 版ごとの譜面の違いで曲名が譜面種別によって変わる (「State Of The Art (SINO)」など) ため、譜面種別ごとに探す。
 * ereter の値は対応付けの検算にだけ使い、値は非公式難易度表を正とする。
 */
export function buildUnofficialLevels({
  charts,
  infinitasOnly,
  table,
  ereter,
  aliases,
}: {
  charts: readonly RatingChart[];
  infinitasOnly: readonly ChartKey[];
  table: readonly UnofficialChart[];
  ereter: ReadonlyMap<number, number>;
  /** 譜面表か INFINITAS 専用の一覧の曲名 → 非公式難易度表の曲名 */
  aliases: Readonly<Record<string, string>>;
}): UnofficialLevels {
  const warnings: string[] = [];
  const unmatched: ChartKey[] = [];
  const queries = [...charts, ...infinitasOnly];

  /** 条件に合う行から、譜面種別ごとに曲名で探す関数を作る。同じ曲名が複数あれば決められないので使わない */
  const createFinder = (accepts: (row: UnofficialChart) => boolean) => {
    const finders = new Map(
      DIFFICULTIES.map((difficulty) => {
        const titles = queries.filter((q) => q.difficulty === difficulty).map((q) => q.title);
        const rows = [...Map.groupBy(table.filter((r) => r.difficulty === difficulty && accepts(r)), (r) => r.title).values()];
        return [difficulty, createTitleFinder(rows, (r) => r[0]!.title, titles, aliases)];
      }),
    );
    return ({ title, difficulty }: ChartKey): UnofficialChart | undefined => {
      const rows = finders.get(difficulty)!(title) ?? [];
      if (rows.length > 1) {
        warnings.push(`${title} [${difficulty}] に当たる譜面が非公式難易度表に ${rows.length} つあり、決められません`);
      }
      return rows.length === 1 ? rows[0] : undefined;
    };
  };
  const find12 = createFinder((r) => r.officialLevel === 12);
  const findOther = createFinder((r) => r.officialLevel !== 12);

  const chartLevels = charts.flatMap(({ chart_id, title, difficulty }) => {
    const found = find12({ title, difficulty });
    if (!found) {
      unmatched.push({ title, difficulty });
      return [];
    }
    const listed = ereter.get(chart_id);
    if (listed !== undefined && listed !== found.level) {
      warnings.push(
        `${title} [${difficulty}] は非公式難易度表(${found.title})の ${found.level} と ereter に載っている ${listed} が違います`,
      );
    }
    return [{ chart_id, title, difficulty, level: found.level }];
  });

  const infinitasLevels = infinitasOnly.flatMap(({ title, difficulty }) => {
    const found = find12({ title, difficulty }) ?? findOther({ title, difficulty });
    if (!found) {
      unmatched.push({ title, difficulty });
      return [];
    }
    if (found.officialLevel !== 12) {
      warnings.push(`${title} [${difficulty}] は非公式難易度表では ☆${found.officialLevel}(${found.level})です`);
    }
    return [{ title, difficulty, level: found.level }];
  });

  const queryTitles = new Set(queries.map((q) => q.title));
  const tableTitles = new Set(table.map((r) => r.title));
  for (const [from, to] of Object.entries(aliases)) {
    if (!queryTitles.has(from) || !tableTitles.has(to)) {
      warnings.push(`unofficial_aliases.json の「${from}」→「${to}」に当たる曲がありません`);
    }
  }
  return { charts: chartLevels, infinitasOnly: infinitasLevels, unmatched, warnings };
}
