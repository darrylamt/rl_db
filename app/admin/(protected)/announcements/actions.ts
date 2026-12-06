"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireFederation } from "@/lib/auth";

const PAGE = "/admin/announcements";
const s = (fd: FormData, k: string) => ((fd.get(k) as string) ?? "").trim() || null;

export async function createAnnouncement(fd: FormData) {
  const user = await requireFederation();
  const title = s(fd, "title");
  const body = s(fd, "body");
  const audience = s(fd, "audience");
  let outcome: Record<string, string>;
  if (!title || !body) outcome = { error: "A title and a message are both needed." };
  else if (!["clubs", "players", "all"].includes(audience ?? "")) outcome = { error: "Choose who it is for." };
  else {
    const { error } = await createAdminClient().from("announcements").insert({
      title, body, audience,
      team_id: s(fd, "team_id"),
      pinned: fd.get("pinned") === "on",
      expires_on: s(fd, "expires_on"),
      created_by: user.userId,
    });
    outcome = error ? { error: error.message } : { note: "Announcement published." };
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?${new URLSearchParams(outcome)}`);
}

/** Takes one down by ending it yesterday; the record stays. */
export async function endAnnouncement(id: string) {
  await requireFederation();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const { error } = await createAdminClient().from("announcements").update({ expires_on: yesterday, pinned: false }).eq("announcement_id", id);
  revalidatePath(PAGE);
  redirect(`${PAGE}?${new URLSearchParams(error ? { error: error.message } : { note: "Taken down." })}`);
}
