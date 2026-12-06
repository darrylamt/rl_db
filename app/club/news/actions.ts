"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireClub } from "@/lib/auth";
import { resolveImageUrl } from "@/lib/upload";

/** A club sending a story to the federation for rlghana.com. */
export async function submitClubNews(fd: FormData) {
  const { user, teamId } = await requireClub();
  const title = ((fd.get("title") as string) ?? "").trim();
  const body = ((fd.get("body") as string) ?? "").trim();
  let outcome: Record<string, string>;
  if (title.length < 5) outcome = { error: "Give the story a headline." };
  else if (body.length < 80) outcome = { error: "The story is too short. A few sentences at least." };
  else {
    try {
      const image_url = await resolveImageUrl(fd, "image", "content-images", `club-news/${teamId}`, null);
      const { error } = await createAdminClient().from("club_news").insert({
        team_id: teamId, title, body, image_url, submitted_by: user.userId,
      });
      outcome = error ? { error: error.message } : { note: "Sent to the federation. You will see here when it is published." };
    } catch (e: any) {
      outcome = { error: e?.message ?? "Upload failed." };
    }
  }
  revalidatePath("/club/news");
  redirect(`/club/news?${new URLSearchParams(outcome)}`);
}
