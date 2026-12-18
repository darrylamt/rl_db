/**
 * The admin fixtures and results search box.
 *
 * Every word typed has to be found somewhere on the match: either team's
 * name, or the competition (its name, season and grade). So "panthers 13s"
 * finds Accra Panthers in a 13s competition, and "women 2024" finds the
 * women's competitions of 2024.
 *
 * Words are matched against the start of words, ignoring apostrophes and
 * punctuation: "mens", "men's" and "men" all find Men's 13s Championship,
 * and "men" does not also find Women's.
 */

const GRADE_WORDS: Record<string, string> = {
  men: "men senior",
  women: "women ladies senior",
  youth_boys: "youth boys",
  youth_girls: "youth girls",
};

export function normalise(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function searchWords(q: string): string[] {
  return normalise(q).split(" ").filter(Boolean);
}

function hits(haystack: string, word: string): boolean {
  return haystack.split(" ").some((t) => t.startsWith(word));
}

type Team = { team_id: string; name: string | null };
type Comp = {
  competition_id: string;
  name: string | null;
  season?: string | null;
  division?: string | null;
};

/**
 * One PostgREST `.or()` group per word, to be chained onto a fixtures query
 * (chained groups are ANDed). Null when some word matches nothing at all,
 * which means no fixture can match.
 */
export function fixtureSearchGroups(
  q: string,
  teams: Team[],
  comps: Comp[]
): string[] | null {
  const teamText = teams.map((t) => ({ id: t.team_id, text: normalise(t.name) }));
  const compText = comps.map((c) => ({
    id: c.competition_id,
    text: normalise(
      `${c.name ?? ""} ${c.season ?? ""} ${GRADE_WORDS[String(c.division ?? "")] ?? ""}`
    ),
  }));

  const groups: string[] = [];
  for (const w of searchWords(q)) {
    const t = teamText.filter((x) => hits(x.text, w)).map((x) => x.id);
    const c = compText.filter((x) => hits(x.text, w)).map((x) => x.id);
    if (!t.length && !c.length) return null;
    const parts = [
      ...(t.length ? [`home_team_id.in.(${t.join(",")})`, `away_team_id.in.(${t.join(",")})`] : []),
      ...(c.length ? [`competition_id.in.(${c.join(",")})`] : []),
    ];
    groups.push(parts.join(","));
  }
  return groups;
}
