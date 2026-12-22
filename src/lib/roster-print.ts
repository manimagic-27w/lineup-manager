/** The printable roster: who is listed, in what order, and how many columns fill the page. */

export type PrintablePlayer = { id: string; name: string; number: string | null; position: string | null };

/** Jersey number first (1, 2, 10...), players without a number last, ties by name. */
export function sortForPrint<T extends { name: string; number: string | null }>(players: T[]): T[] {
  const n = (p: T) => {
    const v = Number.parseInt(p.number ?? "", 10);
    return Number.isNaN(v) ? Number.POSITIVE_INFINITY : v;
  };
  return [...players].sort((a, b) => {
    const diff = n(a) - n(b);
    if (diff !== 0 && Number.isFinite(diff)) return diff;
    if (n(a) !== n(b)) return n(a) === Number.POSITIVE_INFINITY ? 1 : -1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * One column up to 12 players (so each name is as big as it can be), two columns up to 24, three
 * beyond that. Rows are spread evenly down the page, filling column by column.
 */
export function printLayout(count: number): { columns: number; rows: number } {
  if (count <= 0) return { columns: 1, rows: 1 };
  const columns = count <= 12 ? 1 : count <= 24 ? 2 : 3;
  return { columns, rows: Math.ceil(count / columns) };
}
