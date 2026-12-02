/**
 * Dates « réelles » uniquement : refuse le 31/11, le 30/02, le 29/02 d'une année non bissextile…
 * (JavaScript, lui, transforme silencieusement le 31/11 en 1er décembre.)
 * Accepte « AAAA-MM-JJ » et les dates ISO complètes (« 2026-11-30T10:00:00.000Z »).
 */
const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function isRealDate(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const m = value.trim().match(ISO);
  if (!m) return false;
  const [, y, mo, d, h = '0', mi = '0', s = '0'] = m;
  const year = +y, month = +mo, day = +d;
  if (month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return false;
  return +h <= 23 && +mi <= 59 && +s <= 59;
}

/** Message lisible pour une date impossible, ex. « Date invalide : le 31/11/2026 n'existe pas ». */
export function invalidDateMessage(value: unknown, label = 'Date'): string {
  const m = typeof value === 'string' ? value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  return m ? `${label} invalide : le ${m[3]}/${m[2]}/${m[1]} n'existe pas` : `${label} invalide`;
}

/**
 * Convertit une date en Date en refusant les dates impossibles.
 * Renvoie undefined si la valeur est absente, lève une Error (message lisible) si elle est impossible.
 */
export function parseStrictDate(value: unknown, label = 'Date'): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (!isRealDate(value)) throw new Error(invalidDateMessage(value, label));
  return new Date(String(value));
}
