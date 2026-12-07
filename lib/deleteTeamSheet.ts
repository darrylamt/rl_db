import { createAdminClient } from "@/lib/supabase/server";

/**
 * Deletes a team sheet for a match that is already in the past.
 *
 * The sheet itself goes. The names on it go too, but only if the match was
 * never played: once a match has a score or recorded events, its line-up is
 * the record of who played (appearances, ratings, stats), so it stays.
 */
export async function deleteOldTeamSheet(
  fixtureId: string,
  teamId: string
): Promise<{ error: string } | { note: string }> {
  const supabase = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: fixture }, { data: result }, { count: events }] = await Promise.all([
    supabase.from("fixtures").select("scheduled_date, status").eq("fixture_id", fixtureId).maybeSingle(),
    supabase.from("match_results").select("home_score, away_score").eq("fixture_id", fixtureId).maybeSingle(),
    supabase.from("match_events").select("event_id", { count: "exact", head: true }).eq("fixture_id", fixtureId),
  ]);
  if (!fixture) return { error: "That fixture no longer exists." };
  if (!fixture.scheduled_date || fixture.scheduled_date >= today) {
    return { error: "Only sheets for matches already in the past can be deleted." };
  }

  const played = !!result || (events ?? 0) > 0 || fixture.status === "completed";

  const { error } = await supabase.from("team_sheets").delete().eq("fixture_id", fixtureId).eq("team_id", teamId);
  if (error) return { error: error.message };

  if (!played) {
    const { error: lErr } = await supabase.from("match_lineups").delete().eq("fixture_id", fixtureId).eq("team_id", teamId);
    if (lErr) return { error: lErr.message };
    return { note: "Old team sheet deleted." };
  }
  return { note: "Old team sheet deleted. The match was played, so its line-up stays on the match record." };
}
