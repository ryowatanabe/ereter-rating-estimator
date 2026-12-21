import type { LampEntry } from "../rating/features";
import type { RatingChart } from "../rating/params";
import { LAMPS, type Lamp, type SongRecord } from "../types";

export interface MatchSettings {
  /** 譜面表の曲名 → CSV の曲名 */
  aliases: Readonly<Record<string, string>>;
  exclusions: readonly { chart_id: number; title: string; difficulty: string; reason: string }[];
  /** INFINITAS に収録されていない譜面。CSV に曲があれば、そちらを優先する */
  unavailable: readonly { chart_id: number; title: string; difficulty: string }[];
}

/**
 * used: 計算に使う / unplayed: NO PLAY / excluded: 設定で除外 /
 * unavailable: CSV に曲がなく、未収録の一覧にある /
 * missing: CSV に曲がなく、未収録の一覧にもない (新曲・表記ゆれなど)
 */
export type MatchStatus = "used" | "unplayed" | "excluded" | "unavailable" | "missing";

export interface ChartMatch {
  chart: RatingChart;
  status: MatchStatus;
  lamp: Lamp | null;
  /** 除外の理由 */
  reason: string | null;
}

/**
 * 譜面表の各譜面に CSV の曲を対応付ける。
 * INFINITAS の CSV にはレベルがなく ☆12 の行を選べないため、譜面表の側から探す。
 */
export function matchCharts(
  charts: readonly RatingChart[],
  songs: readonly SongRecord[],
  settings: MatchSettings,
): ChartMatch[] {
  const findSong = createSongFinder(charts, songs, settings.aliases);
  const reasons = new Map(settings.exclusions.map((e) => [e.chart_id, e.reason]));
  const unavailable = new Set(settings.unavailable.map((e) => e.chart_id));
  return charts.map((chart) => {
    const lamp = findSong(chart.title)?.charts[chart.difficulty].lamp ?? null;
    const reason = reasons.get(chart.chart_id) ?? null;
    return { chart, status: classify(lamp, reason !== null, unavailable.has(chart.chart_id)), lamp, reason };
  });
}

function classify(lamp: Lamp | null, excluded: boolean, unavailable: boolean): MatchStatus {
  if (excluded) return "excluded";
  if (lamp === null) return unavailable ? "unavailable" : "missing";
  return lamp === "NO PLAY" ? "unplayed" : "used";
}

/** 計算に使う譜面だけを、推定の入力の形にする */
export function toLampEntries(matches: readonly ChartMatch[]): LampEntry[] {
  return matches.flatMap(({ chart, status, lamp }) =>
    status === "used" && lamp !== null ? [[chart.chart_id, LAMPS.indexOf(lamp)] as const] : [],
  );
}

function createSongFinder(
  charts: readonly RatingChart[],
  songs: readonly SongRecord[],
  aliases: MatchSettings["aliases"],
): (title: string) => SongRecord | undefined {
  const byTitle = new Map(songs.map((s) => [s.title, s]));
  const findExact = (title: string) => {
    const alias = Object.hasOwn(aliases, title) ? aliases[title] : undefined;
    return (alias === undefined ? undefined : byTitle.get(alias)) ?? byTitle.get(title);
  };

  // 大文字・小文字だけが違う別の曲があるため、対応が決まった曲は正規化での候補から外す
  const taken = new Set(charts.map((c) => findExact(c.title)));
  const byNormalized = Map.groupBy(
    songs.filter((s) => !taken.has(s)),
    (s) => normalizeTitle(s.title),
  );
  return (title) => {
    const exact = findExact(title);
    if (exact) return exact;
    const candidates = byNormalized.get(normalizeTitle(title)) ?? [];
    return candidates.length === 1 ? candidates[0] : undefined;
  };
}

function normalizeTitle(title: string): string {
  return title.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}
