import type { Gauge } from "../core/rating/params";
import type { Difficulty, Lamp } from "../core/types";

/** ゲーム内で使われる短い表記 */
export const LAMP_LABELS: Record<Lamp, string> = {
  "NO PLAY": "NO PLAY",
  FAILED: "FAILED",
  "ASSIST CLEAR": "A-CLEAR",
  "EASY CLEAR": "E-CLEAR",
  CLEAR: "CLEAR",
  "HARD CLEAR": "H-CLEAR",
  "EX HARD CLEAR": "EXH-CLEAR",
  "FULLCOMBO CLEAR": "F-COMBO",
};

/** ereter の難易度 (EC / HC / EXH) に対応するランプ */
export const GAUGE_LAMPS: Record<Gauge, Lamp> = { ec: "EASY CLEAR", hc: "HARD CLEAR", exh: "EX HARD CLEAR" };

export function LampBadge({ lamp }: { lamp: Lamp }) {
  return (
    <span className="lamp" data-lamp={lamp}>
      {LAMP_LABELS[lamp]}
    </span>
  );
}

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  return (
    <span className="difficulty" data-difficulty={difficulty}>
      {difficulty}
    </span>
  );
}
