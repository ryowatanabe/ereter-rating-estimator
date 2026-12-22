// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import aliases from "../data/aliases.json";
import infinitasCharts from "../data/infinitas_charts.json";
import unofficialLevels from "../data/unofficial_levels.json";
import { estimateRating } from "../src/core/rating/estimate";
import { clearProbabilities } from "../src/core/rating/probability";
import { LAMPS } from "../src/core/types";
import { App } from "../src/ui/App";
import { matchSettings } from "../src/ui/settings";
import { AC_HEADER, infinitasCsv, infinitasRow, loadParams, loadVectors } from "./helpers";

const params = loadParams();
const { vectors } = loadVectors();
const byId = new Map(params.charts.map((c) => [c.chart_id, c]));
const aliasOf: Record<string, string> = aliases.infinitas;

/** 検証ベクトルのランプを INFINITAS 版 CSV にする */
function csvFromLamps(lamps: [number, number][]) {
  const songs = new Map<string, Record<string, string>>();
  for (const [id, code] of lamps) {
    const { title, difficulty } = byId.get(id)!;
    const name = aliasOf[title] ?? title;
    songs.set(name, { ...songs.get(name), [difficulty]: LAMPS[code]! });
  }
  return infinitasCsv([...songs].map(([title, slots]) => infinitasRow(title, slots)));
}

const vector = (description: RegExp) => vectors.find((v) => description.test(v.description))!;
const file = (text: string, name = "C-0000_dp_score.csv") => new File([text], name, { type: "text/csv" });
const upload = (f: File) => userEvent.upload(screen.getByLabelText(/CSV ファイルを選ぶ/), f);

/** 譜面の一覧 (表) の、見出しを除く行 */
const rowsOf = (table: HTMLElement) => [...table.querySelectorAll<HTMLElement>("tbody tr")];
const titlesOf = (table: HTMLElement) => rowsOf(table).map((e) => e.querySelector(".title")!.textContent);

afterEach(cleanup);

