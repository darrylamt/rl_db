"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireFederation } from "@/lib/auth";

const PAGE = "/admin/club-news";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const slugify = (t: string) => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);

/** Publishes a club's story as an article on rlghana.com. */
export async function publishClubNews(newsId: string, fd: FormData) {
  const user = await requireFederation();
  const supabase = createAdminClient();
  const { data: n } = await supabase.from("club_news").select("*, team:team_id(name)").eq("news_id", newsId).maybeSingle();
  let outcome: Record<string, string>;
  if (!n || (n as any).status !== "pending") outcome = { error: "That story is not waiting for a decision." };
  else {
    const news = n as any;
    // The federation may tidy the headline and text before it goes out.
    const title = ((fd.get("title") as string) ?? "").trim() || news.title;
    const body = ((fd.get("body") as string) ?? "").trim() || news.body;
    const club = (Array.isArray(news.team) ? news.team[0] : news.team)?.name ?? "Club";
    const paras = body.split(/\n\s*\n/).map((p: string) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
    const blocks = [
      ...(news.image_url ? [{ type: "image", src: news.image_url, size: "contain" }] : []),
      ...paras.map((p: string) => ({ type: "paragraph", content: p })),
    ];
    const content = [news.image_url ? `<img src="${news.image_url}">` : "", ...paras.map((p: string) => `<p>${esc(p)}</p>`)].filter(Boolean).join("\n");
    const excerpt = paras[0]?.length > 220 ? paras[0].slice(0, 217).replace(/\s+\S*$/, "") + "…" : paras[0] ?? "";
    let slug = slugify(title);
    const { data: taken } = await supabase.from("articles").select("slug").like("slug", `${slug}%`);
    if ((taken ?? []).length) slug = `${slug}-${(taken ?? []).length + 1}`;

    const { data: article, error } = await supabase.from("articles").insert({
      slug, title, excerpt, content, blocks,
      cover_image_url: news.image_url,
      category: "Club News",
      tags: [club],
      status: "published",
      published_at: new Date().toISOString(),
      author: club,
    }).select("article_id").single();
    if (error) outcome = { error: error.message };
    else {
      await supabase.from("club_news").update({
        status: "published", article_id: (article as any).article_id, reviewed_by: user.userId, reviewed_at: new Date().toISOString(),
      }).eq("news_id", newsId);
      outcome = { note: `Published: ${title}` };
    }
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?${new URLSearchParams(outcome)}`);
}

export async function declineClubNews(newsId: string, fd: FormData) {
  const user = await requireFederation();
  const note = ((fd.get("reason") as string) ?? "").trim() || null;
  const { error } = await createAdminClient().from("club_news").update({
    status: "declined", review_note: note, reviewed_by: user.userId, reviewed_at: new Date().toISOString(),
  }).eq("news_id", newsId).eq("status", "pending");
  revalidatePath(PAGE);
  redirect(`${PAGE}?${new URLSearchParams(error ? { error: error.message } : { note: "Sent back to the club." })}`);
}
