import { createAdminClient } from "@/lib/supabase/server";
import { FITNESS_FIELDS, type FitnessEntry } from "@/lib/fitness";

/**
 * What a fitness screen shows: the players it may log for, their open
 * entries, and the last few cleared. scope is one club, or null for all.
 */
export async function loadFitnessBoard(scope: string | null) {
  const supabase = createAdminClient();

  let pq = supabase
    .from("players")
    .select("player_id, first_name, last_name, team_id, team:team_id(name)")
    .not("team_id", "is", null)
    .neq("playing_status", "inactive")
    .order("last_name")
    .limit(2000);
  if (scope) pq = pq.eq("team_id", scope);

  let oq = supabase.from("player_fitness").select(FITNESS_FIELDS).is("cleared_at", null).order("logged_at", { ascending: false });
  let rq = supabase
    .from("player_fitness")
    .select(FITNESS_FIELDS + ", cleared_note")
    .not("cleared_at", "is", null)
    .order("cleared_at", { ascending: false })
    .limit(10);
  if (scope) { oq = oq.eq("team_id", scope); rq = rq.eq("team_id", scope); }

  const [{ data: players }, { data: open }, { data: recent }, { data: teams }] = await Promise.all([
    pq, oq, rq, supabase.from("teams").select("team_id, name"),
  ]);

  const teamOf = Object.fromEntries(((teams ?? []) as any[]).map((t) => [t.team_id, t.name]));
  const names = new Map<string, string>();
  for (const p of (players ?? []) as any[]) names.set(p.player_id, `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim());

  // Names for entries whose player has since left the list (moved, inactive).
  const missing = [...(open ?? []), ...(recent ?? [])].map((e: any) => e.player_id).filter((id) => !names.has(id));
  if (missing.length) {
    const { data: more } = await supabase.from("players").select("player_id, first_name, last_name").in("player_id", missing);
    for (const p of (more ?? []) as any[]) names.set(p.player_id, `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim());
  }
  const named = (rows: any[] | null) => ((rows ?? []) as any[]).map((e) => ({ ...e, player_name: names.get(e.player_id) ?? "A player" }));

  return {
    players: ((players ?? []) as any[]).map((p) => ({
      player_id: p.player_id,
      name: `${p.last_name ?? ""}, ${p.first_name ?? ""}`.replace(/^, |, $/g, ""),
      team: (Array.isArray(p.team) ? p.team[0] : p.team)?.name ?? null,
    })),
    open: named(open) as (FitnessEntry & { player_name: string })[],
    recent: named(recent) as (FitnessEntry & { player_name: string; cleared_note?: string | null })[],
    teamOf,
  };
}
