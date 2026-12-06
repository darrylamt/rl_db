import { createAdminClient } from "@/lib/supabase/server";

export type Announcement = {
  announcement_id: string;
  title: string;
  body: string;
  audience: "clubs" | "players" | "all";
  team_id: string | null;
  pinned: boolean;
  published_at: string;
  expires_on: string | null;
};

/**
 * What a portal shows: announcements for its audience, to everybody or to
 * this one club, not yet expired. Pinned first, then newest.
 */
export async function announcementsFor(audience: "clubs" | "players", teamId: string | null, limit = 5) {
  const today = new Date().toISOString().slice(0, 10);
  let q = createAdminClient()
    .from("announcements")
    .select("announcement_id, title, body, audience, team_id, pinned, published_at, expires_on")
    .in("audience", [audience, "all"])
    .or(`expires_on.is.null,expires_on.gte.${today}`)
    .order("pinned", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(limit);
  q = teamId ? q.or(`team_id.is.null,team_id.eq.${teamId}`) : q.is("team_id", null);
  const { data } = await q;
  return (data ?? []) as Announcement[];
}