describe("画面", () => {
  // 参照実装と比べるため、除外と AC 専用の設定を空にする (計算から外れる譜面があると、検証ベクトルと食い違う)
  beforeEach(() => {
    render(<App settings={{ ...matchSettings, exclusions: [], acOnly: [] }} />);
  });

  it("CSV を選ぶと、参照実装と同じ推定値を表示し、誤差の範囲と計算に使った譜面数は表示しない", async () => {
    const { lamps, expected } = vector(/θ=7\.0, 譜面の 100%/);
    await upload(file(csvFromLamps(lamps)));
    const result = await screen.findByRole("region", { name: "推定結果" });
    expect(within(result).getByText(expected.rating.toFixed(2))).toBeTruthy();
    expect(result.textContent).not.toContain("±");
    expect(result.textContent).not.toContain(`${expected.n_played} 譜面`);
    expect(screen.queryByRole("list", { name: "注意" })).toBeNull();
  });

  it("ドラッグ&ドロップでも読み込める", async () => {
    const { lamps, expected } = vector(/θ=4\.0/);
    fireEvent.drop(screen.getByRole("main"), { dataTransfer: { files: [file(csvFromLamps(lamps))] } });
    expect(within(await screen.findByRole("region", { name: "推定結果" })).getByText(expected.rating.toFixed(2))).toBeTruthy();
  });

  it("下限より弱い入力では「0.5 以下」と表示する", async () => {
    await upload(file(csvFromLamps(vector(/θ=-3\.0/).lamps)));
    const result = await screen.findByRole("region", { name: "推定結果" });
    expect(result.textContent).toContain("0.5 以下");
    expect(screen.getByRole("list", { name: "注意" }).textContent).toContain("下限(0.5)付近");
  });

  it("プレイ譜面が 30 未満なら注意を表示する", async () => {
    await upload(file(csvFromLamps(vector(/譜面の 3%/).lamps)));
    expect((await screen.findByRole("list", { name: "注意" })).textContent).toContain("30 未満");
  });

  it("全譜面フルコンボなら上位 1% 超の注意を表示する", async () => {
    await upload(file(csvFromLamps(params.charts.map((c) => [c.chart_id, 7]))));
    expect((await screen.findByRole("list", { name: "注意" })).textContent).toContain("上位 1%");
  });

  it("CSV に曲があり NO PLAY の譜面を「未プレイの譜面」の一覧に出し、プレイ済みの譜面は出さない", async () => {
    // ☆12 の譜面が 1 つだけの曲を 2 曲選び、片方をプレイ済み、もう片方を NO PLAY にする
    const single = params.charts.filter((c) => params.charts.filter((d) => d.title === c.title).length === 1);
    const [played, unplayed] = single;
    await upload(file(csvFromLamps([[played!.chart_id, 4], [unplayed!.chart_id, 0]])));

    const breakdown = await screen.findByRole("region", { name: "譜面の内訳" });
    const list = within(breakdown).getByRole("table", { name: "未プレイの譜面" });
    const titles = rowsOf(list).map((e) => e.querySelector(".title")!.textContent);
    expect(titles).toContain(unplayed!.title);
    expect(titles).not.toContain(played!.title);
    // 計算から外す設定が空なので、プレイ済みの 1 譜面以外はすべて未プレイになる
    expect(titles).toHaveLength(params.charts.length - 1);
  });

  it("計算に使用した譜面を、クリア状況付きで一覧に出す", async () => {
    // ☆12 の譜面が 1 つだけの曲に、すべてのランプを 1 つずつ割り当てる (NO PLAY は計算に使わない)
    const single = params.charts.filter((c) => params.charts.filter((d) => d.title === c.title).length === 1);
    await upload(file(csvFromLamps(LAMPS.map((_, code): [number, number] => [single[code]!.chart_id, code]))));

    const breakdown = await screen.findByRole("region", { name: "譜面の内訳" });
    const items = rowsOf(within(breakdown).getByRole("table", { name: "計算に使用した譜面" }));
    const shown = Object.fromEntries(
      items.map((e) => {
        const badge = e.querySelector<HTMLElement>("[data-lamp]")!;
        return [e.querySelector(".title")!.textContent, [badge.dataset.lamp, badge.textContent]];
      }),
    );
    const labels = ["NO PLAY", "FAILED", "A-CLEAR", "E-CLEAR", "CLEAR", "H-CLEAR", "EXH-CLEAR", "F-COMBO"];
    expect(shown).toEqual(
      Object.fromEntries(LAMPS.slice(1).map((lamp, i) => [single[i + 1]!.title, [lamp, labels[i + 1]]])),
    );
  });

  it("計算に使用した譜面に ereter の難易度を出し、難易度・曲名・クリアランプで並べ替えられる", async () => {
    const single = params.charts.filter((c) => params.charts.filter((d) => d.title === c.title).length === 1);
    // 難易度の並びと曲名の並び、ランプの並びが互いに違うように選ぶ
    const picked = LAMPS.slice(1).map((_, i) => ({ chart: single[i * 37]!, code: ((i * 3) % 7) + 1 }));
    const unofficialOf = (id: number) => unofficialLevels.charts.find((c) => c.chart_id === id)!.level;
    await upload(file(csvFromLamps(picked.map(({ chart, code }): [number, number] => [chart.chart_id, code]))));

    const table = await screen.findByRole("table", { name: "計算に使用した譜面" });
    for (const row of rowsOf(table)) {
      const { chart } = picked.find((x) => x.chart.title === row.querySelector(".title")!.textContent)!;
      const levels = [...row.querySelectorAll(".level")].map((e) => e.textContent);
      expect(levels, chart.title).toEqual([
        unofficialOf(chart.chart_id).toFixed(1),
        ...[chart.ec, chart.hc, chart.exh].map((v) => v.toFixed(2)),
      ]);
    }

    const collator = new Intl.Collator("ja", { numeric: true });
    type Picked = (typeof picked)[number];
    const orders: Record<string, (a: Picked, b: Picked) => number> = {
      EC: (a, b) => a.chart.ec - b.chart.ec,
      HC: (a, b) => a.chart.hc - b.chart.hc,
      EXH: (a, b) => a.chart.exh - b.chart.exh,
      曲名: (a, b) => collator.compare(a.chart.title, b.chart.title),
      クリア: (a, b) => a.code - b.code,
      非公式: (a, b) => unofficialOf(a.chart.chart_id) - unofficialOf(b.chart.chart_id),
    };
    const sorted = (name: string, descending = false) =>
      [...picked]
        .sort((a, b) => (descending ? -1 : 1) * orders[name]!(a, b) || orders["曲名"]!(a, b))
        .map((x) => x.chart.title);
    const header = (name: string) => within(table).getByRole("columnheader", { name });

    // 最初は EC の昇順
    expect(titlesOf(table)).toEqual(sorted("EC"));
    expect(header("EC").getAttribute("aria-sort")).toBe("ascending");

    for (const name of ["HC", "EXH", "曲名", "クリア", "非公式", "EC"]) {
      await userEvent.click(within(table).getByRole("button", { name }));
      expect(titlesOf(table), name).toEqual(sorted(name));
      expect(header(name).getAttribute("aria-sort")).toBe("ascending");
      expect(table.querySelectorAll("[aria-sort]")).toHaveLength(1);
      // もう一度押すと降順
      await userEvent.click(within(table).getByRole("button", { name }));
      expect(titlesOf(table), `${name} 降順`).toEqual(sorted(name, true));
      expect(header(name).getAttribute("aria-sort")).toBe("descending");
    }
  });

  it("クリアランプが同じ譜面は、昇順でも降順でも曲名順に並べる", async () => {
    const single = params.charts.filter((c) => params.charts.filter((d) => d.title === c.title).length === 1);
    const picked = [single[0]!, single[50]!, single[100]!, single[150]!];
    await upload(file(csvFromLamps(picked.map((c, i): [number, number] => [c.chart_id, i === 3 ? 5 : 4]))));
    const table = await screen.findByRole("table", { name: "計算に使用した譜面" });
    const clear = picked.slice(0, 3).map((c) => c.title).sort(new Intl.Collator("ja", { numeric: true }).compare);

    await userEvent.click(within(table).getByRole("button", { name: "クリア" }));
    expect(titlesOf(table)).toEqual([...clear, picked[3]!.title]);
    await userEvent.click(within(table).getByRole("button", { name: "クリア" }));
    expect(titlesOf(table)).toEqual([picked[3]!.title, ...clear]);
  });

  it("計算に使用した譜面がなければ、その一覧を出さない", async () => {
    await upload(file(csvFromLamps([[params.charts[0]!.chart_id, 0]])));
    const breakdown = await screen.findByRole("region", { name: "譜面の内訳" });
    expect(within(breakdown).queryByRole("table", { name: "計算に使用した譜面" })).toBeNull();
  });

  it("譜面の一覧では、譜面種別ごとに色分けするバッジを付ける", async () => {
    // HYPER・ANOTHER・LEGGENDARIA を 1 譜面ずつ NO PLAY にする
    const picks = (["HYPER", "ANOTHER", "LEGGENDARIA"] as const).map(
      (d) => params.charts.find((c) => c.difficulty === d)!,
    );
    await upload(file(csvFromLamps(picks.map((c): [number, number] => [c.chart_id, 0]))));

    const list = await screen.findByRole("table", { name: "未プレイの譜面" });
    for (const c of picks) {
      const item = rowsOf(list)
        .find((e) => e.textContent!.includes(c.title) && e.textContent!.includes(c.difficulty))!;
      const badge = item.querySelector("[data-difficulty]");
      expect(badge?.getAttribute("data-difficulty"), c.title).toBe(c.difficulty);
      expect(badge?.textContent).toBe(c.difficulty);
    }
  });

  it("CSV に曲がない譜面は未プレイに数え、譜面表の譜面の内訳の合計が譜面表と一致する", async () => {
    const [a, b] = params.charts.filter((c, _, all) => all.filter((d) => d.title === c.title).length === 1);
    await upload(file(csvFromLamps([[a!.chart_id, 4]])));
    const breakdown = await screen.findByRole("region", { name: "譜面の内訳" });
    expect(within(breakdown).getByRole("table", { name: "未プレイの譜面" }).textContent).toContain(b!.title);

    const counts = Object.fromEntries(
      within(breakdown)
        .getAllByRole("term")
        .map((t) => [t.textContent, parseInt(t.nextElementSibling!.textContent!, 10)]),
    );
    // INFINITAS 専用は譜面表の外の譜面なので、合計から除く
    const chartTotal = Object.entries(counts)
      .filter(([label]) => label !== "INFINITAS 専用")
      .reduce((sum, [, count]) => sum + count, 0);
    expect(chartTotal).toBe(params.charts.length);
    expect(counts).toMatchObject({ 計算に使用: 1, "AC 専用": 0 });
    // 除外が 0 のときは内訳に出さない
    expect(counts).not.toHaveProperty("除外");
  });

  it("使える譜面がなければ推定値を出さない", async () => {
    await upload(file(infinitasCsv([infinitasRow("譜面表にない曲", { ANOTHER: "CLEAR" })])));
    expect((await screen.findByRole("alert")).textContent).toContain("☆12 のプレイ記録が見つかりません");
    expect(screen.queryByRole("region", { name: "推定結果" })).toBeNull();
  });

  it("AC 版は未対応と案内し、前の結果を残さない", async () => {
    await upload(file(csvFromLamps(vector(/θ=4\.0/).lamps)));
    await screen.findByRole("region", { name: "推定結果" });
    await upload(file(`\uFEFF${AC_HEADER}\n`));
    expect((await screen.findByRole("alert")).textContent).toContain("AC 版");
    expect(screen.queryByRole("region", { name: "推定結果" })).toBeNull();
  });

  it("ファイル名が SP のスコアデータなら警告し、推定は続ける", async () => {
    await upload(file(csvFromLamps(vector(/θ=4\.0/).lamps), "C-0000_sp_score.csv"));
    await screen.findByRole("region", { name: "推定結果" });
    expect(screen.getByRole("list", { name: "注意" }).textContent).toContain("SP");
  });

  it("データの時点と出典を表示する", () => {
    const { data_snapshot: s } = params;
    const footer = screen.getByRole("contentinfo");
    expect(footer.textContent).toContain(`${s.slice(0, 4)}年${Number(s.slice(4, 6))}月`);
    expect(within(footer).getByRole("link", { name: "ereter.net" })).toBeTruthy();
  });
});

