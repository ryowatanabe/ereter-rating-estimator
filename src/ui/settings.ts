import aliases from "../../data/aliases.json";
import exclusions from "../../data/exclusions.json";
import infinitasCharts from "../../data/infinitas_charts.json";
import rawParams from "../../data/rating_params.json?raw";
import type { MatchSettings } from "../core/matching/match";
import { parseRatingParams } from "../core/rating/params";

export const params = parseRatingParams(JSON.parse(rawParams));
export const matchSettings: MatchSettings = {
  aliases: aliases.infinitas,
  exclusions: exclusions.infinitas,
  acOnly: infinitasCharts.ac_only,
  infinitasOnly: infinitasCharts.infinitas_only,
};
