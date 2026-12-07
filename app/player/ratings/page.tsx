import Link from "next/link";
import { requirePlayer } from "@/lib/auth";
import { getPlayerMatches, seasonTotals } from "@/lib/playerSeason";
import { ratingLabel } from "@/lib/matchRating";

export const dynamic = "force-dynamic";

const tone = (r: number) => (r >= 8 ? "bg-emerald-600" : r >= 7 ? "bg-emerald-700/80" : r >= 6 ? "bg-slate-600" : r >= 5 ? "bg-amber-700" : "bg-red-700");

/**
 * Every match a player has a rating for, with the working: which events
 * moved it, and by how much. The same number /live shows.
 */
export default async function RatingBreakdownPage({ searchParams }: { searchParams?: { season?: string } }) {
  const { playerId } = await requirePlayer();
  const { matches, seasons } = await getPlayerMatches(playerId);
  const season = searchParams?.season === "all" ? null : searchParams?.season && seasons.includes(searchParams.season) ? searchParams.season : seasons[0] ?? null;
  const list = season ? matches.filter((m) => m.season === season) : matches;
  const t = seasonTotals(matches, season);

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="font-display text-2xl font-bold">Your match ratings</h1>
        <p className="text-sm text-slate-400 mt-1">
          Every rating starts at 6.0. What you do in the match moves it up or down: the bigger the bar, the more that
          part of your game counted. A rating the federation entered by hand replaces the worked-out one.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {seasons.map((s) => (
          <Link key={s} href={`/player/ratings?season=${s}`} className={`px-3 py-1 rounded-full text-sm border ${s === season ? "bg-white text-black border-white" : "border-white/10 text-slate-300"}`}>{s}</Link>
        ))}
        <Link href="/player/ratings?season=all" className={`px-3 py-1 rounded-full text-sm border ${season === null ? "bg-white text-black border-white" : "border-white/10 text-slate-300"}`}>All time</Link>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="bg-neutral-900 border border-white/10 rounded-lg p-3 text-center">
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Average</p>
          <p className="font-display text-2xl">{t.avgRating ?? "—"}</p>
        </div>
        <div className="bg-neutral-900 border border-white/10 rounded-lg p-3 text-center">
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Best</p>
          <p className="font-display text-2xl">{t.best?.rating ?? "—"}</p>
        </div>
        <div className="bg-neutral-900 border border-white/10 rounded-lg p-3 text-center">
          <p className="text-[10px] uppercase tracking-wider text-slate-500">Matches</p>
          <p className="font-display text-2xl">{t.appearances}</p>
        </div>
      </div>

      {list.length === 0 ? (
        <p className="text-slate-400 text-sm">No matches recorded yet.</p>
      ) : (
        <ul className="grid gap-2">
          {list.map((m) => {
            const max = Math.max(1, ...m.reasons.map((r) => Math.abs(r.effect)));
            return (
              <li key={m.fixtureId} className="bg-neutral-900 border border-white/10 rounded-lg p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      v {m.opponent}
                      {m.ourScore != null && m.theirScore != null && (
                        <span className={`ml-2 text-sm ${m.ourScore > m.theirScore ? "text-emerald-400" : m.ourScore < m.theirScore ? "text-red-400" : "text-slate-400"}`}>
                          {m.ourScore > m.theirScore ? "W" : m.ourScore < m.theirScore ? "L" : "D"} {m.ourScore}–{m.theirScore}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-400">
                      {m.date ? new Date(m.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""}
                      {m.competition ? ` · ${m.competition}` : ""}
                    </p>
                  </div>
                  {m.rating != null ? (
                    <div className="text-right shrink-0">
                      <span className={`inline-block font-display text-lg px-2 py-0.5 rounded ${tone(m.rating)}`}>{m.rating.toFixed(1)}</span>
                      <p className="text-[10px] text-slate-400 mt-0.5">{ratingLabel(m.rating)}{m.manual ? " · set by the federation" : ""}</p>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-500 shrink-0">Not rated</span>
                  )}
                </div>
                {!m.manual && m.reasons.length > 0 && (
                  <ul className="mt-2 grid gap-1">
                    {m.reasons.map((r) => (
                      <li key={r.label} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-2 text-xs">
                        <span className="text-slate-300 truncate">{r.count} × {r.label}</span>
                        <span className="h-1.5 bg-white/5 rounded overflow-hidden flex">
                          <span className={r.effect >= 0 ? "bg-emerald-500" : "bg-red-500"} style={{ width: `${(Math.abs(r.effect) / max) * 100}%` }} />
                        </span>
                        <span className={`text-right tabular-nums ${r.effect >= 0 ? "text-emerald-400" : "text-red-400"}`}>{r.effect >= 0 ? "+" : ""}{r.effect.toFixed(1)}</span>
                      </li>
                    ))}
                    {m.confidence === "thin" && <li className="text-[11px] text-slate-500">Little was recorded in this match, so the rating rests on a few events.</li>}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-slate-500">
        Bars show each part before the total is softened: big totals are scaled down so one huge number cannot run away
        with a 10. The full method is in the player manual.
      </p>
    </div>
  );
}
