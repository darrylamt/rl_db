/**
 * Word-by-word search for the admin lists.
 *
 * The old searches matched the whole phrase against one column at a time, so
 * "Bolfrey Abbam" found nobody: neither the first nor the last name contains
 * both words. Here every word must match at least one of the columns (or one
 * of the extra clauses a page adds, such as "plays for a club whose name
 * matches"), in any order.
 */

/** The words of a search, made safe to put inside a PostgREST filter. */
export function searchTerms(q: string | null | undefined): string[] {
  return String(q ?? "")
    .replace(/[%,()*\\"':]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean)
    .slice(0, 8);
}

/**
 * Chain one `.or()` per word onto a Supabase query: chained groups are ANDed,
 * so every word has to be found somewhere.
 *
 * `extra(word)` may return more clauses for that word, already in PostgREST
 * form (e.g. `team_id.in.(…)`), for matches that live in another table.
 */
export function whereWords<Q extends { or: (filters: string) => Q }>(
  query: Q,
  q: string | null | undefined,
  columns: string[],
  extra?: (word: string) => string[]
): Q {
  for (const w of searchTerms(q)) {
    const parts = [
      ...columns.map((c) => `${c}.ilike.%${w}%`),
      ...(extra ? extra(w) : []),
    ];
    query = query.or(parts.join(","));
  }
  return query;
}

/** For lists already in memory: does every word appear in the text? */
export function matchesWords(text: string, q: string | null | undefined): boolean {
  const hay = text.toLowerCase().replace(/['’]/g, "");
  return searchTerms(q).every((w) =>
    hay.includes(w.toLowerCase().replace(/['’]/g, ""))
  );
}
