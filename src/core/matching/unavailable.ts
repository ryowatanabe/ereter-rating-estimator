import type { RatingChart } from "../rating/params";
import type { SongRecord } from "../types";
import { matchCharts, type MatchSettings } from "./match";

/**
 * 未収録の一覧 (data/unavailable.json) を作るための候補を返す。
 * 全曲をプレイ済みの CSV を渡すと、CSV に曲がない譜面は INFINITAS に未収録とみなせる。
 * 曲が CSV にあれば、その譜面が NO PLAY でも未プレイとして扱い、候補にしない。
 */
export function listUnavailableCharts(
  charts: readonly RatingChart[],
  songs: readonly SongRecord[],
  settings: MatchSettings,
): MatchSettings["unavailable"][number][] {
  return matchCharts(charts, songs, { ...settings, unavailable: [] })
    .filter((m) => m.status === "missing")
    .map(({ chart: { chart_id, title, difficulty } }) => ({ chart_id, title, difficulty }))
    .sort((a, b) => a.chart_id - b.chart_id);
}
