import type { Difficulty, Lamp } from "../core/types";

/** ゲーム内で使われる短い表記 */
const LAMP_LABELS: Record<Lamp, string> = {
  "NO PLAY": "NO PLAY",
  FAILED: "FAILED",
  "ASSIST CLEAR": "A-CLEAR",
  "EASY CLEAR": "E-CLEAR",
  CLEAR: "CLEAR",
  "HARD CLEAR": "H-CLEAR",
  "EX HARD CLEAR": "EXH-CLEAR",
  "FULLCOMBO CLEAR": "F-COMBO",
};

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
