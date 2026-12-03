type Keys = { has: (key: string) => boolean };

/**
 * The row now in the place of `from`, which left a list whose keys were `before`, in order: the next
 * one still there (`after`), else the one before it. None when the list has nothing left.
 */
export function rowInPlace(before: string[], after: Keys, from: string): string | undefined {
  const at = before.indexOf(from);
  if (at < 0) return undefined;
  return before.slice(at + 1).find((k) => after.has(k)) ?? before.slice(0, at).reverse().find((k) => after.has(k));
}
