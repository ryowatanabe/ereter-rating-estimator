// INFINITAS 未収録の譜面の一覧 (data/unavailable.json) を、全曲をプレイ済みの INFINITAS 版 CSV から作る。
//
//   npm run generate:unavailable -- <INFINITAS 版のスコアデータ CSV>
//
// CSV に曲がない ☆12 譜面を未収録とみなすため、未プレイの曲がある CSV では使えない。
// 曲名の表記ゆれも未収録に数えてしまうので、結果の差分を確認してからコミットすること。
// CSV には個人のプレイ記録が含まれるため、リポジトリの外に置いて指定する。
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runnerImport } from "vite";

const csvPath = process.argv[2];
if (!csvPath) {
  console.error("使い方: npm run generate:unavailable -- <INFINITAS 版のスコアデータ CSV>");
  process.exit(1);
}

const root = join(import.meta.dirname, "..");
const load = async (path) => (await runnerImport(join(root, path))).module;
const { parseScoreCsv } = await load("src/core/csv/parse.ts");
const { listUnavailableCharts } = await load("src/core/matching/unavailable.ts");
const { params, matchSettings } = await load("src/ui/settings.ts");

const { songs } = parseScoreCsv(readFileSync(csvPath, "utf8"));
const list = listUnavailableCharts(params.charts, songs, matchSettings);
const outPath = join(root, "data/unavailable.json");
writeFileSync(outPath, `${JSON.stringify({ infinitas: list }, null, 2)}\n`);

const byDifficulty = Object.groupBy(list, (e) => e.difficulty);
console.log(`${songs.length} 曲の CSV から、未収録の譜面 ${list.length} 件を ${outPath} に書き出しました`);
for (const [difficulty, entries] of Object.entries(byDifficulty)) console.log(`  ${difficulty}: ${entries.length}`);
