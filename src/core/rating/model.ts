import type { Model } from "./params";

/** 決定木の集合による予測。葉の値には学習率が掛け済み。 */
export function predict(model: Model, x: readonly number[]): number {
  if (x.length !== model.n_features) {
    throw new Error(`特徴量の数が合いません: ${x.length} (期待値 ${model.n_features})`);
  }
  let sum = model.baseline;
  for (const tree of model.trees) {
    let node = 0;
    while (!tree.is_leaf[node]) {
      const v = x[tree.feature[node]!]!;
      const goLeft = Number.isNaN(v) ? tree.missing_left[node]! : v <= tree.threshold[node]!;
      node = goLeft ? tree.left[node]! : tree.right[node]!;
    }
    sum += tree.value[node]!;
  }
  return sum;
}
