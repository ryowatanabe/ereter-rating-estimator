import type { ChartMatch } from "../matching/match";
import { GAUGES, type Gauge } from "../rating/params";
import { LAMPS } from "../types";

/** 譜面とランプ (EC / HC / EXH) の組 */
export interface RankedLamp {
  match: ChartMatch;
  gauge: Gauge;
  /** そのランプの ereter の難易度 */
  level: number;
}

/**
 * INFINITAS にある譜面のランプを獲得済みと未獲得に分け、ereter の難易度で並べる。
 * フルコンボには難易度の値がないため、対象にしない。
 */
export function rankLamps(
  matches: readonly ChartMatch[],
  /** ランプを獲得したとみなす最小のランプコード */
  threshold: Readonly<Record<Gauge, number>>,
): {
  /** 難易度の低い順。未プレイの譜面も含む */
  unearned: RankedLamp[];
  /** 難易度の高い順 */
  earned: RankedLamp[];
} {
  const entries = matches
    .filter((m) => m.status === "used" || m.status === "unplayed")
    .flatMap((match) => GAUGES.map((gauge): RankedLamp => ({ match, gauge, level: match.chart[gauge] })));
  const isEarned = ({ match, gauge }: RankedLamp) => LAMPS.indexOf(match.lamp ?? "NO PLAY") >= threshold[gauge];
  const byId = (a: RankedLamp, b: RankedLamp) => a.match.chart.chart_id - b.match.chart.chart_id;
  return {
    unearned: entries.filter((e) => !isEarned(e)).sort((a, b) => a.level - b.level || byId(a, b)),
    earned: entries.filter(isEarned).sort((a, b) => b.level - a.level || byId(a, b)),
  };
}
