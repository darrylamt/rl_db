import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Player fitness: injuries and concerns logged by medics (or a club without
 * one), each open until cleared.
 *
 *   out       cannot be named on a team sheet
 *   doubtful  may play; flagged on the team sheet so the club checks
 *
 * A player's fitness is the worst of their open entries.
 */

export type FitnessEntry = {
  fitness_id: string;
  player_id: string;
  team_id: string | null;
  status: "doubtful" | "out";
  injury_type: string;
  body_part: string | null;
  severity: "minor" | "moderate" | "severe" | null;
  occurred_on: string | null;
  expected_return: string | null;
  notes: string | null;
  logged_role: string | null;
  logged_at: string;
  cleared_at: string | null;
};

export const INJURY_TYPES = [
  "Concussion",
  "Hamstring strain",
  "Groin strain",
  "Calf strain",
  "Quad strain",
  "Ankle sprain",
  "Knee ligament",
  "Shoulder dislocation",
  "Shoulder (AC joint)",
  "Fracture",
  "Back injury",
  "Neck injury",
  "Hand / finger",
  "Cut / laceration",
  "Bruising / contusion",
  "Illness",
  "Other",
];

export const BODY_PARTS = [
  "Head", "Neck", "Shoulder", "Arm", "Elbow", "Wrist / hand", "Chest / ribs",
  "Back", "Hip / groin", "Thigh", "Knee", "Lower leg", "Ankle", "Foot",
];

export const SEVERITIES = ["minor", "moderate", "severe"] as const;

export const FITNESS_FIELDS =
  "fitness_id, player_id, team_id, status, injury_type, body_part, severity, occurred_on, expected_return, notes, logged_role, logged_at, cleared_at";

/** Open entries for these players, keyed by player: the worst first. */
export async function openFitness(
  supabase: SupabaseClient,
  playerIds: string[]
): Promise<Map<string, FitnessEntry[]>> {
  const out = new Map<string, FitnessEntry[]>();
  if (!playerIds.length) return out;
  const { data } = await supabase
    .from("player_fitness")
    .select(FITNESS_FIELDS)
    .in("player_id", playerIds)
    .is("cleared_at", null)
    .order("logged_at", { ascending: false });
  for (const e of (data ?? []) as FitnessEntry[]) {
    if (!out.has(e.player_id)) out.set(e.player_id, []);
    out.get(e.player_id)!.push(e);
  }
  out.forEach((list) => list.sort((a, b) => (a.status === "out" ? -1 : 0) - (b.status === "out" ? -1 : 0)));
  return out;
}

/** "Out — Hamstring strain (back 12 Jan)" */
export function describeFitness(e: FitnessEntry): string {
  const back = e.expected_return
    ? ` · back ${new Date(e.expected_return).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
    : "";
  return `${e.status === "out" ? "Out" : "Doubtful"} — ${e.injury_type}${e.body_part ? ` (${e.body_part})` : ""}${back}`;
}

/** Reads the fitness form shared by the medic, club and admin screens. */
export function fitnessFromForm(fd: FormData) {
  const s = (k: string) => ((fd.get(k) as string) ?? "").trim() || null;
  const status = s("status");
  const injury_type = s("injury_type") === "Other" ? s("injury_other") ?? "Other" : s("injury_type");
  const severity = s("severity");
  return {
    player_id: s("player_id"),
    status: status === "out" || status === "doubtful" ? status : null,
    injury_type,
    body_part: s("body_part"),
    severity: severity && (SEVERITIES as readonly string[]).includes(severity) ? severity : null,
    occurred_on: s("occurred_on"),
    expected_return: s("expected_return"),
    notes: s("notes"),
  };
}
