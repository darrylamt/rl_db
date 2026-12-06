import Link from "next/link";
import { requireClub } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { GRADES, effectiveGrade } from "@/lib/grades";
import { liveContract, daysUntil } from "@/lib/contracts";
import { formatLX, getBalance } from "@/lib/lx";
import { openFitness, describeFitness } from "@/lib/fitness";

export const dynamic = "force-dynamic";

const CAP = 30;

/**
 * The squad at a glance, for planning the season: how full each grade is
 * against the 30-player cap, whose contract runs out when, who is injured,
 * and what the club has to spend.
 */
export default async function SquadPlannerPage() {
  const { teamId } = await requireClub();
  const supabase = createAdminClient();

  const [{ data: players }, { data: contracts }, balance] = await Promise.all([
    supabase.from("players").select("player_id, first_name, last_name, category, gender, position, playing_status").eq("team_id", teamId),
    supabase.from("contracts").select("player_id, status, starts_on, ends_on").eq("team_id", teamId).in("status", ["accepted", "offered", "countered"]),
    getBalance(teamId),
  ]);
  const squad = ((players ?? []) as any[]).filter((p) => p.playing_status !== "inactive");
  const fitness = await openFitness(supabase, squad.map((p) => p.player_id));

  const byPlayer = new Map<string, any[]>();
  for (const c of (contracts ?? []) as any[]) {
    if (!byPlayer.has(c.player_id)) byPlayer.set(c.player_id, []);
    byPlayer.get(c.player_id)!.push(c);
  }

  const rows = squad.map((p) => {
    const list = byPlayer.get(p.player_id) ?? [];
    const live = liveContract(list);
    const offer = list.find((c) => c.status === "offered" || c.status === "countered");
    return {
      ...p,
      name: `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim(),
      grade: effectiveGrade(p.category, p.gender),
      endsOn: live?.ends_on ?? null,
      days: live ? daysUntil(live.ends_on) : null,
      offer: offer ? offer.status : null,
      injury: fitness.get(p.player_id)?.[0] ?? null,
    };
  });

  const grades = GRADES.map((g) => {
    const n = rows.filter((r) => r.grade === g.value).length;
    return { ...g, n, free: CAP - n };
  });
  const ending = rows.filter((r) => r.days !== null && r.days <= 90).sort((a, b) => (a.days ?? 0) - (b.days ?? 0));
  const noContract = rows.filter((r) => r.days === null);
  const injured = rows.filter((r) => r.injury);

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-navy-900">Squad planner</h1>
        <p className="text-sm text-slate-500 mt-0.5">Who you have, who you might lose, and what you can spend.</p>
      </div>

      <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {grades.map((g) => (
          <div key={g.value} className="bg-white border border-slate-200 rounded-lg p-3">
            <p className="text-xs uppercase tracking-wider text-slate-500">{g.label}</p>
            <p className="font-display text-2xl text-navy-900 tabular-nums">{g.n}<span className="text-slate-400 text-base">/{CAP}</span></p>
            <div className="h-1.5 bg-slate-100 rounded mt-1 overflow-hidden">
              <div className={`h-full ${g.n >= CAP ? "bg-red-500" : g.n >= CAP - 3 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, (g.n / CAP) * 100)}%` }} />
            </div>
            <p className="text-xs text-slate-500 mt-1">{g.free > 0 ? `${g.free} places left` : "Full"}</p>
          </div>
        ))}
        <div className="bg-navy-900 text-white rounded-lg p-3">
          <p className="text-xs uppercase tracking-wider text-gold-400">To spend</p>
          <p className="font-display text-2xl tabular-nums">{balance === null ? "—" : formatLX(balance)}</p>
          <Link href="/club/transfers" className="text-xs text-navy-100 hover:underline">Transfer market →</Link>
        </div>
      </section>

      <section>
        <h2 className="font-display text-lg text-navy-900 mb-2">Contracts ending in the next 90 days <span className="text-slate-400 text-sm font-normal">{ending.length}</span></h2>
        {ending.length === 0 ? (
          <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-lg px-4 py-3">None.</p>
        ) : (
          <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm">
            {ending.map((r) => (
              <li key={r.player_id} className="px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium text-navy-900 flex-1 min-w-0">{r.name}</span>
                <span className={r.days! <= 31 ? "text-red-700" : "text-amber-700"}>
                  ends {new Date(r.endsOn!).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} ({r.days} days)
                </span>
                {r.offer ? (
                  <span className="text-xs text-emerald-700">renewal {r.offer === "countered" ? "countered" : "offered"}</span>
                ) : r.days! <= 31 ? (
                  <Link href="/club/contracts" className="text-xs text-navy-700 hover:underline">Offer new terms →</Link>
                ) : (
                  <span className="text-xs text-slate-400">renewal opens in the last month</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid md:grid-cols-2 gap-6 items-start">
        <section>
          <h2 className="font-display text-lg text-navy-900 mb-2">Injured or doubtful <span className="text-slate-400 text-sm font-normal">{injured.length}</span></h2>
          {injured.length === 0 ? (
            <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-lg px-4 py-3">Everyone is fit.</p>
          ) : (
            <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm">
              {injured.map((r) => (
                <li key={r.player_id} className="px-4 py-2.5">
                  <span className="font-medium text-navy-900">{r.name}</span>
                  <span className={`block text-xs ${r.injury!.status === "out" ? "text-red-700" : "text-amber-700"}`}>{describeFitness(r.injury!)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/club/fitness" className="text-xs text-navy-700 hover:underline">Fitness page →</Link>
        </section>
        <section>
          <h2 className="font-display text-lg text-navy-900 mb-2">No contract on record <span className="text-slate-400 text-sm font-normal">{noContract.length}</span></h2>
          <p className="text-xs text-slate-500 mb-2">Players registered to you without a running contract. Most women&apos;s and youth players are here.</p>
          {noContract.length > 0 && (
            <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm max-h-80 overflow-y-auto">
              {noContract.map((r) => (
                <li key={r.player_id} className="px-4 py-2 flex justify-between gap-3">
                  <span className="truncate">{r.name}</span>
                  <span className="text-xs text-slate-400 shrink-0">{GRADES.find((g) => g.value === r.grade)?.label ?? ""}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
