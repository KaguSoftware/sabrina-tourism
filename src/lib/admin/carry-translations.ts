/**
 * Carries the `*_translations` columns from a record's stored child rows onto
 * the rows about to replace them.
 *
 * Child rows are rewritten wholesale on every save, so their ids cannot be used
 * to pair old with new. Rows are matched on their unchanged English source
 * instead, which keeps translations on the right item after a delete, insert or
 * reorder. Each old row is used at most once.
 *
 * When the list length is unchanged, a row with no match takes the translations
 * of the unmatched old row at the same position, so fixing a typo keeps them.
 * Any other unmatched row gets `{}`.
 */
export function carryTranslations<T extends object, F extends string>(
  oldRows: ReadonlyArray<Record<string, unknown>>,
  newRows: ReadonlyArray<T>,
  sourceFields: ReadonlyArray<keyof T & string>,
  translationFields: ReadonlyArray<F>,
): Array<T & Record<F, unknown>> {
  const keyOf = (row: object) =>
    JSON.stringify(sourceFields.map((f) => (row as Record<string, unknown>)[f] ?? ""));
  const oldKeys = oldRows.map(keyOf);
  const newKeys = newRows.map(keyOf);
  const used = new Set<number>();
  const matches: Array<number | undefined> = newRows.map(() => undefined);
  const claim = (newIndex: number, oldIndex: number) => {
    matches[newIndex] = oldIndex;
    used.add(oldIndex);
  };

  // Rows that did not move go first, so duplicates keep their own translations.
  newKeys.forEach((key, i) => {
    if (oldKeys[i] === key) claim(i, i);
  });
  newKeys.forEach((key, i) => {
    if (matches[i] !== undefined) return;
    const j = oldKeys.findIndex((oldKey, index) => oldKey === key && !used.has(index));
    if (j !== -1) claim(i, j);
  });
  if (oldRows.length === newRows.length) {
    matches.forEach((match, i) => {
      if (match === undefined && !used.has(i)) claim(i, i);
    });
  }

  return newRows.map((row, i) => {
    const match = matches[i];
    const old = match === undefined ? undefined : oldRows[match];
    const translations = Object.fromEntries(
      translationFields.map((f) => [f, old?.[f] ?? {}]),
    ) as Record<F, unknown>;
    return { ...row, ...translations };
  });
}
