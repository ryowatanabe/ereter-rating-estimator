import { DIFFICULTIES, LAMPS, type ChartRecord, type Difficulty, type Lamp, type PlayData } from "../types";

export type CsvErrorCode = "ac-unsupported" | "unknown-format" | "invalid-row";

export class CsvError extends Error {
  readonly code: CsvErrorCode;

  constructor(code: CsvErrorCode, message: string) {
    super(message);
    this.name = "CsvError";
    this.code = code;
  }
}

const SONG_COLUMNS = ["バージョン", "タイトル", "アーティスト"];
const CHART_COLUMNS = ["スコア", "最終スコア更新時刻", "ミスカウント", "クリアタイプ", "プレー回数", "最終プレー日時"];
const INFINITAS_COLUMNS = [
  ...SONG_COLUMNS,
  ...DIFFICULTIES.flatMap((d) => CHART_COLUMNS.map((c) => `${d} ${c}`)),
];

/**
 * 公式スコア CSV を読み込む (現在は INFINITAS 版のみ)。
 *
 * 公式 CSV は引用符をエスケープせずに出力し、項目内のカンマは全角に置き換えている。
 * 一般的な CSV の規則で読むと `"` で始まる項目が後続の行を巻き込むため、カンマで単純に分割する。
 */
export function parseScoreCsv(text: string): PlayData {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const header = splitLine(lines[0] ?? "");
  if (header.includes("ANOTHER クリアタイプ") && header.includes("ANOTHER 難易度")) {
    throw new CsvError(
      "ac-unsupported",
      "AC 版のスコアデータには、まだ対応していません。INFINITAS 版のスコアデータ CSV(DP)を選んでください。",
    );
  }
  if (INFINITAS_COLUMNS.some((name) => !header.includes(name))) {
    throw new CsvError(
      "unknown-format",
      "対応していない形式のファイルです。INFINITAS 公式サイトのスコアデータ CSV(DP)を選んでください。",
    );
  }

  const songs = lines.slice(1).flatMap((line, i) => {
    if (line === "") return [];
    return [parseRow(splitLine(line), header, i + 2)];
  });
  return { source: "infinitas", songs };
}

/** カンマで分割する。実物はヘッダー行だけ末尾に余分なカンマがあるため、末尾の空の項目は 1 つだけ除く。 */
function splitLine(line: string): string[] {
  const cells = line.split(",");
  return cells.at(-1) === "" ? cells.slice(0, -1) : cells;
}

function parseRow(cells: string[], header: string[], lineNumber: number) {
  const fail = (detail: string) =>
    new CsvError("invalid-row", `CSV の ${lineNumber} 行目を読み込めません: ${detail}`);
  if (cells.length !== header.length) {
    throw fail(`列の数が ${cells.length} です(ヘッダーは ${header.length})`);
  }

  const cell = (name: string) => cells[header.indexOf(name)]!;
  const optional = (name: string) => (cell(name) === "---" ? null : cell(name));
  const count = (name: string) => {
    const value = cell(name);
    if (!/^\d+$/.test(value)) throw fail(`「${name}」が数値ではありません(${value})`);
    return Number(value);
  };

  const parseChart = (d: Difficulty): ChartRecord => {
    const lamp = cell(`${d} クリアタイプ`);
    if (!isLamp(lamp)) throw fail(`「${d} クリアタイプ」の値が不明です(${lamp})`);
    return {
      level: null,
      lamp,
      score: count(`${d} スコア`),
      missCount: optional(`${d} ミスカウント`) === null ? null : count(`${d} ミスカウント`),
      playCount: count(`${d} プレー回数`),
      scoreUpdatedAt: optional(`${d} 最終スコア更新時刻`),
      lastPlayedAt: optional(`${d} 最終プレー日時`),
      pgreat: null,
      great: null,
      djLevel: null,
    };
  };

  return {
    version: cell("バージョン"),
    title: cell("タイトル"),
    artist: cell("アーティスト"),
    genre: null,
    playCount: null,
    lastPlayedAt: null,
    charts: Object.fromEntries(DIFFICULTIES.map((d) => [d, parseChart(d)])) as Record<Difficulty, ChartRecord>,
  };
}

function isLamp(value: string): value is Lamp {
  return (LAMPS as readonly string[]).includes(value);
}