describe("除外の設定", () => {
  const target = params.charts.find((c) => c.difficulty === "ANOTHER")!;
  beforeEach(() => {
    const exclusions = [{ chart_id: target.chart_id, title: target.title, difficulty: target.difficulty, reason: "テスト用の理由" }];
    render(<App settings={{ ...matchSettings, exclusions, acOnly: [] }} />);
  });

  it("除外の設定にある譜面は、プレイ済みでも計算に使わず一覧に理由を出す", async () => {
    // 検証ベクトルのランプを使い、除外する譜面は必ずプレイ済み (CLEAR) にする
    const lamps = vector(/θ=7\.0, 譜面の 100%/).lamps.map(
      ([id, code]): [number, number] => [id, id === target.chart_id ? 4 : code],
    );
    await upload(file(csvFromLamps(lamps)));

    const used = lamps.filter(([id, code]) => code > 0 && id !== target.chart_id).length;
    expect(rowsOf(await screen.findByRole("table", { name: "計算に使用した譜面" }))).toHaveLength(used);

    const list = screen.getByRole("table", { name: "除外した譜面" });
    expect(list.textContent).toContain(target.title);
    expect(list.textContent).toContain("テスト用の理由");

    const breakdown = screen.getByRole("region", { name: "譜面の内訳" });
    const term = within(breakdown).getAllByRole("term").find((t) => t.textContent === "除外");
    expect(term?.nextElementSibling?.textContent).toBe("1 譜面");
  });
});

