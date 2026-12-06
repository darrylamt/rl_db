import Link from "next/link";
import type { Metadata } from "next";
import { createPublicClient } from "@/lib/supabase/server";
import { getLeagueTables } from "@/lib/leagueTable";
import { getRecords } from "@/lib/records";
import { Avatar } from "@/components/Avatar";

export const revalidate = 300;
export const metadata: Metadata = { title: "Season review | RLFG Live" };

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/**
 * A season in one page, built from what was recorded: every competition's
 * champion and runner-up, the leading players and the leading clubs.
 */
export default async function SeasonReviewPage({ searchParams }: { searchParams?: { season?: string } }) {
  const supabase = createPublicClient();
  const { data: comps } = await supabase.from("competitions").select("competition_id, name, season, division").order("name");
  const seasons = Array.from(new Set(((comps ?? []) as any[]).map((c) => c.season).filter(Boolean))).sort().reverse() as string[];
  const season = searchParams?.season && seasons.includes(searchParams.season) ? searchParams.season : seasons[0] ?? null;
  const theseComps = ((comps ?? []) as any[]).filter((c) => c.season === season);

  const [{ rows, playoffs }, records] = await Promise.all([
    getLeagueTables(supabase, theseComps.map((c) => c.competition_id)),
    getRecords(season, null, null),
  ]);

  // The champion is whoever won the final, if there was one; otherwise the
  // top of the table.
  const honours = theseComps.map((c) => {
    const table = rows.filter((r) => r.competition_id === c.competition_id);
    const final = playoffs
      .filter((p) => p.competition_id === c.competition_id && /final/i.test(p.round ?? "") && !/semi|quarter/i.test(p.round ?? ""))
      .find((p) => p.home_score != null && p.away_score != null && p.home_score !== p.away_score);
    let champion: { name: string; logo: string | null } | null = null;
    let runnerUp: { name: string; logo: string | null } | null = null;
    let how = "";
    if (final && final.home && final.away) {
      const homeWon = (final.home_score ?? 0) > (final.away_score ?? 0);
      const w = homeWon ? final.home : final.away;
      const l = homeWon ? final.away : final.home;
      champion = { name: w.name, logo: w.logo_url };
      runnerUp = { name: l.name, logo: l.logo_url };
      how = `Won the final ${Math.max(final.home_score!, final.away_score!)}–${Math.min(final.home_score!, final.away_score!)}`;
    } else if (table.length && table[0].played > 0) {
      champion = { name: table[0].team_name, logo: table[0].logo_url };
      runnerUp = table[1] ? { name: table[1].team_name, logo: table[1].logo_url } : null;
      how = `Top of the table, ${table[0].league_points} points from ${table[0].played}`;
    }
    return { comp: c, champion, runnerUp, how, played: table.reduce((n, r) => n + r.played, 0) / 2 };
  }).filter((h) => h.champion);

  const boards = records.playerBoards.filter((b) => ["try", "points", "tackle", "appearances", "conversion", "line_break"].includes(b.key) && b.leaders.length);
  const clubBoards = records.clubBoards.filter((b) => b.leaders.length).slice(0, 3);

  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-white">Season review{season ? ` ${season}` : ""}</h1>
      <div className="flex flex-wrap gap-1.5 mt-3 mb-6">
        {seasons.map((s) => (
          <Link key={s} href={`/live/season?season=${s}`}
            className={`px-3 py-1 rounded-full text-sm border ${s === season ? "bg-white text-black border-white" : "border-white/10 text-slate-300 hover:border-white/30"}`}>{s}</Link>
        ))}
      </div>

      <h2 className="text-ghanaYellow-500 text-xs uppercase tracking-widest mb-2">Champions</h2>
      {honours.length === 0 ? (
        <p className="text-slate-400 text-sm mb-8">No completed competitions this season yet.</p>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3 mb-10">
          {honours.map((h) => (
            <div key={h.comp.competition_id} className="bg-neutral-900 border border-white/10 rounded-xl p-4">
              <p className="text-xs text-slate-400">{h.comp.name}</p>
              <div className="flex items-center gap-3 mt-2">
                <Avatar src={h.champion!.logo} name={h.champion!.name} size={48} />
                <div className="min-w-0">
                  <p className="font-display text-xl text-white truncate">🏆 {h.champion!.name}</p>
                  <p className="text-xs text-slate-400">{h.how}</p>
                </div>
              </div>
              {h.runnerUp && <p className="text-xs text-slate-500 mt-2">Runner-up: {h.runnerUp.name}</p>}
            </div>
          ))}
        </div>
      )}

      <h2 className="text-ghanaYellow-500 text-xs uppercase tracking-widest mb-2">Leading players</h2>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-10">
        {boards.map((b) => (
          <div key={b.key} className="bg-neutral-900 border border-white/10 rounded-xl overflow-hidden">
            <p className="px-4 py-2.5 border-b border-white/10 text-white font-medium">{b.title}</p>
            <ol className="divide-y divide-white/5">
              {b.leaders.slice(0, 3).map((l) => (
                <li key={l.id} className="px-4 py-2 flex items-center gap-3">
                  <span className="w-4 text-slate-500 text-sm">{l.place}</span>
                  <Avatar src={l.photoUrl} name={l.name} size={32} />
                  <Link href={`/live/player/${l.id}`} className="flex-1 min-w-0">
                    <span className="block text-sm text-white truncate hover:underline">{l.name}</span>
                    <span className="block text-xs text-slate-400 truncate">{l.subtitle}</span>
                  </Link>
                  <span className="font-display text-lg text-ghanaYellow-500 tabular-nums">{l.count}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>

      {clubBoards.length > 0 && (
        <>
          <h2 className="text-ghanaYellow-500 text-xs uppercase tracking-widest mb-2">Leading clubs</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            {clubBoards.map((b) => (
              <div key={b.key} className="bg-neutral-900 border border-white/10 rounded-xl overflow-hidden">
                <p className="px-4 py-2.5 border-b border-white/10 text-white font-medium">{b.title}</p>
                <ol className="divide-y divide-white/5">
                  {b.leaders.slice(0, 3).map((l) => (
                    <li key={l.id} className="px-4 py-2 flex items-center gap-3">
                      <span className="w-4 text-slate-500 text-sm">{l.place}</span>
                      <Avatar src={l.clubLogo ?? l.photoUrl} name={l.name} size={28} />
                      <span className="flex-1 min-w-0 text-sm text-white truncate">{l.name}</span>
                      <span className="font-display text-lg text-ghanaYellow-500 tabular-nums">{l.count}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="text-xs text-slate-500 mt-8">
        Full tables on <Link href="/live/standings" className="underline">Table</Link>, every leaderboard on{" "}
        <Link href="/live/records" className="underline">Records</Link>, cards on{" "}
        <Link href="/live/discipline" className="underline">Discipline</Link>.
      </p>
    </div>
  );
}
