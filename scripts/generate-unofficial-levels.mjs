// 非公式難易度の一覧 (data/unofficial_levels.json) を、スクレイパーのリポジトリにある CSV から作る。
//
//   npm run generate:unofficial-levels
//
// 先にスクレイパーのデータを更新し、main に反映しておくこと。
// 警告や「見つからない譜面」が出たら内容を確認し、必要なら data/unofficial_aliases.json に曲名の対応を追加すること。
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runnerImport } from "vite";

const REPO = "ryowatanabe/iidx-dp-unofficial-difficulty-scraper";
const TABLE = "data/unofficial_difficulty.csv";
const ERETER = "data/ereternet_difficulty.csv";

const root = join(import.meta.dirname, "..");
const load = async (path) => (await runnerImport(join(root, path))).module;
const { buildUnofficialLevels, parseEreterUnofficialCsv, parseUnofficialCsv } = await load("src/core/unofficial/levels.ts");
const { parseRatingParams } = await load("src/core/rating/params.ts");

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) {
    console.error(`取得できませんでした: HTTP ${response.status} ${url}`);
    process.exit(1);
  }
  return response;
}

// 2 つの CSV の時点をそろえるため、非公式難易度の CSV を最後に変更したコミットのものを使う
const [commit] = await (await get(`https://api.github.com/repos/${REPO}/commits?path=${TABLE}&per_page=1`)).json();
const readCsv = async (path) => (await get(`https://raw.githubusercontent.com/${REPO}/${commit.sha}/${path}`)).text();
const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));

const table = parseUnofficialCsv(await readCsv(TABLE));
const infinitasOnly = readJson("data/infinitas_charts.json").infinitas_only;
const result = buildUnofficialLevels({
  charts: parseRatingParams(readJson("data/rating_params.json")).charts,
  infinitasOnly,
  table,
  ereter: parseEreterUnofficialCsv(await readCsv(ERETER)),
  aliases: readJson("data/unofficial_aliases.json"),
});

const outPath = join(root, "data/unofficial_levels.json");
const output = {
  source: "https://zasa.sakura.ne.jp/dp/rank.php",
  source_commit: `https://github.com/${REPO}/commit/${commit.sha}`,
  data_snapshot: commit.commit.committer.date.slice(0, 10).replaceAll("-", ""),
  charts: result.charts,
  infinitas_only: result.infinitasOnly,
};
writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`);

console.log(`非公式難易度表の ${table.length} 譜面 (${output.data_snapshot} 時点) から書き出しました: ${outPath}`);
console.log(`  譜面表: ${result.charts.length} 譜面`);
console.log(`  INFINITAS 専用: ${result.infinitasOnly.length} / ${infinitasOnly.length} 譜面`);
console.log(`見つからない譜面 (${result.unmatched.length}):`);
for (const { title, difficulty } of result.unmatched) console.log(`  ${title} [${difficulty}]`);
for (const warning of result.warnings) console.warn(`警告: ${warning}`);
