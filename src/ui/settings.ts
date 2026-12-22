import aliases from "../../data/aliases.json";
import exclusions from "../../data/exclusions.json";
import infinitasCharts from "../../data/infinitas_charts.json";
import unofficial from "../../data/unofficial_levels.json";
import rawParams from "../../data/rating_params.json?raw";
import type { MatchSettings } from "../core/matching/match";
import { parseRatingParams } from "../core/rating/params";

export interface UnofficialLevelLookup {
  /** データの時点 (YYYYMMDD) */
  snapshot: string;
  source: string;
  /** 譜面表の譜面。なければ undefined */
  ofChart: (chartId: number) => number | undefined;
  /** INFINITAS 専用の譜面。なければ undefined */
  ofInfinitasOnly: (title: string, difficulty: string) => number | undefined;
}

const infinitasKey = (title: string, difficulty: string) => `${title}\t${difficulty}`;
const chartLevels = new Map(unofficial.charts.map((c) => [c.chart_id, c.level]));
const infinitasLevels = new Map(unofficial.infinitas_only.map((e) => [infinitasKey(e.title, e.difficulty), e.level]));

export const unofficialLevels: UnofficialLevelLookup = {
  snapshot: unofficial.data_snapshot,
  source: unofficial.source,
  ofChart: (chartId) => chartLevels.get(chartId),
  ofInfinitasOnly: (title, difficulty) => infinitasLevels.get(infinitasKey(title, difficulty)),
};

export const params = parseRatingParams(JSON.parse(rawParams));
export const matchSettings: MatchSettings = {
  aliases: aliases.infinitas,
  exclusions: exclusions.infinitas,
  acOnly: infinitasCharts.ac_only,
  infinitasOnly: infinitasCharts.infinitas_only,
};