describe("本番の設定", () => {
  beforeEach(() => {
    render(<App />);
  });

  it("AC 専用の譜面は、CSV にランプがあっても計算に使わず「AC 専用」の一覧に出す", async () => {
    const acOnly = new Set(infinitasCharts.ac_only.map((e) => e.chart_id));
    const [first] = infinitasCharts.ac_only;
    // 検証ベクトルのランプを使い、AC 専用の譜面は必ずプレイ済み (CLEAR) にする
    const lamps = vector(/θ=7\.0, 譜面の 100%/).lamps.map(
      ([id, code]): [number, number] => [id, acOnly.has(id) ? 4 : code],
    );
    await upload(file(csvFromLamps(lamps)));

    const used = lamps.filter(([id, code]) => code > 0 && !acOnly.has(id)).length;
    expect(rowsOf(await screen.findByRole("table", { name: "計算に使用した譜面" }))).toHaveLength(used);
    expect(screen.getByRole("table", { name: "AC 専用の譜面" }).textContent).toContain(first!.title);
  });

  it("INFINITAS 専用の ☆12 は、CSV のランプ付きで一覧に出す", async () => {
    const [played, unplayed] = infinitasCharts.infinitas_only.filter(
      (e, _, all) => all.filter((x) => x.title === e.title).length === 1,
    );
    const anyChart = params.charts[0]!;
    await upload(
      file(
        infinitasCsv([
          infinitasRow(aliasOf[anyChart.title] ?? anyChart.title, { [anyChart.difficulty]: "CLEAR" }),
          infinitasRow(played!.title, { [played!.difficulty]: "HARD CLEAR" }),
        ]),
      ),
    );

    const list = await screen.findByRole("table", { name: "INFINITAS 専用の ☆12" });
    const item = (title: string) => rowsOf(list).find((e) => e.textContent!.includes(title))!;
    expect(item(played!.title).textContent).toContain("H-CLEAR");
    expect(item(unplayed!.title).textContent).toContain("NO PLAY");
    const counts = within(screen.getByRole("region", { name: "譜面の内訳" })).getAllByRole("term");
    const infCount = counts.find((t) => t.textContent === "INFINITAS 専用")!.nextElementSibling!.textContent!;
    expect(parseInt(infCount, 10)).toBe(infinitasCharts.infinitas_only.length);
  });

  it("INFINITAS 専用の ☆12 のクリア状況は、ゲーム内の短い表記でランプごとに色分けする", async () => {
    // 1 曲に 1 譜面の曲を使い、LAMPS を 1 つずつ割り当てる。最後の 1 曲は CSV に載せない
    const singles = infinitasCharts.infinitas_only.filter(
      (e, _, all) => all.filter((x) => x.title === e.title).length === 1,
    );
    const labels = ["NO PLAY", "FAILED", "A-CLEAR", "E-CLEAR", "CLEAR", "H-CLEAR", "EXH-CLEAR", "F-COMBO"];
    const assigned = LAMPS.map((lamp, i) => ({ ...singles[i]!, lamp, label: labels[i] }));
    const missing = singles[LAMPS.length]!;
    await upload(file(infinitasCsv(assigned.map((e) => infinitasRow(e.title, { [e.difficulty]: e.lamp })))));

    const list = await screen.findByRole("table", { name: "INFINITAS 専用の ☆12" });
    const status = (title: string) =>
      rowsOf(list)
        .find((e) => e.querySelector(".title")!.textContent === title)!
        .querySelector<HTMLElement>("[data-lamp]")!;
    for (const { title, lamp, label } of assigned) {
      expect(status(title).dataset.lamp).toBe(lamp);
      expect(status(title).textContent).toBe(label);
    }
    expect(status(missing.title).dataset.lamp).toBe("NO PLAY");
    expect(status(missing.title).textContent).toBe("NO PLAY");
  });

  it("一覧ごとに、値のある列だけを出す", async () => {
    const chart = params.charts.find((c) => !infinitasCharts.ac_only.some((a) => a.chart_id === c.chart_id))!;
    await upload(file(csvFromLamps([[chart.chart_id, 4]])));
    const columns = async (name: string) =>
      [...(await screen.findByRole("table", { name })).querySelectorAll("thead th")].map((e) => e.textContent);
    expect(await columns("計算に使用した譜面")).toEqual(["曲名", "譜面", "クリア", "非公式", "EC", "HC", "EXH"]);
    expect(await columns("未プレイの譜面")).toEqual(["曲名", "譜面", "非公式", "EC", "HC", "EXH"]);
    expect(await columns("AC 専用の譜面")).toEqual(["曲名", "譜面", "非公式", "EC", "HC", "EXH"]);
    // ereter の難易度表にないため、難易度の列はない
    expect(await columns("INFINITAS 専用の ☆12")).toEqual(["曲名", "譜面", "クリア", "非公式"]);
  });

  it("非公式難易度のない INFINITAS 専用の譜面は「—」とし、昇順でも降順でも最後に曲名順で並べる", async () => {
    const chart = params.charts.find((c) => !infinitasCharts.ac_only.some((a) => a.chart_id === c.chart_id))!;
    await upload(file(csvFromLamps([[chart.chart_id, 4]])));
    const table = await screen.findByRole("table", { name: "INFINITAS 専用の ☆12" });
    const values = () => rowsOf(table).map((e) => e.querySelector(".level")!.textContent);
    const collator = new Intl.Collator("ja", { numeric: true });
    const key = (e: { title: string; difficulty: string }) => `${e.title}\t${e.difficulty}`;
    const known = new Set(unofficialLevels.infinitas_only.map(key));
    const missing = infinitasCharts.infinitas_only
      .filter((e) => !known.has(key(e)))
      .map((e) => e.title)
      .sort(collator.compare);
    const levels = unofficialLevels.infinitas_only.map((e) => e.level).sort((a, b) => a - b);

    for (const expected of [levels, [...levels].reverse()]) {
      await userEvent.click(within(table).getByRole("button", { name: "非公式" }));
      expect(values()).toEqual([...expected.map((v) => v.toFixed(1)), ...missing.map(() => "—")]);
      expect(titlesOf(table).slice(levels.length)).toEqual(missing);
    }
  });

  it("非公式難易度の出典とデータの時点を示す", () => {
    const link = screen.getByRole("link", { name: /非公式難易度表/ });
    expect(link.getAttribute("href")).toBe("https://zasa.sakura.ne.jp/dp/rank.php");
    const { data_snapshot: s } = unofficialLevels;
    expect(link.closest("li")!.textContent).toContain(`${s.slice(0, 4)}年${Number(s.slice(4, 6))}月`);
  });

  it("一覧は、内訳の数と同じ順に並べる", async () => {
    // 除外の一覧も出るように、プレイ済みの 1 譜面を除外する
    const [excluded, used] = params.charts.filter((c) => !infinitasCharts.ac_only.some((a) => a.chart_id === c.chart_id));
    cleanup();
    render(<App settings={{ ...matchSettings, exclusions: [{ ...excluded!, reason: "テスト" }] }} />);
    await upload(file(csvFromLamps([[excluded!.chart_id, 4], [used!.chart_id, 4]])));

    const breakdown = await screen.findByRole("region", { name: "譜面の内訳" });
    expect(within(breakdown).getAllByRole("term").map((e) => e.textContent)).toEqual([
      "計算に使用", "未プレイ", "AC 専用", "INFINITAS 専用", "除外",
    ]);
    expect(within(breakdown).getAllByRole("table").map((e) => e.getAttribute("aria-label"))).toEqual([
      "計算に使用した譜面", "未プレイの譜面", "AC 専用の譜面", "INFINITAS 専用の ☆12", "除外した譜面",
    ]);
  });

  it("課題ランプと会心のランプを、件数を変えて表示できる", async () => {
    // INFINITAS にある譜面を EC の低い順に並べ、易しい 40 譜面を HARD CLEAR、次の 40 譜面を FAILED にする
    const charts = params.charts
      .filter((c) => !infinitasCharts.ac_only.some((a) => a.chart_id === c.chart_id))
      .sort((a, b) => a.ec - b.ec);
    const code = new Map(charts.map((c, i): [number, number] => [c.chart_id, i < 40 ? 5 : i < 80 ? 1 : 0]));
    await upload(file(csvFromLamps([...code].filter(([, lamp]) => lamp > 0))));

    const section = await screen.findByRole("region", { name: "課題ランプと会心のランプ" });
    // 獲得率の列 (最後) は、別のテストで確かめる
    const cells = (name: string) =>
      rowsOf(within(section).getByRole("table", { name })).map((row) =>
        [...row.querySelectorAll("td")].slice(0, -1).map((e) => e.textContent),
      );
    const goals = charts
      .flatMap((c) => [
        ...(code.get(c.chart_id) === 5 ? [] : [{ c, label: "E-CLEAR", level: c.ec }, { c, label: "H-CLEAR", level: c.hc }]),
        { c, label: "EXH-CLEAR", level: c.exh },
      ])
      .sort((a, b) => a.level - b.level || a.c.chart_id - b.c.chart_id)
      .map(({ c, label, level }) => [
        c.title, c.difficulty, { 5: "H-CLEAR", 1: "FAILED", 0: "NO PLAY" }[code.get(c.chart_id)!], label, level.toFixed(2),
      ]);
    const bests = charts
      .slice(0, 40)
      .flatMap((c) => [{ c, label: "E-CLEAR", level: c.ec }, { c, label: "H-CLEAR", level: c.hc }])
      .sort((a, b) => b.level - a.level || a.c.chart_id - b.c.chart_id)
      .map(({ c, label, level }) => [c.title, c.difficulty, label, level.toFixed(2)]);

    const columns = (name: string) =>
      [...within(section).getByRole("table", { name }).querySelectorAll("thead th")].map((e) => e.textContent);
    expect(columns("課題ランプ")).toEqual(["曲名", "譜面", "現在", "目標", "難易度", "登録者の獲得率"]);
    expect(columns("会心のランプ")).toEqual(["曲名", "譜面", "獲得ランプ", "難易度", "登録者の獲得率"]);

    // 最初は 20 件
    expect(cells("課題ランプ")).toEqual(goals.slice(0, 20));
    expect(cells("会心のランプ")).toEqual(bests.slice(0, 20));
    for (const count of [10, 15, 25, 30]) {
      await userEvent.selectOptions(within(section).getByRole("combobox", { name: "表示件数" }), String(count));
      expect(cells("課題ランプ")).toEqual(goals.slice(0, count));
      expect(cells("会心のランプ")).toEqual(bests.slice(0, count));
    }
  });

  describe("登録者の獲得率", () => {
    const charts = params.charts
      .filter((c) => !infinitasCharts.ac_only.some((a) => a.chart_id === c.chart_id))
      .sort((a, b) => a.ec - b.ec);
    /** 易しい順に count 譜面をプレイ済みにして読み込む */
    const load = async (count: number, code: number) => {
      const lamps = charts.slice(0, count).map((c): [number, number] => [c.chart_id, code]);
      await upload(file(csvFromLamps(lamps)));
      const section = await screen.findByRole("region", { name: "課題ランプと会心のランプ" });
      await userEvent.selectOptions(within(section).getByRole("combobox", { name: "表示件数" }), "30");
      return { section, estimate: estimateRating(params, lamps) };
    };
    const columns = (section: HTMLElement) =>
      within(section).getAllByRole("columnheader").map((e) => e.textContent);

    it("各ランプに、推定レーティングで計算した割合を整数の % で出す", async () => {
      const { section, estimate } = await load(100, 5);
      expect(estimate).toMatchObject({ belowRange: false, aboveRange: false, fewCharts: false });
      const gauges = { "E-CLEAR": "ec", "H-CLEAR": "hc", "EXH-CLEAR": "exh" } as const;
      for (const name of ["課題ランプ", "会心のランプ"]) {
        const rows = rowsOf(within(section).getByRole("table", { name }));
        expect(rows).toHaveLength(30);
        for (const row of rows) {
          const title = row.querySelector(".title")!.textContent;
          const difficulty = row.querySelector("[data-difficulty]")!.textContent;
          const chart = charts.find((c) => c.title === title && c.difficulty === difficulty)!;
          const badges = [...row.querySelectorAll("[data-lamp]")];
          const gauge = gauges[badges.at(-1)!.textContent as keyof typeof gauges];
          const item = params.clear_probability.items.find((i) => i.chart_id === chart.chart_id)!;
          const p = clearProbabilities(params.clear_probability, item, estimate.rating)[gauge]!;
          const text = p < 0.01 ? "<1%" : p > 0.99 ? ">99%" : `${Math.round(p * 100)}%`;
          const cell = row.querySelector<HTMLElement>(".probability")!;
          expect(cell.textContent, title).toBe(item[gauge]!.low_confidence ? `参考値${text}` : text);
          expect(cell.title).toBe(`同じレーティングの登録者の ${text} が獲得済み`);
        }
      }
    });

    it("割合の意味、難易度値との関係、EXH-CLEAR が低めに出ることを注記し、成功率とは書かない", async () => {
      const { section } = await load(100, 5);
      expect(section.textContent).toContain("同じレーティングの ereter.net 登録者");
      expect(section.textContent).toContain("1 回のプレイで獲得できる確率でも、あなたがこれから獲得できる見込みでもありません");
      expect(section.textContent).toContain("ereter の難易度値とは別に推定しています");
      expect(section.textContent).toContain("挑戦していない人も母数に含む");
      expect(section.textContent).not.toMatch(/成功率|クリアできる確率/);
    });

    it("プレイ 99 譜面ならすべてに「参考値」と付ける", async () => {
      const { section } = await load(99, 5);
      const cells = [...section.querySelectorAll(".probability")].filter((e) => e.tagName === "TD");
      expect(cells).toHaveLength(60);
      for (const cell of cells) expect(cell.textContent).toMatch(/^参考値/);
    });

    it("プレイ 29 譜面なら列ごと出さず、理由を示す", async () => {
      const { section } = await load(29, 5);
      expect(columns(section)).not.toContain("登録者の獲得率");
      expect(section.textContent).toContain("プレイ譜面が 30 未満のため、登録者の獲得率は表示しません");
    });

    it("レーティングが下限より低ければ列ごと出さず、理由を示す", async () => {
      const { section, estimate } = await load(100, 1);
      expect(estimate.belowRange).toBe(true);
      expect(columns(section)).not.toContain("登録者の獲得率");
      expect(section.textContent).toContain("レーティングが下限付近のため、登録者の獲得率は表示しません");
    });

    it("登録者の上位 1% を超えるなら、EXH-CLEAR だけ「—」にして理由を示す", async () => {
      // 易しい 20 譜面だけ FAILED、残りはフルコンボにして、両方の一覧にランプを並べる
      const lamps = charts.map((c, i): [number, number] => [c.chart_id, i < 20 ? 1 : 7]);
      expect(estimateRating(params, lamps).aboveRange).toBe(true);
      await upload(file(csvFromLamps(lamps)));
      const section = await screen.findByRole("region", { name: "課題ランプと会心のランプ" });
      const shown = [...section.querySelectorAll("tbody tr")].map((row) => ({
        lamp: [...row.querySelectorAll("[data-lamp]")].at(-1)!.textContent,
        text: row.querySelector(".probability")!.textContent,
      }));
      const exh = shown.filter((e) => e.lamp === "EXH-CLEAR");
      const others = shown.filter((e) => e.lamp !== "EXH-CLEAR");
      expect(exh.length).toBeGreaterThan(0);
      expect(others.length).toBeGreaterThan(0);
      for (const e of exh) expect(e.text).toBe("—");
      for (const e of others) expect(e.text).toMatch(/%/);
      expect(section.textContent).toContain("EXH-CLEAR の獲得率は表示しません");
    });
  });

  it("獲得したランプがなければ、会心のランプは表の代わりにその旨を出す", async () => {
    const chart = params.charts.find((c) => !infinitasCharts.ac_only.some((a) => a.chart_id === c.chart_id))!;
    await upload(file(csvFromLamps([[chart.chart_id, 1]])));
    const section = await screen.findByRole("region", { name: "課題ランプと会心のランプ" });
    expect(within(section).queryByRole("table", { name: "会心のランプ" })).toBeNull();
    expect(section.textContent).toContain("まだありません");
    expect(within(section).getByRole("table", { name: "課題ランプ" })).toBeTruthy();
  });

  describe("ereter 難易度別の獲得状況", () => {
    const names = { ec: "E-CLEAR", hc: "H-CLEAR", exh: "EXH-CLEAR" };
    const load = async () => {
      // INFINITAS にある譜面へ、すべてのランプを順に割り当てる
      const charts = params.charts.filter((c) => !infinitasCharts.ac_only.some((a) => a.chart_id === c.chart_id));
      const code = new Map(charts.map((c, i): [number, number] => [c.chart_id, i % 8]));
      await upload(file(csvFromLamps([...code])));
      const section = await screen.findByRole("region", { name: "ereter 難易度別の獲得状況" });
      /** 難易度帯 (下限) ごとに [E, H, EXH の獲得済み, E, H, EXH の未獲得] を数える */
      const expected = (step: number) => {
        const bands = new Map<number, number[]>();
        for (const c of charts) {
          (["ec", "hc", "exh"] as const).forEach((g, i) => {
            const from = Math.floor(Number(c[g].toFixed(2)) / step + 1e-9) * step;
            const counts = bands.get(from) ?? [0, 0, 0, 0, 0, 0];
            counts[code.get(c.chart_id)! >= [3, 5, 6][i]! ? i : i + 3]! += 1;
            bands.set(from, counts);
          });
        }
        return [...bands].sort((a, b) => b[0] - a[0]); // 難易度の高い帯が上
      };
      return { section, expected };
    };
    const label = (from: number, step: number) => `${from.toFixed(2)}〜${(from + step - 0.01).toFixed(2)}`;

    it("難易度帯ごとに、割合に応じた幅の積み上げ棒と獲得率を出し、刻みを変えられる", async () => {
      const { section, expected } = await load();
      const check = (step: number) => {
        const rows = rowsOf(within(section).getByRole("table", { name: "ereter 難易度別の獲得率" }));
        expect(rows).toHaveLength(expected(step).length);
        expected(step).forEach(([from, counts], i) => {
          const total = counts.reduce((a, b) => a + b);
          const earned = counts[0]! + counts[1]! + counts[2]!;
          expect(rows[i]!.querySelector("th")!.textContent).toBe(label(from, step));
          expect(rows[i]!.querySelector(".level")!.textContent).toBe(`${earned} / ${total} (${Math.floor((earned / total) * 100)}%)`);
          // 0 件の区分は描かない
          const segments = [...rows[i]!.querySelectorAll<HTMLElement>("[data-segment]")];
          const keys = ["earned-ec", "earned-hc", "earned-exh", "unearned-ec", "unearned-hc", "unearned-exh"];
          expect(segments.map((e) => [e.dataset.segment, Number(e.style.flexGrow)])).toEqual(
            keys.map((k, j) => [k, counts[j]]).filter(([, n]) => n !== 0),
          );
        });
      };
      check(1);
      await userEvent.selectOptions(within(section).getByRole("combobox", { name: "刻み" }), "0.5");
      check(0.5);
      await userEvent.selectOptions(within(section).getByRole("combobox", { name: "刻み" }), "1");
      check(1);
    });

    it("凡例と、件数の表を出す", async () => {
      const { section, expected } = await load();
      const legend = within(section).getByRole("list", { name: "凡例" });
      expect(within(legend).getAllByRole("listitem").map((e) => e.textContent)).toEqual([
        ...Object.values(names).map((n) => `獲得済み ${n}`),
        ...Object.values(names).map((n) => `未獲得 ${n}`),
      ]);
      const rows = rowsOf(within(section).getByRole("table", { name: "ereter 難易度別の件数" }));
      expect(rows.map((r) => [...r.children].map((e) => e.textContent))).toEqual(
        expected(1).map(([from, counts]) => [label(from, 1), ...counts.map(String)]),
      );
    });

    it("棒に触れると、その難易度帯の内訳を出し、離れると消す", async () => {
      const { section, expected } = await load();
      const bar = rowsOf(within(section).getByRole("table", { name: "ereter 難易度別の獲得率" }))[3]!.querySelector(".bar")!;
      expect(within(section).queryByRole("tooltip")).toBeNull();
      fireEvent.pointerEnter(bar);
      const [from, counts] = expected(1)[3]!;
      const tip = within(section).getByRole("tooltip");
      expect(tip.textContent).toContain(label(from, 1));
      expect([...tip.querySelectorAll("b")].map((e) => Number(e.textContent))).toEqual(counts);
      fireEvent.pointerLeave(bar);
      expect(within(section).queryByRole("tooltip")).toBeNull();
    });
  });

  it("非公式難易度別に、クリアランプの割合を積み上げ棒と表で出す", async () => {
    // INFINITAS にある譜面と INFINITAS 専用の譜面に、すべてのランプを順に割り当てる
    const charts = params.charts.filter((c) => !infinitasCharts.ac_only.some((a) => a.chart_id === c.chart_id));
    const csv = new Map<string, Record<string, string>>();
    const byLevel = new Map<number, number[]>();
    const add = (title: string, difficulty: string, level: number | undefined, code: number) => {
      csv.set(title, { ...csv.get(title), [difficulty]: LAMPS[code]! });
      if (level === undefined) return; // 値のない譜面は数えない
      const counts = byLevel.get(level) ?? LAMPS.map(() => 0);
      counts[code]! += 1;
      byLevel.set(level, counts);
    };
    charts.forEach((c, i) => {
      add(aliasOf[c.title] ?? c.title, c.difficulty, unofficialLevels.charts.find((u) => u.chart_id === c.chart_id)?.level, i % 8);
    });
    infinitasCharts.infinitas_only.forEach((e, i) => {
      const found = unofficialLevels.infinitas_only.find((u) => u.title === e.title && u.difficulty === e.difficulty);
      add(e.title, e.difficulty, found?.level, (i + 3) % 8);
    });
    await upload(file(infinitasCsv([...csv].map(([title, slots]) => infinitasRow(title, slots)))));

    const section = await screen.findByRole("region", { name: "非公式難易度別のランプ状況" });
    // 難易度の高い順。ランプは良いものから並べる
    const expected = [...byLevel].sort((a, b) => b[0] - a[0]).map(([level, counts]) => ({ level, counts: counts.toReversed() }));
    expect(expected.map((e) => e.level)).toEqual([12.7, 12.6, 12.5, 12.4, 12.3, 12.2, 12.1, 12, 11.8, 11.6, 11.4]);
    const lamps = LAMPS.toReversed();
    const labels = ["F-COMBO", "EXH-CLEAR", "H-CLEAR", "CLEAR", "E-CLEAR", "A-CLEAR", "FAILED", "NO PLAY"];
    const legend = within(section).getByRole("list", { name: "凡例" });
    expect(within(legend).getAllByRole("listitem").map((e) => e.textContent)).toEqual(labels);

    const rows = rowsOf(within(section).getByRole("table", { name: "非公式難易度別の割合" }));
    expect(rows).toHaveLength(expected.length);
    expected.forEach(({ level, counts }, i) => {
      const total = counts.reduce((a, b) => a + b);
      const cleared = counts.slice(0, 5).reduce((a, b) => a + b); // E-CLEAR 以上
      expect(rows[i]!.querySelector("th")!.textContent).toBe(level.toFixed(1));
      expect(rows[i]!.querySelector(".level")!.textContent).toBe(`${cleared} / ${total} (${Math.floor((cleared / total) * 100)}%)`);
      const segments = [...rows[i]!.querySelectorAll<HTMLElement>("[data-segment]")];
      expect(segments.map((e) => [e.dataset.segment, Number(e.style.flexGrow)])).toEqual(
        lamps.map((lamp, j) => [lamp, counts[j]]).filter(([, n]) => n !== 0),
      );
    });
    const table = rowsOf(within(section).getByRole("table", { name: "非公式難易度別の件数" }));
    expect(table.map((r) => [...r.children].map((e) => e.textContent))).toEqual(
      expected.map(({ level, counts }) => [level.toFixed(1), ...counts.map(String)]),
    );
  });

  it("省略されても読めるよう、すべての一覧の曲名に全文を付ける", async () => {
    const chart = params.charts.find((c) => !infinitasCharts.ac_only.some((a) => a.chart_id === c.chart_id))!;
    await upload(file(csvFromLamps([[chart.chart_id, 5]])));
    await screen.findByRole("region", { name: "譜面の内訳" });
    const cells = [...document.querySelectorAll<HTMLElement>("td.title")];
    // 課題ランプ・会心のランプ・内訳の 4 つの一覧
    expect(new Set(cells.map((e) => e.closest("table")!.getAttribute("aria-label"))).size).toBe(6);
    for (const cell of cells) expect(cell.title).toBe(cell.textContent);
  });

  it("ランプの背景色は互いに違い、文字色とのコントラスト比は 4.5 以上", () => {
    const css = readFileSync("src/ui/style.css", "utf8");
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const backgrounds = LAMPS.map((lamp) => {
      const rule = css.match(new RegExp(`\\.lamp\\[data-lamp="${lamp}"\\] \\{([^}]*)\\}`))?.[1] ?? "";
      const background = rule.match(/background: (#[0-9a-f]{6});/)?.[1];
      const color = rule.match(/[^-]color: (#[0-9a-f]{6});/)?.[1];
      if (!background || !color) throw new Error(`${lamp} の色がない`);
      const [light, dark] = [luminance(background), luminance(color)].sort((a, b) => b - a);
      expect((light! + 0.05) / (dark! + 0.05), lamp).toBeGreaterThanOrEqual(4.5);
      return background;
    });
    expect(new Set(backgrounds).size).toBe(LAMPS.length);
  });
});
