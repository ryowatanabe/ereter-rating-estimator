// AC 専用・INFINITAS 専用の譜面の一覧 (data/infinitas_charts.json) を、INFINITAS の全譜面を管理する
// スプレッドシートから作る。
//
//   npm run generate:infinitas-charts            シートを URL から取得する
//   npm run generate:infinitas-charts -- <CSV>   シートを CSV で保存したファイルを使う
//
// シートには個人のプレイ記録も含まれるが、書き出すのは曲名と譜面種別だけ。
// 警告が出たら内容を確認し、必要なら data/sheet_aliases.json に曲名の対応を追加すること。
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runnerImport } from "vite";

const SHEET_ID = "1kEu06IjLlYAhOYndpmQggaibqFtBRIiG8bI1UAl-BNU";
const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=0`;

const root = join(import.meta.dirname, "..");
const load = async (path) => (await runnerImport(join(root, path))).module;
const { parseSheetCsv, buildInfinitasCharts } = await load("src/core/infinitas/sheet.ts");
const { parseRatingParams } = await load("src/core/rating/params.ts");

const input = process.argv[2];
let text;
if (input) {
  text = readFileSync(input, "utf8");
} else {
  const response = await fetch(SHEET_URL);
  if (!response.ok) {
    console.error(`スプレッドシートを取得できませんでした: HTTP ${response.status}`);
    process.exit(1);
  }
  text = await response.text();
}

const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
const params = parseRatingParams(readJson("data/rating_params.json"));
const sheet = parseSheetCsv(text);
const result = buildInfinitasCharts(params.charts, sheet, readJson("data/sheet_aliases.json"));

const outPath = join(root, "data/infinitas_charts.json");
const output = {
  source: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/`,
  data_snapshot: params.data_snapshot,
  ac_only: result.acOnly,
  infinitas_only: result.infinitasOnly,
};
writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`);

console.log(`シートの ${sheet.length} 譜面 (☆12 は ${sheet.filter((s) => s.level === 12).length}) から書き出しました: ${outPath}`);
console.log(`  AC 専用: ${result.acOnly.length} 譜面`);
console.log(`  INFINITAS 専用の ☆12: ${result.infinitasOnly.length} 譜面`);
for (const warning of result.warnings) console.warn(`警告: ${warning}`);
