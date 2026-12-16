import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { ResultTabs } from "./ResultTabs";
import { MatchSheets } from "@/components/admin/MatchSheets";
import { listMatchDocuments } from "@/lib/matchDocuments";
import { getAppUser } from "@/lib/auth";
import { inDivision } from "@/lib/positions";
import { upsertResult, addEvent, deleteEvent, saveRatings, deleteRating, swapHomeAway } from "../actions";

export default async function EditResultPage({ params }: { params: { id: string } }) {
  const supabase = createAdminClient();

  const [
    { data: fixture },
    { data: result },
    { data: events },
    { data: lineup },
    { data: ratings },
  ] = await Promise.all([
    supabase
      .from("fixtures")
      .select(
        "fixture_id, scheduled_date, home:home_team_id(team_id, name), away:away_team_id(team_id, name), competition:competition_id(name, type, division)"
      )
      .eq("fixture_id", params.id)
      .maybeSingle(),
    supabase.from("match_results").select("*").eq("fixture_id", params.id).maybeSingle(),
    supabase
      .from("match_events")
      .select(
        "event_id, event_type, minute, half, notes, player:player_id(player_id, first_name, last_name), team:team_id(team_id, name)"
      )
      .eq("fixture_id", params.id)
      .order("half", { ascending: true })
      .order("minute", { ascending: true }),
    supabase
      .from("match_lineups")
      .select(
        "lineup_id, jersey_number, position, is_starter, player:player_id(player_id, first_name, last_name), team:team_id(team_id, name)"
      )
      .eq("fixture_id", params.id)
      .order("is_starter", { ascending: false })
      .order("jersey_number", { ascending: true }),
    supabase
      .from("match_player_ratings")
      .select("rating_id, player_id, team_id, rating, notes")
      .eq("fixture_id", params.id),
  ]);

  if (!fixture) notFound();

  const f: any = fixture;
  const homeTeamId: string = f.home?.team_id;
  const awayTeamId: string = f.away?.team_id;

  // Only this competition's grade (men, women, youth boys, youth girls).
  const division = (Array.isArray(f.competition) ? f.competition[0] : f.competition)?.division;
  const squad = (teamId: string) =>
    supabase
      .from("players")
      .select("player_id, first_name, last_name, jersey_number, position, category, gender")
      .eq("team_id", teamId)
      .eq("playing_status", "active")
      .order("last_name");
  const [{ data: home }, { data: away }] = await Promise.all([squad(homeTeamId), squad(awayTeamId)]);
  // Anyone named in this match's line-up stays pickable whatever their grade
  // is today: a 2023 youth player may be a senior now.
  const named = (teamId: string) =>
    ((lineup ?? []) as any[])
      .filter((l) => (Array.isArray(l.team) ? l.team[0] : l.team)?.team_id === teamId)
      .map((l) => (Array.isArray(l.player) ? l.player[0] : l.player))
      .filter(Boolean);
  const pickable = (rows: any[] | null, teamId: string) => {
    const out = new Map<string, any>();
    for (const p of named(teamId)) out.set(p.player_id, p);
    for (const p of rows ?? []) if (!out.has(p.player_id) && inDivision(p.category, division, p.gender)) out.set(p.player_id, p);
    return Array.from(out.values()).sort((x, y) => String(x.last_name ?? "").localeCompare(String(y.last_name ?? "")));
  };
  const homePlayers = pickable(home, homeTeamId);
  const awayPlayers = pickable(away, awayTeamId);

  const [sheets, me] = await Promise.all([listMatchDocuments(params.id), getAppUser()]);

  const boundUpsert     = upsertResult.bind(null, params.id);
  const boundAddEvent   = addEvent.bind(null, params.id);
  const boundSaveRatings = saveRatings.bind(null, params.id);
  const boundSwap        = swapHomeAway.bind(null, params.id);

  return (
    <>
    <MatchSheets
      fixtureId={params.id}
      documents={sheets.documents}
      ready={sheets.ready}
      canRemove={me?.role === "federation"}
    />
    <ResultTabs
      fixtureId={params.id}
      fixture={f}
      result={result}
      events={events ?? []}
      lineup={lineup ?? []}
      ratings={ratings ?? []}
      homePlayers={homePlayers ?? []}
      awayPlayers={awayPlayers ?? []}
      upsertResult={boundUpsert}
      addEvent={boundAddEvent}
      deleteEvent={deleteEvent}
      saveRatings={boundSaveRatings}
      deleteRating={deleteRating}
      swapHomeAway={boundSwap}
    />
    </>
  );
}
