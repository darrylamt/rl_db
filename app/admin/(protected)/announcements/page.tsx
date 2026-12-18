import { createAdminClient } from "@/lib/supabase/server";
import { ListHeader } from "@/components/admin/ListHeader";
import { createAnnouncement, endAnnouncement } from "./actions";

import { ListControls } from "@/components/ListControls";
export const dynamic = "force-dynamic";

const WHO: Record<string, string> = { clubs: "Club portals", players: "Player portals", all: "Clubs and players" };

export default async function AnnouncementsPage({ searchParams }: { searchParams?: { error?: string; note?: string } }) {
  const supabase = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data }, { data: teams }] = await Promise.all([
    supabase.from("announcements").select("*").order("published_at", { ascending: false }).limit(1000),
    supabase.from("teams").select("team_id, name").eq("team_type", "club").order("name"),
  ]);
  const teamName = Object.fromEntries(((teams ?? []) as any[]).map((t) => [t.team_id, t.name]));

  return (
    <div className="p-4 md:p-8 max-w-3xl">
      <ListHeader title="Announcements" />
      <p className="text-sm text-slate-500 -mt-3 mb-5">
        Messages shown at the top of the club and player portals: deadlines, fixture changes, notices.
      </p>
      {searchParams?.error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{searchParams.error}</div>}
      {searchParams?.note && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{searchParams.note}</div>}

      <form action={createAnnouncement} className="bg-white border border-slate-200 rounded-lg p-4 mb-6 grid gap-3 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Title</span>
          <input name="title" required maxLength={120} className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <label className="text-sm sm:col-span-2">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Message</span>
          <textarea name="body" required rows={4} className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Show to</span>
          <select name="audience" defaultValue="all" className="w-full px-3 py-2 rounded border border-slate-300 text-sm">
            <option value="all">Clubs and players</option>
            <option value="clubs">Club portals only</option>
            <option value="players">Player portals only</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Which club</span>
          <select name="team_id" defaultValue="" className="w-full px-3 py-2 rounded border border-slate-300 text-sm">
            <option value="">Every club</option>
            {((teams ?? []) as any[]).map((t) => <option key={t.team_id} value={t.team_id}>{t.name} only</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Show until (optional)</span>
          <input type="date" name="expires_on" min={today} className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <label className="text-sm flex items-center gap-2 mt-5">
          <input type="checkbox" name="pinned" className="w-4 h-4" /> Pin to the top
        </label>
        <button className="bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium px-4 py-2 rounded sm:w-fit">Publish</button>
      </form>

      <ListControls placeholder="Search announcements…" pageSize={20} filters={[{ key: "who", label: "Audiences" }, { key: "live", label: "States" }]}>
      <ul className="grid gap-2" data-rows>
        {((data ?? []) as any[]).map((a) => {
          const live = !a.expires_on || a.expires_on >= today;
          return (
            <li key={a.announcement_id} data-f-who={WHO[a.audience]} data-f-live={live ? "Showing" : "Ended"} className={`bg-white border rounded-lg px-4 py-3 ${live ? "border-slate-200" : "border-slate-100 opacity-60"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">
                    {new Date(a.published_at).toLocaleDateString("en-GB")} · {WHO[a.audience]}
                    {a.team_id ? ` · ${teamName[a.team_id] ?? "one club"} only` : ""}
                    {a.pinned ? " · pinned" : ""}
                    {a.expires_on ? ` · until ${a.expires_on}` : ""}
                    {!live && " · ended"}
                  </p>
                  <p className="font-medium text-navy-900">{a.title}</p>
                  <p className="text-sm text-slate-600 whitespace-pre-line">{a.body}</p>
                </div>
                {live && (
                  <form action={endAnnouncement.bind(null, a.announcement_id)}>
                    <button className="text-xs text-red-700 hover:underline whitespace-nowrap">Take down</button>
                  </form>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      </ListControls>
    </div>
  );
}
