import { createAdminClient } from "@/lib/supabase/server";
import { fitnessFromForm } from "@/lib/fitness";
import type { AppUser } from "@/lib/auth";
import { emailInjuryLogged } from "@/lib/email/events";

/**
 * Logging and clearing fitness entries, for whoever is allowed.
 *
 * scope: the one club this account may act for, or null for every club
 * (the federation, and the federation's medical officer).
 */
export async function writeFitness(user: AppUser, scope: string | null, fd: FormData): Promise<{ error?: string; note?: string }> {
  const f = fitnessFromForm(fd);
  if (!f.player_id) return { error: "Pick a player." };
  if (!f.status) return { error: "Say whether they are out or doubtful." };
  if (!f.injury_type) return { error: "Say what the injury or problem is." };
  if (f.expected_return && f.occurred_on && f.expected_return < f.occurred_on) {
    return { error: "The expected return is before the injury." };
  }

  const supabase = createAdminClient();
  const { data: player } = await supabase
    .from("players")
    .select("player_id, first_name, last_name, team_id")
    .eq("player_id", f.player_id)
    .maybeSingle();
  if (!player) return { error: "That player no longer exists." };
  if (scope && (player as any).team_id !== scope) return { error: "That player is not at your club." };

  const { error } = await supabase.from("player_fitness").insert({
    ...f,
    team_id: (player as any).team_id ?? null,
    logged_by: user.userId,
    logged_role: user.role,
  });
  if (error) return { error: error.message };
  const name = `${(player as any).first_name ?? ""} ${(player as any).last_name ?? ""}`.trim();
  // A club logging its own player already knows.
  if (user.role !== "club") {
    await emailInjuryLogged({
      teamId: (player as any).team_id ?? null,
      player: name || "A player",
      status: f.status === "out" ? "out" : "doubtful",
      injury: f.injury_type,
      bodyPart: f.body_part,
      expectedReturn: f.expected_return,
      by: user.role === "medic" ? "medic" : "federation",
    });
  }
  return { note: `${name} is now marked ${f.status === "out" ? "out" : "doubtful"}.` };
}

export async function clearFitnessEntry(user: AppUser, scope: string | null, fitnessId: string, fd?: FormData): Promise<{ error?: string; note?: string }> {
  const supabase = createAdminClient();
  const { data: e } = await supabase
    .from("player_fitness")
    .select("fitness_id, player_id, cleared_at, player:player_id(first_name, last_name, team_id)")
    .eq("fitness_id", fitnessId)
    .maybeSingle();
  if (!e) return { error: "That entry no longer exists." };
  const p = Array.isArray((e as any).player) ? (e as any).player[0] : (e as any).player;
  if (scope && p?.team_id !== scope) return { error: "That player is not at your club." };
  if ((e as any).cleared_at) return { note: "Already cleared." };
  const note = ((fd?.get("cleared_note") as string) ?? "").trim() || null;
  const { error } = await supabase
    .from("player_fitness")
    .update({ cleared_at: new Date().toISOString(), cleared_by: user.userId, cleared_note: note })
    .eq("fitness_id", fitnessId);
  if (error) return { error: error.message };
  return { note: `${`${p?.first_name ?? ""} ${p?.last_name ?? ""}`.trim() || "The player"} is cleared to play.` };
}
