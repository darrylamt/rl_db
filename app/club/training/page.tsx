import Link from "next/link";
import { requireClub } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { GRADES, gradeLabel } from "@/lib/grades";
import { createSession } from "./actions";

import { ListControls } from "@/components/ListControls";
export const dynamic = "force-dynamic";

/** Training sessions and who came: the club's own record, for selection. */
export default async function TrainingPage({ searchParams }: { searchParams?: { error?: string } }) {
  const { teamId } = await requireClub();
  const supabase = createAdminClient();
  const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);

  const [{ data: sessions }, { data: players }] = await Promise.all([
    supabase.from("training_sessions").select("session_id, held_on, grade, notes, training_attendance(player_id, status)").eq("team_id", teamId).order("held_on", { ascending: false }).limit(500),
    supabase.from("players").select("player_id, first_name, last_name, category, gender").eq("team_id", teamId).neq("playing_status", "inactive"),
  ]);
  const list = (sessions ?? []) as any[];

  // Attendance over the last 90 days, per player, for sessions they were marked in.
  const tally = new Map<string, { present: number; marked: number }>();
  for (const s of list.filter((s) => s.held_on >= since)) {
    for (const a of s.training_attendance ?? []) {
      const t = tally.get(a.player_id) ?? { present: 0, marked: 0 };
      t.marked++;
      if (a.status === "present") t.present++;
      tally.set(a.player_id, t);
    }
  }
  const ranked = ((players ?? []) as any[])
    .map((p) => ({ ...p, ...(tally.get(p.player_id) ?? { present: 0, marked: 0 }) }))
    .filter((p) => p.marked > 0)
    .sort((a, b) => b.present / b.marked - a.present / a.marked || b.present - a.present);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-navy-900">Training</h1>
        <p className="text-sm text-slate-500 mt-0.5">Record each session and who came. Only your club and the federation see it.</p>
      </div>
      {searchParams?.error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded">{searchParams.error}</div>}

      <form action={createSession} className="bg-white border border-slate-200 rounded-lg p-4 grid gap-3 sm:grid-cols-4 items-end">
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Date</span>
          <input type="date" name="held_on" required max={today} defaultValue={today} className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Squad</span>
          <select name="grade" defaultValue="" className="w-full px-3 py-2 rounded border border-slate-300 text-sm">
            <option value="">Everyone</option>
            {GRADES.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Notes</span>
          <input name="notes" placeholder="e.g. defence, fitness" className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <button className="bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium px-4 py-2 rounded">New session → take register</button>
      </form>

      <div className="grid md:grid-cols-2 gap-6 items-start">
        <section>
          <h2 className="font-display text-lg text-navy-900 mb-2">Sessions</h2>
          {list.length === 0 ? (
            <p className="text-sm text-slate-500">No sessions recorded yet.</p>
          ) : (
            <ListControls placeholder="Search sessions…" pageSize={15}>
            <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100" data-rows>
              {list.map((s) => {
                const present = (s.training_attendance ?? []).filter((a: any) => a.status === "present").length;
                return (
                  <li key={s.session_id}>
                    <Link href={`/club/training/${s.session_id}`} className="flex justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 text-sm">
                      <span>
                        <span className="font-medium text-navy-900">{new Date(s.held_on).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>
                        <span className="text-slate-500"> · {s.grade ? GRADES.find((g) => g.value === s.grade)?.label : "Everyone"}{s.notes ? ` · ${s.notes}` : ""}</span>
                      </span>
                      <span className="text-slate-600 shrink-0">{present} present</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            </ListControls>
          )}
        </section>
        <section>
          <h2 className="font-display text-lg text-navy-900 mb-2">Attendance, last 90 days</h2>
          {ranked.length === 0 ? (
            <p className="text-sm text-slate-500">Shows once registers are taken.</p>
          ) : (
            <ListControls placeholder="Search players…" pageSize={30}>
            <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm" data-rows>
              {ranked.map((p) => {
                const pct = Math.round((p.present / p.marked) * 100);
                return (
                  <li key={p.player_id} className="px-4 py-2 flex items-center gap-3">
                    <span className="flex-1 min-w-0 truncate">{p.first_name} {p.last_name} <span className="text-slate-400 text-xs">{gradeLabel(p.category, p.gender)}</span></span>
                    <span className="w-24 h-1.5 bg-slate-100 rounded overflow-hidden"><span className={`block h-full ${pct >= 75 ? "bg-emerald-500" : pct >= 50 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${pct}%` }} /></span>
                    <span className="w-16 text-right tabular-nums text-slate-600">{p.present}/{p.marked}</span>
                  </li>
                );
              })}
            </ul>
            </ListControls>
          )}
        </section>
      </div>
    </div>
  );
}
