import { requireClub } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { PhotoUpload } from "@/components/admin/PhotoUpload";
import { submitClubNews } from "./actions";

import { ListControls } from "@/components/ListControls";
export const dynamic = "force-dynamic";

const TONE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  published: "bg-emerald-100 text-emerald-800",
  declined: "bg-red-100 text-red-800",
};
const WORD: Record<string, string> = { pending: "With the federation", published: "Published", declined: "Not published" };

export default async function ClubNewsPage({ searchParams }: { searchParams?: { error?: string; note?: string } }) {
  const { teamId } = await requireClub();
  const { data } = await createAdminClient()
    .from("club_news")
    .select("news_id, title, status, review_note, submitted_at, article:article_id(slug)")
    .eq("team_id", teamId)
    .order("submitted_at", { ascending: false })
    .limit(500);

  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-navy-900">Club news</h1>
      <p className="text-sm text-slate-500 mt-0.5 mb-5">
        Send a story about your club: a result, a signing, a community event. The federation reads it and
        publishes it on rlghana.com.
      </p>
      {searchParams?.error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{searchParams.error}</div>}
      {searchParams?.note && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{searchParams.note}</div>}

      <form action={submitClubNews} className="bg-white border border-slate-200 rounded-lg p-4 mb-6 grid gap-3">
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Headline</span>
          <input name="title" required maxLength={140} className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Story</span>
          <textarea name="body" required rows={8} placeholder="Leave a blank line between paragraphs."
            className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <div>
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Photo (optional)</span>
          <PhotoUpload name="image" label="Photo" shape="square" />
        </div>
        <button className="bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium px-4 py-2 rounded w-fit">Send to the federation</button>
      </form>

      <h2 className="font-display text-lg text-navy-900 mb-2">Sent</h2>
      {(data ?? []).length === 0 ? (
        <p className="text-sm text-slate-500">Nothing sent yet.</p>
      ) : (
        <ListControls placeholder="Search your news…">
        <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100" data-rows>
          {((data ?? []) as any[]).map((n) => {
            const slug = (Array.isArray(n.article) ? n.article[0] : n.article)?.slug;
            return (
              <li key={n.news_id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-navy-900">{n.title}</p>
                  <span className={`shrink-0 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded ${TONE[n.status]}`}>{WORD[n.status]}</span>
                </div>
                <p className="text-xs text-slate-500">Sent {new Date(n.submitted_at).toLocaleDateString("en-GB")}</p>
                {n.status === "declined" && n.review_note && <p className="text-xs text-red-700 mt-1">{n.review_note}</p>}
                {slug && (
                  <a href={`https://www.rlghana.com/news/${slug}`} target="_blank" rel="noreferrer" className="text-xs text-navy-700 hover:underline">
                    Read it on rlghana.com →
                  </a>
                )}
              </li>
            );
          })}
        </ul>
        </ListControls>
      )}
    </div>
  );
}
