import { getLeagueTables } from "@/lib/leagueTable";

type Client = Parameters<typeof getLeagueTables>[0];
type Side = { team_id: string; name: string; logo: string | null };
export type Comp = { competition_id: string; name: string; season: string | null; division?: string | null };
export type Honour = { comp: Comp; champion: Side; runnerUp: Side | null; how: string; played: number };

/**
 * Each competition's champion and runner-up, from what was recorded: whoever
 * won the final if there was one, otherwise the top of the table.
 */
export async function getHonours(supabase: Client, comps: Comp[]): Promise<Honour[]> {
  if (!comps.length) return [];
  const { rows, playoffs } = await getLeagueTables(supabase, comps.map((c) => c.competition_id));
  const out: Honour[] = [];
  for (const c of comps) {
    const table = rows.filter((r) => r.competition_id === c.competition_id);
    const final = playoffs
      .filter((p) => p.competition_id === c.competition_id && /final/i.test(p.round ?? "") && !/semi|quarter/i.test(p.round ?? ""))
      .find((p) => p.home_score != null && p.away_score != null && p.home_score !== p.away_score);
    const played = table.reduce((n, r) => n + r.played, 0) / 2;
    if (final && final.home && final.away) {
      const homeWon = (final.home_score ?? 0) > (final.away_score ?? 0);
      const w = homeWon ? final.home : final.away;
      const l = homeWon ? final.away : final.home;
      out.push({
        comp: c,
        champion: { team_id: w.team_id, name: w.name, logo: w.logo_url },
        runnerUp: { team_id: l.team_id, name: l.name, logo: l.logo_url },
        how: `Won the final ${Math.max(final.home_score!, final.away_score!)}–${Math.min(final.home_score!, final.away_score!)}`,
        played,
      });
    } else if (table.length && table[0].played > 0) {
      out.push({
        comp: c,
        champion: { team_id: table[0].team_id, name: table[0].team_name, logo: table[0].logo_url },
        runnerUp: table[1] ? { team_id: table[1].team_id, name: table[1].team_name, logo: table[1].logo_url } : null,
        how: `Top of the table, ${table[0].league_points} points from ${table[0].played}`,
        played,
      });
    }
  }
  return out;
}
