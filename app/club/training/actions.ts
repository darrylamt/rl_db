"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireClub } from "@/lib/auth";
import { GRADES } from "@/lib/grades";

export async function createSession(fd: FormData) {
  const { user, teamId } = await requireClub();
  const held_on = ((fd.get("held_on") as string) ?? "").trim();
  const grade = ((fd.get("grade") as string) ?? "").trim() || null;
  const notes = ((fd.get("notes") as string) ?? "").trim() || null;
  if (!held_on) redirect(`/club/training?error=${encodeURIComponent("Pick the date.")}`);
  if (grade && !GRADES.some((g) => g.value === grade)) redirect("/club/training?error=Unknown+grade.");
  const { data, error } = await createAdminClient()
    .from("training_sessions")
    .insert({ team_id: teamId, held_on, grade, notes, created_by: user.userId })
    .select("session_id")
    .single();
  if (error) redirect(`/club/training?error=${encodeURIComponent(error.message)}`);
  redirect(`/club/training/${(data as any).session_id}`);
}

/** Saves the register: one answer per player shown. */
export async function saveAttendance(sessionId: string, fd: FormData) {
  const { teamId } = await requireClub();
  const supabase = createAdminClient();
  const { data: s } = await supabase.from("training_sessions").select("team_id").eq("session_id", sessionId).maybeSingle();
  if (!s || (s as any).team_id !== teamId) redirect("/club/training?error=That+session+is+not+yours.");

  const rows = Array.from(fd.entries())
    .filter(([k, v]) => k.startsWith("att:") && ["present", "absent", "excused"].includes(String(v)))
    .map(([k, v]) => ({ session_id: sessionId, player_id: k.slice(4), status: String(v) }));

  // Only this club's players can be marked.
  const ids = rows.map((r) => r.player_id);
  const { data: ours } = ids.length
    ? await supabase.from("players").select("player_id").eq("team_id", teamId).in("player_id", ids)
    : { data: [] };
  const allowed = new Set(((ours ?? []) as any[]).map((p) => p.player_id));
  const keep = rows.filter((r) => allowed.has(r.player_id));

  if (keep.length) {
    const { error } = await supabase.from("training_attendance").upsert(keep, { onConflict: "session_id,player_id" });
    if (error) redirect(`/club/training/${sessionId}?error=${encodeURIComponent(error.message)}`);
  }
  revalidatePath("/club/training");
  redirect(`/club/training/${sessionId}?note=${encodeURIComponent(`Register saved: ${keep.filter((r) => r.status === "present").length} present.`)}`);
}
