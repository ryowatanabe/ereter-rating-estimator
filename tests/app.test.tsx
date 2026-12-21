// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import aliases from "../data/aliases.json";
import { LAMPS } from "../src/core/types";
import { App } from "../src/ui/App";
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

beforeEach(() => {
  render(<App />);
});
afterEach(cleanup);

describe("画面", () => {
  it("CSV を選ぶと、参照実装と同じ推定値・誤差・譜面数を表示する", async () => {
    const { lamps, expected } = vector(/θ=7\.0, 譜面の 100%/);
    await upload(file(csvFromLamps(lamps)));
    const result = await screen.findByRole("region", { name: "推定結果" });
    expect(within(result).getByText(expected.rating.toFixed(2))).toBeTruthy();
    expect(expected.abs_error_p90).toBe(0.145);
    expect(result.textContent).toContain("±0.15 程度"); // 誤差を小さく見せないよう切り上げる
    expect(result.textContent).toContain(`${expected.n_played} 譜面`);
    expect(screen.queryByRole("list", { name: "注意" })).toBeNull();
  });

  it("ドラッグ&ドロップでも読み込める", async () => {
    const { lamps, expected } = vector(/θ=4\.0/);
    fireEvent.drop(screen.getByRole("main"), { dataTransfer: { files: [file(csvFromLamps(lamps))] } });
    expect(await screen.findByText(expected.rating.toFixed(2))).toBeTruthy();
  });

  it("下限より弱い入力では「0.5 以下」とし、± を表示しない", async () => {
    await upload(file(csvFromLamps(vector(/θ=-3\.0/).lamps)));
    const result = await screen.findByRole("region", { name: "推定結果" });
    expect(result.textContent).toContain("0.5 以下");
    expect(result.textContent).not.toContain("±");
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

  it("CSV にない譜面を一覧に出し、内訳の合計が譜面表と一致する", async () => {
    const [a, b] = params.charts;
    await upload(file(csvFromLamps([[a!.chart_id, 4]])));
    const breakdown = await screen.findByRole("region", { name: "譜面の内訳" });
    const missing = within(breakdown).getByRole("list", { name: "CSV にない譜面" });
    expect(missing.textContent).toContain(b!.title);
    const counts = within(breakdown).getAllByRole("definition").map((e) => parseInt(e.textContent!, 10));
    expect(counts.reduce((x, y) => x + y, 0)).toBe(params.charts.length);
    expect(counts[0]).toBe(1);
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
