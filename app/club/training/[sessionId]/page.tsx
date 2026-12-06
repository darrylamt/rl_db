import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClub } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { GRADES, isGrade } from "@/lib/grades";
import { saveAttendance } from "../actions";

export const dynamic = "force-dynamic";

/** The register for one session. */
export default async function SessionPage({ params, searchParams }: { params: { sessionId: string }; searchParams?: { error?: string; note?: string } }) {
  const { teamId } = await requireClub();
  const supabase = createAdminClient();
  const { data: s } = await supabase.from("training_sessions").select("*").eq("session_id", params.sessionId).maybeSingle();
  if (!s || (s as any).team_id !== teamId) notFound();
  const session = s as any;

  const [{ data: players }, { data: marks }] = await Promise.all([
    supabase.from("players").select("player_id, first_name, last_name, category, gender, position").eq("team_id", teamId).neq("playing_status", "inactive").order("last_name"),
    supabase.from("training_attendance").select("player_id, status").eq("session_id", session.session_id),
  ]);
  const markOf = new Map(((marks ?? []) as any[]).map((m) => [m.player_id, m.status]));
  const squad = ((players ?? []) as any[]).filter((p) => !session.grade || isGrade(p.category, session.grade, p.gender));

  return (
    <div>
      <Link href="/club/training" className="text-sm text-navy-600 hover:underline">← Training</Link>
      <h1 className="font-display text-2xl font-bold text-navy-900 mt-2">
        {new Date(session.held_on).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
      </h1>
      <p className="text-sm text-slate-500 mb-4">
        {session.grade ? GRADES.find((g) => g.value === session.grade)?.label : "Everyone"}{session.notes ? ` · ${session.notes}` : ""}
      </p>
      {searchParams?.error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{searchParams.error}</div>}
      {searchParams?.note && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{searchParams.note}</div>}

      <form action={saveAttendance.bind(null, session.session_id)}>
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {squad.map((p) => {
            const m = markOf.get(p.player_id) ?? "";
            return (
              <div key={p.player_id} className="px-4 py-2.5 flex flex-wrap items-center gap-3">
                <span className="flex-1 min-w-[10rem] text-sm">
                  <span className="font-medium text-navy-900">{p.first_name} {p.last_name}</span>
                  {p.position && <span className="text-slate-400 text-xs"> · {p.position}</span>}
                </span>
                {(["present", "absent", "excused"] as const).map((v) => (
                  <label key={v} className="text-xs flex items-center gap-1 capitalize">
                    <input type="radio" name={`att:${p.player_id}`} value={v} defaultChecked={m === v} className="w-4 h-4" />
                    {v}
                  </label>
                ))}
              </div>
            );
          })}
        </div>
        <button className="mt-4 bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium px-4 py-2.5 rounded">Save register</button>
      </form>
    </div>
  );
}
