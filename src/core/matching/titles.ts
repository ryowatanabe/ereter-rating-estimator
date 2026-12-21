/**
 * 曲名で候補を探す関数を作る。照合の順序 (docs/design.md 5.2):
 *   1. 別名表 (検索する曲名 → 候補の曲名) にあれば、その曲名で完全一致
 *   2. 完全一致
 *   3. 正規化 (NFKC・空白の統一・小文字化) して一致。候補が 1 つに決まるときだけ
 *
 * 大文字・小文字だけが違う別の曲があるため、queries のどれかに 1 か 2 で対応が決まった候補は、
 * 3 の候補から外す。
 */
export function createTitleFinder<T>(
  candidates: readonly T[],
  titleOf: (candidate: T) => string,
  queries: readonly string[],
  aliases: Readonly<Record<string, string>>,
): (title: string) => T | undefined {
  const byTitle = new Map(candidates.map((c) => [titleOf(c), c]));
  const findExact = (title: string) => {
    const alias = Object.hasOwn(aliases, title) ? aliases[title] : undefined;
    return (alias === undefined ? undefined : byTitle.get(alias)) ?? byTitle.get(title);
  };

  const taken = new Set(queries.map(findExact));
  const byNormalized = Map.groupBy(
    candidates.filter((c) => !taken.has(c)),
    (c) => normalizeTitle(titleOf(c)),
  );
  return (title) => {
    const exact = findExact(title);
    if (exact) return exact;
    const found = byNormalized.get(normalizeTitle(title)) ?? [];
    return found.length === 1 ? found[0] : undefined;
  };
}

export function normalizeTitle(title: string): string {
  return title.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}
