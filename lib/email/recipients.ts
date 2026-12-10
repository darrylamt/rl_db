import { createAdminClient } from "@/lib/supabase/server";
import { realAddresses } from "./send";
import type { AccountRole } from "./templates";

/**
 * Who an email goes to.
 *
 * Only ever a real inbox. Most sign-ins on the platform are made-up
 * addresses that belong to nobody (players are firstname.lastname@rlfg.com,
 * recorders @rl.com), so each kind of person has a real place to look:
 *
 *   a club     the contact email on its team record, plus any club login
 *              that is a real address
 *   a player   the personal email on their player record
 *   staff      their sign-in address, when it is a real one
 *   federation every federation login with a real address, or the inbox
 *              named in EMAIL_FEDERATION_TO
 */

export type Db = ReturnType<typeof createAdminClient>;

export type ClubInbox = { name: string; to: string[] };

export async function clubInbox(db: Db, teamId: string | null | undefined): Promise<ClubInbox | null> {
  if (!teamId) return null;
  const [{ data: team }, { data: logins }] = await Promise.all([
    db.from("teams").select("name, email").eq("team_id", teamId).maybeSingle(),
    db.from("app_users").select("email, status").eq("role", "club").eq("team_id", teamId),
  ]);
  if (!team) return null;
  const live = ((logins ?? []) as any[]).filter((l) => l.status !== "on_hold").map((l) => l.email);
  return { name: (team as any).name ?? "Your club", to: realAddresses((team as any).email, ...live) };
}

export async function clubName(db: Db, teamId: string | null | undefined): Promise<string> {
  if (!teamId) return "A club";
  const { data } = await db.from("teams").select("name").eq("team_id", teamId).maybeSingle();
  return (data as any)?.name ?? "A club";
}

export type PlayerInbox = {
  /** For "Hi …": the first name, or "there" when there is none. */
  firstName: string;
  name: string;
  to: string[];
};

export async function playerInbox(db: Db, playerId: string | null | undefined): Promise<PlayerInbox | null> {
  if (!playerId) return null;
  const { data } = await db
    .from("players")
    .select("first_name, last_name, email")
    .eq("player_id", playerId)
    .maybeSingle();
  if (!data) return null;
  const p = data as any;
  return {
    firstName: (p.first_name ?? "").trim() || "there",
    name: `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || "The player",
    to: realAddresses(p.email),
  };
}

export async function federationInbox(db: Db): Promise<string[]> {
  const chosen = process.env.EMAIL_FEDERATION_TO;
  if (chosen) return realAddresses(chosen);
  const { data } = await db.from("app_users").select("email, status").eq("role", "federation");
  return realAddresses(...((data ?? []) as any[]).filter((r) => r.status !== "on_hold").map((r) => r.email));
}

export type AccountInbox = {
  role: AccountRole;
  loginEmail: string;
  club: string | null;
  firstName: string | null;
  onHold: boolean;
  to: string[];
  /** True when the email goes somewhere other than the sign-in address. */
  forwarded: boolean;
};

/** Where to reach the person behind a login. */
export async function accountInbox(db: Db, userId: string): Promise<AccountInbox | null> {
  const { data } = await db
    .from("app_users")
    .select("role, email, team_id, player_id, status")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  const a = data as any;
  const role: AccountRole = ["federation", "club", "recorder", "player", "medic"].includes(a.role) ? a.role : "federation";
  const loginEmail = String(a.email ?? "").toLowerCase();
  const own = realAddresses(loginEmail);
  let to = own;
  let club: string | null = null;
  let firstName: string | null = null;

  if (a.team_id && (role === "club" || role === "medic")) {
    const { data: t } = await db.from("teams").select("name, email").eq("team_id", a.team_id).maybeSingle();
    club = (t as any)?.name ?? null;
    // A club login on a made-up address: the club's own contact passes it on.
    if (role === "club" && !own.length) to = realAddresses((t as any)?.email);
  }
  if (role === "player" && a.player_id) {
    const p = await playerInbox(db, a.player_id);
    firstName = p && p.firstName !== "there" ? p.firstName : null;
    if (!own.length) to = p?.to ?? [];
  }
  return { role, loginEmail, club, firstName, onHold: a.status === "on_hold", to, forwarded: !own.length && to.length > 0 };
}

/**
 * Every login an address could belong to, for "Forgot your password?".
 *
 * People type whatever address they know: the sign-in itself, a player's
 * own email, or the club's contact email. All three lead back to logins.
 */
export async function loginsForAddress(db: Db, typed: string): Promise<string[]> {
  const e = typed.trim().toLowerCase();
  if (!e) return [];
  const ids = new Set<string>();
  // LIKE treats _ and % as wildcards, so every match is checked exactly.
  const like = e.replace(/[\\%_]/g, (c) => `\\${c}`);

  const [{ data: logins }, { data: players }, { data: teams }] = await Promise.all([
    db.from("app_users").select("user_id, email").ilike("email", like),
    db.from("players").select("player_id, email").ilike("email", like),
    db.from("teams").select("team_id, email").ilike("email", `%${like}%`),
  ]);

  for (const r of (logins ?? []) as any[]) {
    if (String(r.email ?? "").trim().toLowerCase() === e) ids.add(r.user_id);
  }
  const playerIds = ((players ?? []) as any[])
    .filter((p) => String(p.email ?? "").trim().toLowerCase() === e)
    .map((p) => p.player_id);
  const teamIds = ((teams ?? []) as any[])
    .filter((t) => realAddresses(t.email).includes(e))
    .map((t) => t.team_id);

  const [{ data: playerLogins }, { data: clubLogins }] = await Promise.all([
    playerIds.length
      ? db.from("app_users").select("user_id").eq("role", "player").in("player_id", playerIds)
      : Promise.resolve({ data: [] as any[] }),
    teamIds.length
      ? db.from("app_users").select("user_id").eq("role", "club").in("team_id", teamIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);
  for (const r of [...((playerLogins ?? []) as any[]), ...((clubLogins ?? []) as any[])]) ids.add(r.user_id);

  return Array.from(ids).slice(0, 5);
}
