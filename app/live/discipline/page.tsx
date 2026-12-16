import Link from "next/link";
import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/server";

import { ListControls } from "@/components/ListControls";
export const revalidate = 300;
export const metadata: Metadata = { title: "Discipline | RLFG Live" };

const CARDS = ["yellow_card", "red_card", "sin_bin"];

/**
 * Cards and suspensions, by club and by player, for a season. Reasons and
 * the judiciary's notes stay in the admin; this is the public record.
 */
export default async function DisciplinePage({ searchParams }: { searchParams?: { season?: string } }) {
  const supabase = createAdminClient();
  const [{ data: comps }, { data: events }, { data: bans }, { data: teams }] = await Promise.all([
    supabase.from("competitions").select("competition_id, season, name, division"),
    supabase.from("match_events").select("event_type, player_id, team_id, fixture:fixture_id(competition_id)").in("event_type", CARDS),
    supabase.from("suspensions").select("player_id, matches_banned, start_date, end_date, status, fixture:fixture_id(competition_id)"),
    supabase.from("teams").select("team_id, name, logo_url"),
  ]);
  const compOf = new Map(((comps ?? []) as any[]).map((c) => [c.competition_id, c]));
  const seasons = Array.from(new Set(((comps ?? []) as any[]).map((c) => c.season).filter(Boolean))).sort().reverse() as string[];
  const season = searchParams?.season && seasons.includes(searchParams.season) ? searchParams.season : seasons[0] ?? null;
  const inSeason = (fx: any) => {
    const c = compOf.get((Array.isArray(fx) ? fx[0] : fx)?.competition_id);
    return !season || c?.season === season;
  };
  const teamOf = new Map(((teams ?? []) as any[]).map((t) => [t.team_id, t]));

  const ev = ((events ?? []) as any[]).filter((e) => inSeason(e.fixture));
  const clubs = new Map<string, { yellow: number; red: number; sinbin: number }>();
  const people = new Map<string, { yellow: number; red: number; sinbin: number; team: string | null }>();
  for (const e of ev) {
    const k = e.event_type === "red_card" ? "red" : e.event_type === "sin_bin" ? "sinbin" : "yellow";
    if (e.team_id) { const c = clubs.get(e.team_id) ?? { yellow: 0, red: 0, sinbin: 0 }; c[k]++; clubs.set(e.team_id, c); }
    if (e.player_id) { const p = people.get(e.player_id) ?? { yellow: 0, red: 0, sinbin: 0, team: e.team_id }; p[k]++; people.set(e.player_id, p); }
  }
  const suspensions = ((bans ?? []) as any[]).filter((b) => !b.fixture || inSeason(b.fixture));
  const ids = Array.from(new Set([...Array.from(people.keys()), ...suspensions.map((b) => b.player_id)]));
  const { data: players } = ids.length ? await supabase.from("public_players").select("player_id, first_name, last_name").in("player_id", ids) : { data: [] };
  const nameOf = new Map(((players ?? []) as any[]).map((p) => [p.player_id, `${p.first_name} ${p.last_name}`]));

  const clubRows = Array.from(clubs.entries()).map(([id, c]) => ({ id, ...c, total: c.yellow + c.red + c.sinbin })).sort((a, b) => b.red - a.red || b.total - a.total);
  const playerRows = Array.from(people.entries()).filter(([id]) => nameOf.has(id)).map(([id, c]) => ({ id, ...c, total: c.yellow + c.red + c.sinbin })).sort((a, b) => b.red - a.red || b.total - a.total);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-white">Discipline</h1>
      <p className="text-slate-400 text-sm mt-1 mb-4">Cards and suspensions{season ? ` in ${season}` : ""}.</p>
      <div className="flex flex-wrap gap-1.5 mb-6">
        {seasons.map((s) => (
          <Link key={s} href={`/live/discipline?season=${s}`}
            className={`px-3 py-1 rounded-full text-sm border ${s === season ? "bg-white text-black border-white" : "border-white/10 text-slate-300 hover:border-white/30"}`}>{s}</Link>
        ))}
      </div>

      <div className="grid md:grid-cols-2 gap-6 items-start">
        <section className="bg-neutral-900 border border-white/10 rounded-lg overflow-hidden">
          <h2 className="px-4 py-3 border-b border-white/10 font-display text-lg text-white">By club</h2>
          {clubRows.length === 0 ? <p className="px-4 py-4 text-sm text-slate-400">No cards this season.</p> : (
            <table className="w-full text-sm">
              <thead className="text-slate-400 text-xs"><tr><th className="text-left px-4 py-2">Club</th><th className="px-2">🟨</th><th className="px-2">🟥</th><th className="px-2 pr-4">Sin bin</th></tr></thead>
              <tbody className="divide-y divide-white/5">
                {clubRows.map((c) => (
                  <tr key={c.id}><td className="px-4 py-2 text-white">{teamOf.get(c.id)?.name ?? "—"}</td><td className="text-center tabular-nums">{c.yellow}</td><td className="text-center tabular-nums">{c.red}</td><td className="text-center tabular-nums pr-4">{c.sinbin}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="bg-neutral-900 border border-white/10 rounded-lg overflow-hidden">
          <h2 className="px-4 py-3 border-b border-white/10 font-display text-lg text-white">Players</h2>
          {playerRows.length === 0 ? <p className="px-4 py-4 text-sm text-slate-400">No cards this season.</p> : (
            <ListControls placeholder="Search players or clubs…" tone="dark" inset>
            <ul className="divide-y divide-white/5 text-sm" data-rows>
              {playerRows.map((p) => (
                <li key={p.id} className="px-4 py-2 flex items-center gap-3">
                  <Link href={`/live/player/${p.id}`} className="flex-1 min-w-0 truncate text-white hover:underline">{nameOf.get(p.id)}</Link>
                  <span className="text-xs text-slate-400 truncate">{teamOf.get(p.team ?? "")?.name ?? ""}</span>
                  <span className="tabular-nums text-slate-300">{p.yellow ? `🟨${p.yellow}` : ""} {p.red ? `🟥${p.red}` : ""} {p.sinbin ? `⏱${p.sinbin}` : ""}</span>
                </li>
              ))}
            </ul>
            </ListControls>
          )}
        </section>
      </div>

      <section className="mt-6 bg-neutral-900 border border-white/10 rounded-lg overflow-hidden">
        <h2 className="px-4 py-3 border-b border-white/10 font-display text-lg text-white">Suspensions</h2>
        {suspensions.length === 0 ? <p className="px-4 py-4 text-sm text-slate-400">None.</p> : (
          <ListControls placeholder="Search suspensions…" tone="dark" inset>
          <ul className="divide-y divide-white/5 text-sm" data-rows>
            {suspensions.sort((a, b) => String(b.start_date).localeCompare(String(a.start_date))).map((b, i) => {
              const serving = b.status !== "lifted" && (!b.end_date || b.end_date >= today);
              return (
                <li key={i} className="px-4 py-2 flex flex-wrap items-center gap-x-3">
                  <Link href={`/live/player/${b.player_id}`} className="flex-1 min-w-0 text-white hover:underline">{nameOf.get(b.player_id) ?? "A player"}</Link>
                  <span className="text-slate-400">{b.matches_banned ? `${b.matches_banned} match${b.matches_banned === 1 ? "" : "es"}` : ""}{b.end_date ? ` · to ${b.end_date}` : ""}</span>
                  {serving && <span className="text-[10px] uppercase tracking-wider bg-red-600 text-white px-1.5 py-0.5 rounded">serving</span>}
                </li>
              );
            })}
          </ul>
          </ListControls>
        )}
      </section>
    </div>
  );
}
