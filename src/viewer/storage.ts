/**
 * Reads a `localStorage` entry under `key`, migrating from `legacyKey` once if
 * `key` is absent. Keeps `legacyKey` untouched if writing `key` fails (for
 * example on quota errors), and removes `legacyKey` only after the copy
 * succeeds so clearing `key` later cannot resurrect old data.
 */
export function readMigratedStorage(
  key: string,
  legacyKey: string | undefined,
): string | undefined {
  try {
    const current = localStorage.getItem(key) ?? undefined;
    if (current !== undefined) return current;
    if (legacyKey === undefined || legacyKey === key) return undefined;
    const legacy = localStorage.getItem(legacyKey) ?? undefined;
    if (legacy === undefined) return undefined;
    localStorage.setItem(key, legacy);
    localStorage.removeItem(legacyKey);
    return legacy;
  } catch {
    try {
      const current = localStorage.getItem(key) ?? undefined;
      if (current !== undefined) return current;
      if (legacyKey !== undefined && legacyKey !== key)
        return localStorage.getItem(legacyKey) ?? undefined;
      return undefined;
    } catch {
      return undefined;
    }
  }
}

/**
 * Writes or clears `key` in `localStorage`, and clears `legacyKey` once the
 * new write succeeds (or when clearing) so deleted state never resurrects.
 */
export function writeMigratedStorage(
  key: string,
  legacyKey: string | undefined,
  value: string | undefined,
) {
  if (value === undefined) {
    localStorage.removeItem(key);
    if (legacyKey !== undefined && legacyKey !== key)
      localStorage.removeItem(legacyKey);
    return;
  }
  localStorage.setItem(key, value);
  if (legacyKey !== undefined && legacyKey !== key)
    localStorage.removeItem(legacyKey);
}

/** Maps a `productdoc-<kind>:` key to its legacy `diffmap-<kind>:` key, if any. */
export function legacyStorageKey(key: string) {
  return key.startsWith("productdoc-")
    ? `diffmap-${key.slice("productdoc-".length)}`
    : undefined;
}
