import Constants from 'expo-constants';

export const APP_VERSION: string =
  Constants.expoConfig?.version ?? '1.0.0';

/**
 * Compara duas versões no formato semver (ex: "1.0.0" vs "1.1.0").
 * Retorna true se `current` for menor (mais antiga) que `required`.
 */
export function isVersionOutdated(current: string, required: string): boolean {
  const parse = (v: string) =>
    v
      .replace(/[^0-9.]/g, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);

  const cur = parse(current);
  const req = parse(required);
  const maxLen = Math.max(cur.length, req.length);

  for (let i = 0; i < maxLen; i++) {
    const a = cur[i] ?? 0;
    const b = req[i] ?? 0;
    if (a < b) return true;
    if (a > b) return false;
  }

  return false;
}
