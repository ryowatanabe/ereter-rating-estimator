export const DIFFICULTIES = ["BEGINNER", "NORMAL", "HYPER", "ANOTHER", "LEGGENDARIA"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const LAMPS = [
  "NO PLAY",
  "FAILED",
  "ASSIST CLEAR",
  "EASY CLEAR",
  "CLEAR",
  "HARD CLEAR",
  "EX HARD CLEAR",
  "FULLCOMBO CLEAR",
] as const;
export type Lamp = (typeof LAMPS)[number];

export type Source = "infinitas" | "ac";

/** CSV の全内容。元の形式にない項目は null (0 とは区別する)。 */
export interface PlayData {
  source: Source;
  songs: SongRecord[];
}

export interface SongRecord {
  version: string;
  /** CSV の表記のまま */
  title: string;
  artist: string;
  /** AC のみ */
  genre: string | null;
  /** 曲ごとのプレー回数。AC のみ */
  playCount: number | null;
  /** 曲ごとの最終プレー日時。AC のみ */
  lastPlayedAt: string | null;
  charts: Record<Difficulty, ChartRecord>;
}

/** 日時は CSV の "YYYY-MM-DD HH:mm" のまま持つ (タイムゾーンの情報がないため変換しない)。 */
export interface ChartRecord {
  /** AC のみ */
  level: number | null;
  lamp: Lamp;
  score: number;
  missCount: number | null;
  /** INFINITAS のみ */
  playCount: number | null;
  /** INFINITAS のみ */
  scoreUpdatedAt: string | null;
  /** INFINITAS のみ */
  lastPlayedAt: string | null;
  /** AC のみ */
  pgreat: number | null;
  /** AC のみ */
  great: number | null;
  /** AC のみ */
  djLevel: string | null;
}
