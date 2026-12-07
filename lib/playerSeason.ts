import { createAdminClient } from "@/lib/supabase/server";
import { rateMatch, type Rating } from "@/lib/matchRating";
import { EVENT_POINTS, normaliseType } from "@/lib/matchStats";

/**
 * One player's matches, each with its rating and the working behind it,
 * and the totals for a season. Feeds the player portal's rating breakdown
 * and season card.
 *
 * The rating is the same one /live shows: worked out from the player's
 * events, and a rating somebody entered by hand wins.
 */
export type PlayerMatch = {
  fixtureId: string;
  date: string | null;
  season: string | null;
  competition: string | null;
  opponent: string;
  home: boolean;
  ourScore: number | null;
  theirScore: number | null;
  rating: number | null;
  manual: boolean;
  confidence: Rating["confidence"];
  reasons: Rating["reasons"];
  points: number;
  tries: number;
  conversions: number;
  /** The club the player turned out for in this match. */
  teamId: string | null;
  competitionId: string | null;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

export async function getPlayerMatches(playerId: string): Promise<{ matches: PlayerMatch[]; seasons: string[] }> {
  const supabase = createAdminClient();
  const [{ data: player }, { data: events }, { data: lineups }, { data: stored }] = await Promise.all([
    supabase.from("players").select("position").eq("player_id", playerId).maybeSingle(),
    supabase.from("match_events").select("fixture_id, team_id, event_type").eq("player_id", playerId),
    supabase.from("match_lineups").select("fixture_id, team_id").eq("player_id", playerId),
    supabase.from("match_player_ratings").select("fixture_id, rating").eq("player_id", playerId),
  ]);

  const teamIn = new Map<string, string | null>();
  for (const l of (lineups ?? []) as any[]) teamIn.set(l.fixture_id, l.team_id);
  const byFixture = new Map<string, any[]>();
  for (const e of (events ?? []) as any[]) {
    if (!e.fixture_id) continue;
    if (!teamIn.has(e.fixture_id)) teamIn.set(e.fixture_id, e.team_id);
    const list = byFixture.get(e.fixture_id) ?? [];
    list.push(e);
    byFixture.set(e.fixture_id, list);
  }
  const ids = Array.from(teamIn.keys());
  if (!ids.length) return { matches: [], seasons: [] };

  const { data: fixtures } = await supabase
    .from("fixtures")
    .select("fixture_id, competition_id, scheduled_date, home_team_id, away_team_id, home:home_team_id(name), away:away_team_id(name), competition:competition_id(name, season, division), result:match_results(home_score, away_score)")
    .in("fixture_id", ids);
  const manual = new Map(((stored ?? []) as any[]).map((r) => [r.fixture_id, Number(r.rating)]));

  const matches: PlayerMatch[] = ((fixtures ?? []) as any[]).map((f) => {
    const ev = byFixture.get(f.fixture_id) ?? [];
    const r = rateMatch(ev, (player as any)?.position);
    const team = teamIn.get(f.fixture_id);
    const home = team ? team === f.home_team_id : true;
    const res = one<any>(f.result);
    const comp = one<any>(f.competition);
    const hand = manual.get(f.fixture_id);
    let points = 0;
    let tries = 0;
    let conversions = 0;
    for (const e of ev) {
      const t = normaliseType(e.event_type);
      points += EVENT_POINTS[t] ?? 0;
      if (t === "try") tries++;
      if (t === "conversion") conversions++;
    }
    return {
      fixtureId: f.fixture_id,
      date: f.scheduled_date ?? null,
      season: comp?.season ?? (f.scheduled_date ? String(f.scheduled_date).slice(0, 4) : null),
      competition: comp?.name ?? null,
      opponent: (home ? one<any>(f.away)?.name : one<any>(f.home)?.name) ?? "—",
      home,
      ourScore: res ? (home ? res.home_score : res.away_score) : null,
      theirScore: res ? (home ? res.away_score : res.home_score) : null,
      rating: hand != null && Number.isFinite(hand) ? hand : r.confidence === "none" ? null : r.rating,
      manual: hand != null && Number.isFinite(hand),
      confidence: r.confidence,
      reasons: r.reasons,
      points,
      tries,
      conversions,
      teamId: team ?? null,
      competitionId: f.competition_id ?? null,
    };
  });
  matches.sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
  const seasons = Array.from(new Set(matches.map((m) => m.season).filter(Boolean) as string[])).sort().reverse();
  return { matches, seasons };
}

/** Totals for one season, or every season when season is null. */
export function seasonTotals(matches: PlayerMatch[], season: string | null) {
  const list = season ? matches.filter((m) => m.season === season) : matches;
  const rated = list.filter((m) => m.rating != null).map((m) => m.rating as number);
  const best = list.filter((m) => m.rating != null).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))[0] ?? null;
  return {
    appearances: list.length,
    tries: list.reduce((n, m) => n + m.tries, 0),
    conversions: list.reduce((n, m) => n + m.conversions, 0),
    points: list.reduce((n, m) => n + m.points, 0),
    wins: list.filter((m) => m.ourScore != null && m.theirScore != null && m.ourScore > m.theirScore).length,
    avgRating: rated.length ? Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10 : null,
    best,
  };
}
