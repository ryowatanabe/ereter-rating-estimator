import type { ChartMatch } from "../matching/match";
import { GAUGES, type Gauge } from "../rating/params";
import { LAMPS } from "../types";

/** 譜面とランプ (EC / HC / EXH) の組 */
export interface RankedLamp {
  match: ChartMatch;
  gauge: Gauge;
  /** そのランプの ereter の難易度 */
  level: number;
  /** 獲得済みか */
  earned: boolean;
}

/**
 * INFINITAS にある譜面 (未プレイを含む) のランプを、獲得済みかどうかを付けて並べる。
 * フルコンボには難易度の値がないため、対象にしない。
 */
export function listLamps(
  matches: readonly ChartMatch[],
  /** ランプを獲得したとみなす最小のランプコード */
  threshold: Readonly<Record<Gauge, number>>,
): RankedLamp[] {
  return matches
    .filter((m) => m.status === "used" || m.status === "unplayed")
    .flatMap((match) => {
      const code = LAMPS.indexOf(match.lamp ?? "NO PLAY");
      return GAUGES.map((gauge) => ({ match, gauge, level: match.chart[gauge], earned: code >= threshold[gauge] }));
    });
}

/** 獲得済みと未獲得のランプを、それぞれ ereter の難易度で並べる */
export function rankLamps(
  matches: readonly ChartMatch[],
  threshold: Readonly<Record<Gauge, number>>,
): {
  /** 難易度の低い順。未プレイの譜面も含む */
  unearned: RankedLamp[];
  /** 難易度の高い順 */
  earned: RankedLamp[];
} {
  const lamps = listLamps(matches, threshold);
  const byId = (a: RankedLamp, b: RankedLamp) => a.match.chart.chart_id - b.match.chart.chart_id;
  return {
    unearned: lamps.filter((e) => !e.earned).sort((a, b) => a.level - b.level || byId(a, b)),
    earned: lamps.filter((e) => e.earned).sort((a, b) => b.level - a.level || byId(a, b)),
  };
}
