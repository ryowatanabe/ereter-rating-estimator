import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseRatingParams, type Gauge } from "../src/core/rating/params";

const read = (name: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, "../data", name), "utf8"));

export interface TestVectors {
  schema_version: number;
  data_snapshot: string;
  vectors: {
    description: string;
    lamps: [number, number][];
    features: Record<string, number | null>;
    expected: {
      raw: number;
      rating: number;
      below_range: boolean;
      above_range: boolean;
      few_charts: boolean;
      n_played: number;
      abs_error_median: number;
      abs_error_p90: number;
    };
  }[];
  clear_probability_vectors: { chart_id: number; gauge: Gauge; rating: number; expected: number }[];
}

export const loadRawParams = () => read("rating_params.json") as Record<string, unknown>;
export const loadParams = () => parseRatingParams(loadRawParams());
export const loadVectors = () => read("test_vectors.json") as TestVectors;

const SLOTS = ["BEGINNER", "NORMAL", "HYPER", "ANOTHER", "LEGGENDARIA"] as const;
type Slot = (typeof SLOTS)[number];
const SLOT_COLUMNS = ["スコア", "最終スコア更新時刻", "ミスカウント", "クリアタイプ", "プレー回数", "最終プレー日時"];

/** 実物と同じく、ヘッダー行だけ末尾に余分なカンマがある */
export const INFINITAS_HEADER =
  ["バージョン", "タイトル", "アーティスト", ...SLOTS.flatMap((d) => SLOT_COLUMNS.map((c) => `${d} ${c}`))].join(",") + ",";

/** INFINITAS 版 CSV の 1 行。指定しない譜面は NO PLAY になる */
export function infinitasRow(title: string, lamps: Partial<Record<Slot, string>> = {}, artist = "artist"): string {
  const slots = SLOTS.flatMap((d) => {
    const lamp = lamps[d];
    return lamp === undefined || lamp === "NO PLAY"
      ? ["0", "---", "---", "NO PLAY", "0", "---"]
      : ["1234", "2025-01-02 03:04", "5", lamp, "6", "2025-07-08 09:10"];
  });
  return ["INFINITAS", title, artist, ...slots].join(",");
}

export const infinitasCsv = (rows: string[]) => `\uFEFF${[INFINITAS_HEADER, ...rows].join("\n")}\n`;

export const AC_HEADER = [
  "バージョン", "タイトル", "ジャンル", "アーティスト", "プレー回数",
  ...SLOTS.flatMap((d) =>
    ["難易度", "スコア", "PGreat", "Great", "ミスカウント", "クリアタイプ", "DJ LEVEL"].map((c) => `${d} ${c}`),
  ),
  "最終プレー日時",
].join(",");
