import { createAdminClient } from "@/lib/supabase/server";
import { ListHeader } from "@/components/admin/ListHeader";
import { publishClubNews, declineClubNews } from "./actions";

import { ListControls } from "@/components/ListControls";
export const dynamic = "force-dynamic";

/** Stories clubs have sent, waiting to go on rlghana.com. */
export default async function ClubNewsReviewPage({ searchParams }: { searchParams?: { error?: string; note?: string } }) {
  const supabase = createAdminClient();
  const [{ data: pending }, { data: done }] = await Promise.all([
    supabase.from("club_news").select("*, team:team_id(name)").eq("status", "pending").order("submitted_at"),
    supabase.from("club_news").select("news_id, title, status, reviewed_at, team:team_id(name)").neq("status", "pending").order("reviewed_at", { ascending: false }).limit(1000),
  ]);
  const club = (n: any) => (Array.isArray(n.team) ? n.team[0] : n.team)?.name ?? "A club";

  return (
    <div className="p-4 md:p-8 max-w-3xl">
      <ListHeader title="Club News" />
      <p className="text-sm text-slate-500 -mt-3 mb-5">
        Stories sent by clubs. Edit the headline or text if needed, then publish: it goes on rlghana.com as a
        news article under Club News.
      </p>
      {searchParams?.error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{searchParams.error}</div>}
      {searchParams?.note && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{searchParams.note}</div>}

      {(pending ?? []).length === 0 ? (
        <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-lg px-4 py-6 text-center">Nothing waiting.</p>
      ) : (
        <div className="grid gap-4">
          {((pending ?? []) as any[]).map((n) => (
            <div key={n.news_id} className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500 mb-2">{club(n)} · sent {new Date(n.submitted_at).toLocaleDateString("en-GB")}</p>
              <form action={publishClubNews.bind(null, n.news_id)} className="grid gap-2">
                {n.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={n.image_url} alt="" className="max-h-56 w-auto rounded object-contain bg-slate-50" />
                )}
                <input name="title" defaultValue={n.title} className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-medium" />
                <textarea name="body" defaultValue={n.body} rows={8} className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
                <button className="bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium px-4 py-2 rounded w-fit">Publish on rlghana.com</button>
              </form>
              <form action={declineClubNews.bind(null, n.news_id)} className="flex gap-2 mt-3">
                <input name="reason" placeholder="Why not (the club sees this)" className="flex-1 px-3 py-1.5 rounded border border-slate-300 text-sm" />
                <button className="text-sm text-red-700 hover:underline">Send back</button>
              </form>
            </div>
          ))}
        </div>
      )}

      {(done ?? []).length > 0 && (
        <>
          <h2 className="font-display text-lg text-navy-900 mt-8 mb-2">Recently decided</h2>
          <ListControls placeholder="Search by club or title…" filters={[{ key: "club", label: "Clubs" }, { key: "status", label: "Outcomes" }]}>
          <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm" data-rows>
            {((done ?? []) as any[]).map((n) => (
              <li key={n.news_id} data-f-club={club(n)} data-f-status={n.status} className="px-4 py-2.5 flex justify-between gap-3">
                <span className="min-w-0 truncate">{club(n)} — {n.title}</span>
                <span className={n.status === "published" ? "text-emerald-700" : "text-red-700"}>{n.status}</span>
              </li>
            ))}
          </ul>
          </ListControls>
        </>
      )}
    </div>
  );
}
