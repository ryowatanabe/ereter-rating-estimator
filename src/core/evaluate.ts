import { parseScoreCsv } from "./csv/parse";
import {
  matchCharts,
  matchInfinitasOnly,
  toLampEntries,
  type ChartMatch,
  type InfinitasOnlyMatch,
  type MatchSettings,
} from "./matching/match";
import { estimateRating, type RatingEstimate } from "./rating/estimate";
import type { RatingParams } from "./rating/params";
import type { PlayData } from "./types";

export interface Evaluation {
  /** CSV の全内容 (推定に使わない曲も含む) */
  play: PlayData;
  matches: ChartMatch[];
  /** 譜面表にない INFINITAS の ☆12 (推定には使わない) */
  infinitasOnly: InfinitasOnlyMatch[];
  /** 計算に使える譜面がなければ null */
  estimate: RatingEstimate | null;
}

/** CSV の読み込みから推定までを行う */
export function evaluateCsv(params: RatingParams, settings: MatchSettings, text: string): Evaluation {
  const play = parseScoreCsv(text);
  const matches = matchCharts(params.charts, play.songs, settings);
  const lamps = toLampEntries(matches);
  return {
    play,
    matches,
    infinitasOnly: matchInfinitasOnly(settings.infinitasOnly, play.songs),
    estimate: lamps.length > 0 ? estimateRating(params, lamps) : null,
  };
}
