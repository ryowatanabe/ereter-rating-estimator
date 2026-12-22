import { useMemo, useState } from "react";
import type { ChartMatch, InfinitasOnlyMatch } from "../core/matching/match";
import { countByLevel, countLampsByLevel } from "../core/ranking/distribution";
import { GAUGES, type Gauge } from "../core/rating/params";
import { LAMPS } from "../core/types";
import { GAUGE_LAMPS, LAMP_LABELS } from "./badges";
import type { UnofficialLevelLookup } from "./settings";
import { StackedBars } from "./StackedBars";

const STEPS = [1, 0.5];

/** 積み上げの順。獲得済み、未獲得のそれぞれを E・H・EXH の順に並べる */
const GAUGE_SEGMENTS = (["earned", "unearned"] as const).flatMap((state) =>
  GAUGES.map((gauge) => ({
    state,
    gauge,
    key: `${state}-${gauge}`,
    label: `${state === "earned" ? "獲得済み" : "未獲得"} ${LAMP_LABELS[GAUGE_LAMPS[gauge]]}`,
  })),
);

export function EreterDistribution({ matches, threshold }: { matches: ChartMatch[]; threshold: Record<Gauge, number> }) {
  const [step, setStep] = useState(STEPS[0]!);
  const rows = useMemo(
    () =>
      countByLevel(matches, threshold, step)
        .toReversed() // 難易度の高い帯を上に置く
        .map((band) => ({
          label: `${band.from.toFixed(2)}〜${band.to.toFixed(2)}`,
          counts: GAUGE_SEGMENTS.map(({ state, gauge }) => band[state][gauge]),
          achieved: band.earned.ec + band.earned.hc + band.earned.exh,
        })),
    [matches, threshold, step],
  );

  return (
    <section aria-label="ereter 難易度別の獲得状況" className="panel">
      <p className="eyebrow">LAMPS BY ERETER LEVEL</p>
      <div className="heading">
        <h2>ereter 難易度別の獲得状況</h2>
        <label>
          刻み{" "}
          <select value={step} onChange={(e) => setStep(Number(e.target.value))}>
            {STEPS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="note">
        ereter.net の難易度(EC / HC / EXH)の帯ごとに、E-CLEAR・H-CLEAR・EXH-CLEAR をどれだけ獲得したかの割合です。未獲得には、未プレイの譜面を含みます。
      </p>
      <StackedBars
        name="ereter 難易度別"
        segments={GAUGE_SEGMENTS}
        legendRows={3}
        rows={rows}
        rateHeader="獲得率"
        rateName="獲得率"
      />
    </section>
  );
}

/** 良いランプから順に積み上げる */
const LAMP_ORDER = LAMPS.toReversed();
const LAMP_SEGMENTS = LAMP_ORDER.map((lamp) => ({ key: lamp, label: LAMP_LABELS[lamp] }));

interface UnofficialProps {
  matches: ChartMatch[];
  infinitasOnly: InfinitasOnlyMatch[];
  /** E-CLEAR とみなす最小のランプコード */
  clearThreshold: number;
  unofficialLevels: UnofficialLevelLookup;
}

export function UnofficialDistribution({ matches, infinitasOnly, clearThreshold, unofficialLevels }: UnofficialProps) {
  const rows = useMemo(() => {
    const charts = [
      ...matches
        .filter((m) => m.status === "used" || m.status === "unplayed")
        .map((m) => ({ level: unofficialLevels.ofChart(m.chart.chart_id), lamp: m.lamp })),
      ...infinitasOnly.map((m) => ({ level: unofficialLevels.ofInfinitasOnly(m.title, m.difficulty), lamp: m.lamp })),
    ];
    return countLampsByLevel(charts)
      .toReversed() // 難易度の高いものを上に置く
      .map(({ level, counts }) => ({
        label: level.toFixed(1),
        counts: LAMP_ORDER.map((lamp) => counts[lamp]),
        achieved: LAMPS.slice(clearThreshold).reduce((total, lamp) => total + counts[lamp], 0),
      }));
  }, [matches, infinitasOnly, clearThreshold, unofficialLevels]);

  return (
    <section aria-label="非公式難易度別のランプ状況" className="panel">
      <p className="eyebrow">LAMPS BY UNOFFICIAL LEVEL</p>
      <h2>非公式難易度別のランプ状況</h2>
      <p className="note">
        非公式難易度ごとの、今のクリアランプの割合です。INFINITAS 専用の譜面も、非公式難易度があれば含みます。非公式難易度のない譜面は数えません。
      </p>
      <StackedBars
        name="非公式難易度別"
        segments={LAMP_SEGMENTS}
        legendRows={2}
        rows={rows}
        rateHeader="E-CLEAR 以上"
        rateName="割合"
      />
    </section>
  );
}
