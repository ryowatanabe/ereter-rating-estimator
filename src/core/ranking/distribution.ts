import type { ChartMatch } from "../matching/match";
import type { Gauge } from "../rating/params";
import { LAMPS, type Lamp } from "../types";
import { listLamps } from "./lamps";

export type GaugeCounts = Record<Gauge, number>;

/** ereter の難易度の帯。両端を含み、小数 2 桁で表す (1.00〜1.99 など) */
export interface LevelBand {
  from: number;
  to: number;
  earned: GaugeCounts;
  unearned: GaugeCounts;
  total: number;
}

/**
 * INFINITAS にある譜面のランプを難易度帯に分け、獲得済みと未獲得を数える。
 * 一覧の表示とずれないよう、小数 2 桁に丸めた難易度で分ける。間の空の帯も返す。
 */
export function countByLevel(
  matches: readonly ChartMatch[],
  threshold: Readonly<Record<Gauge, number>>,
  /** 帯の幅 */
  step: number,
): LevelBand[] {
  // 小数の誤差を避けるため、100 倍した整数で計算する
  const width = Math.round(step * 100);
  const lamps = listLamps(matches, threshold).map((e) => ({
    ...e,
    band: Math.floor(Number(e.level.toFixed(2)) * 100 / width + 1e-9),
  }));
  if (lamps.length === 0) return [];
  const indexes = lamps.map((e) => e.band);
  const first = Math.min(...indexes);
  const bands = Array.from({ length: Math.max(...indexes) - first + 1 }, (_, i): LevelBand => ({
    from: ((first + i) * width) / 100,
    to: ((first + i + 1) * width - 1) / 100,
    earned: { ec: 0, hc: 0, exh: 0 },
    unearned: { ec: 0, hc: 0, exh: 0 },
    total: 0,
  }));
  for (const { band, gauge, earned } of lamps) {
    const target = bands[band - first]!;
    target[earned ? "earned" : "unearned"][gauge] += 1;
    target.total += 1;
  }
  return bands;
}

export interface LevelLamps {
  level: number;
  counts: Record<Lamp, number>;
  total: number;
}

/** 難易度ごとに、クリアランプ別の譜面数を数える。難易度の値のない譜面は数えない */
export function countLampsByLevel(
  charts: readonly {
    level: number | undefined;
    /** CSV に曲がなければ null (NO PLAY に数える) */
    lamp: Lamp | null;
  }[],
): LevelLamps[] {
  const rows = new Map<number, LevelLamps>();
  for (const { level, lamp } of charts) {
    if (level === undefined) continue;
    const row = rows.get(level) ?? {
      level,
      counts: Object.fromEntries(LAMPS.map((l) => [l, 0])) as Record<Lamp, number>,
      total: 0,
    };
    row.counts[lamp ?? "NO PLAY"] += 1;
    row.total += 1;
    rows.set(level, row);
  }
  return [...rows.values()].sort((a, b) => a.level - b.level);
}
