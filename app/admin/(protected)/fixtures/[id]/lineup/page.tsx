import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { LineupEditor } from "./LineupEditor";
import { inDivision } from "@/lib/positions";
import { addToLineup, removeFromLineup } from "./actions";

export default async function LineupPage({ params }: { params: { id: string } }) {
  const supabase = createAdminClient();

  const [{ data: fixture }, { data: lineup }] = await Promise.all([
    supabase
      .from("fixtures")
      .select(
        "fixture_id, scheduled_date, home:home_team_id(team_id, name), away:away_team_id(team_id, name), competition:competition_id(name, division)"
      )
      .eq("fixture_id", params.id)
      .maybeSingle(),
    supabase
      .from("match_lineups")
      .select(
        "lineup_id, jersey_number, position, is_starter, player:player_id(player_id, first_name, last_name), team:team_id(team_id, name)"
      )
      .eq("fixture_id", params.id)
      .order("is_starter", { ascending: false })
      .order("jersey_number", { ascending: true }),
  ]);

  if (!fixture) notFound();

  const f: any = fixture;
  const homeTeam = Array.isArray(f.home) ? f.home[0] : f.home;
  const awayTeam = Array.isArray(f.away) ? f.away[0] : f.away;

  // Active players of both clubs, only of this competition's grade: a club
  // fields men, women and youth from one team row, so without this a women's
  // match offered every man at the club.
  const division = (Array.isArray(f.competition) ? f.competition[0] : f.competition)?.division;
  const squad = (teamId: string) =>
    supabase
      .from("players")
      .select("player_id, first_name, last_name, jersey_number, position, category, gender")
      .eq("team_id", teamId)
      .eq("playing_status", "active")
      .order("last_name");
  const [{ data: home }, { data: away }] = await Promise.all([squad(homeTeam.team_id), squad(awayTeam.team_id)]);
  const ofGrade = (rows: any[] | null) => (rows ?? []).filter((p) => inDivision(p.category, division, p.gender));
  const homePlayers = ofGrade(home);
  const awayPlayers = ofGrade(away);

  return (
    <LineupEditor
      fixtureId={params.id}
      fixture={f}
      homeTeam={homeTeam}
      awayTeam={awayTeam}
      lineup={lineup ?? []}
      homePlayers={homePlayers}
      awayPlayers={awayPlayers}
      addToLineup={addToLineup}
      removeFromLineup={removeFromLineup}
    />
  );
}