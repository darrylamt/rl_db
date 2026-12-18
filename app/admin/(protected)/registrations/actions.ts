"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireFederation } from "@/lib/auth";
import { isGrade } from "@/lib/grades";

const PAGE = "/admin/registrations";

/** Back to the page with the filters it was on, and what happened. */
function back(fd: FormData, outcome: { note: string } | { error: string }): never {
  const params = new URLSearchParams();
  for (const k of ["year", "club", "grade", "q"]) {
    const v = String(fd.get(`f_${k}`) ?? "");
    if (v) params.set(k, v);
  }
  for (const [k, v] of Object.entries(outcome)) params.set(k, v);
  revalidatePath(PAGE);
  revalidatePath("/admin/players");
  redirect(`${PAGE}?${params}`);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Only players the federation has approved can be registered. */
async function registerable(ids: string[]) {
  if (!ids.length) return [];
  const { data } = await createAdminClient()
    .from("players")
    .select("player_id, team_id, approval_status")
    .in("player_id", ids);
  return ((data ?? []) as any[]).filter((p) => (p.approval_status ?? "approved") === "approved");
}

async function writeRegistrations(
  fd: FormData,
  players: { player_id: string; team_id: string | null }[],
  season_year: number,
  override: string | null,
  notes: string | null
) {
  const supabase = createAdminClient();
  const rows = players.map((p) => ({
    player_id: p.player_id,
    // "The player's own team" means their club, not none: a registration
    // with no club sat under "Unassigned".
    team_id: override || p.team_id,
    season_year,
    ...(notes ? { notes } : {}),
  }));
  const { error } = await supabase.from("player_registrations").upsert(rows, { onConflict: "player_id,season_year" });
  if (error) back(fd, { error: error.message });

  // Registered for the season and able to be named in a line-up.
  let activated = "";
  if (fd.get("activate") === "on") {
    const { error: e } = await supabase
      .from("players")
      .update({ playing_status: "active" })
      .in("player_id", players.map((p) => p.player_id))
      .neq("playing_status", "suspended");
    activated = e ? ` They were not marked active: ${e.message}` : " and marked active";
  }
  return activated;
}

/** Registers one or more ticked players. */
export async function registerPlayers(fd: FormData) {
  await requireFederation();
  const season_year = parseInt(String(fd.get("season_year") ?? ""), 10);
  const ids = fd.getAll("player_id").map(String).filter(Boolean);
  if (!season_year) back(fd, { error: "Pick a season." });
  if (!ids.length) back(fd, { error: "Tick at least one player." });

  const players = await registerable(ids);
  if (!players.length) back(fd, { error: "None of those players are approved yet." });
  const override = String(fd.get("team_id") ?? "") || null;
  const notes = String(fd.get("notes") ?? "").trim() || null;
  const activated = await writeRegistrations(fd, players, season_year, override, notes);
  const skipped = ids.length - players.length;
  back(fd, {
    note: `Registered ${plural(players.length, "player")} for ${season_year}${activated}.${skipped ? ` ${plural(skipped, "player")} not approved yet, so left out.` : ""}`,
  });
}

/** Every approved player at a club (optionally one grade) for a season. */
export async function bulkRegisterTeam(fd: FormData) {
  await requireFederation();
  const team_id = String(fd.get("team_id") ?? "");
  const season_year = parseInt(String(fd.get("season_year") ?? ""), 10);
  const grade = String(fd.get("grade") ?? "");
  if (!team_id || !season_year) back(fd, { error: "Pick a club and a season." });

  const { data } = await createAdminClient()
    .from("players")
    .select("player_id, team_id, approval_status, category, gender, playing_status")
    .eq("team_id", team_id);
  const players = ((data ?? []) as any[]).filter(
    (p) => (p.approval_status ?? "approved") === "approved" && p.playing_status !== "retired" && isGrade(p.category, grade || null, p.gender)
  );
  if (!players.length) back(fd, { error: "That club has no approved players in that grade." });
  const activated = await writeRegistrations(fd, players, season_year, null, null);
  back(fd, { note: `Registered ${plural(players.length, "player")} for ${season_year}${activated}.` });
}

/**
 * Ticked registrations: mark the players active or inactive, take them off
 * the season's register, or keep only them (taking off everyone else on
 * screen). Only the registration goes; the player's record is untouched.
 */
export async function updateRegisteredPlayers(fd: FormData) {
  await requireFederation();
  const ids = fd.getAll("registration_id").map(String).filter(Boolean);
  const to = String(fd.get("set") ?? "");
  const supabase = createAdminClient();

  if (to === "keep") {
    const shown = fd.getAll("shown_id").map(String).filter(Boolean);
    const keep = new Set(ids);
    const drop = shown.filter((id) => !keep.has(id));
    if (!ids.length) back(fd, { error: "Tick the players to keep first." });
    if (!drop.length) back(fd, { note: "Everyone shown is ticked, so nothing was removed." });
    const { error } = await supabase.from("player_registrations").delete().in("registration_id", drop);
    if (error) back(fd, { error: error.message });
    back(fd, { note: `Kept ${plural(ids.length, "player")}; removed ${plural(drop.length, "registration")}.` });
  }

  if (!ids.length) back(fd, { error: "Tick at least one player." });

  if (to === "remove") {
    const { error } = await supabase.from("player_registrations").delete().in("registration_id", ids);
    if (error) back(fd, { error: error.message });
    back(fd, { note: `Removed ${plural(ids.length, "registration")}.` });
  }

  if (to !== "active" && to !== "inactive") back(fd, { error: "Unknown change." });

  const { data } = await supabase.from("player_registrations").select("player_id").in("registration_id", ids);
  const playerIds = ((data ?? []) as any[]).map((r) => r.player_id);
  const { error } = await supabase
    .from("players")
    .update({ playing_status: to })
    .in("player_id", playerIds)
    // A suspension is lifted on the suspensions page, not here.
    .neq("playing_status", "suspended");
  if (error) back(fd, { error: error.message });
  back(fd, { note: `${plural(playerIds.length, "player")} marked ${to}.` });
}

export async function unregisterPlayer(registration_id: string) {
  await requireFederation();
  const { error } = await createAdminClient().from("player_registrations").delete().eq("registration_id", registration_id);
  if (error) throw new Error(error.message);
  revalidatePath(PAGE);
}
