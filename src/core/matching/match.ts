import type { LampEntry } from "../rating/features";
import type { RatingChart } from "../rating/params";
import { LAMPS, type Difficulty, type Lamp, type SongRecord } from "../types";
import { createTitleFinder } from "./titles";

interface ChartRef {
  chart_id: number;
  title: string;
  difficulty: string;
}

export interface MatchSettings {
  /** 譜面表の曲名 → CSV の曲名 */
  aliases: Readonly<Record<string, string>>;
  /** 計算から除く譜面 (開発者が個別に設定する) */
  exclusions: readonly (ChartRef & { reason: string })[];
  /** INFINITAS に ☆12 として収録されていない譜面表の譜面 (data/infinitas_charts.json) */
  acOnly: readonly ChartRef[];
  /** 譜面表にない INFINITAS の ☆12 (曲名は CSV の表記) */
  infinitasOnly: readonly { title: string; difficulty: string }[];
}

/**
 * used: 計算に使う / unplayed: 未プレイ (CSV に曲がない場合を含む) /
 * ac-only: INFINITAS に ☆12 として収録されていない / excluded: 設定で除外
 */
export type MatchStatus = "used" | "unplayed" | "ac-only" | "excluded";

export interface ChartMatch {
  chart: RatingChart;
  status: MatchStatus;
  /** CSV のランプ。CSV に曲がなければ null */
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
  const findSong = createTitleFinder(
    songs,
    (s) => s.title,
    charts.map((c) => c.title),
    settings.aliases,
  );
  const reasons = new Map(settings.exclusions.map((e) => [e.chart_id, e.reason]));
  const acOnly = new Set(settings.acOnly.map((e) => e.chart_id));
  return charts.map((chart) => {
    const lamp = findSong(chart.title)?.charts[chart.difficulty].lamp ?? null;
    const reason = reasons.get(chart.chart_id) ?? null;
    return { chart, status: classify(lamp, reason !== null, acOnly.has(chart.chart_id)), lamp, reason };
  });
}

/** 除外 > AC 専用 > ランプ の順に決める。AC 専用は、CSV にランプがあっても (INFINITAS の旧譜面などのため) 使わない */
function classify(lamp: Lamp | null, excluded: boolean, acOnly: boolean): MatchStatus {
  if (excluded) return "excluded";
  if (acOnly) return "ac-only";
  return lamp === null || lamp === "NO PLAY" ? "unplayed" : "used";
}

/** 計算に使う譜面だけを、推定の入力の形にする */
export function toLampEntries(matches: readonly ChartMatch[]): LampEntry[] {
  return matches.flatMap(({ chart, status, lamp }) =>
    status === "used" && lamp !== null ? [[chart.chart_id, LAMPS.indexOf(lamp)] as const] : [],
  );
}

export interface InfinitasOnlyMatch {
  title: string;
  difficulty: Difficulty;
  /** CSV のランプ。CSV に曲がなければ null */
  lamp: Lamp | null;
}

/** INFINITAS 専用の ☆12 について、CSV のランプを探す (推定には使わない) */
export function matchInfinitasOnly(
  entries: MatchSettings["infinitasOnly"],
  songs: readonly SongRecord[],
): InfinitasOnlyMatch[] {
  const findSong = createTitleFinder(
    songs,
    (s) => s.title,
    entries.map((e) => e.title),
    {},
  );
  return entries.map(({ title, difficulty }) => {
    const d = difficulty as Difficulty;
    return { title, difficulty: d, lamp: findSong(title)?.charts[d]?.lamp ?? null };
  });
}
