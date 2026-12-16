import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClub } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { inDivision } from "@/lib/positions";
import { TeamSheetPicker } from "@/components/club/TeamSheetPicker";
import { openFitness, describeFitness } from "@/lib/fitness";
import { saveTeamSheet, submitTeamSheet, withdrawTeamSheet } from "../actions";

export const dynamic = "force-dynamic";

export default async function BuildTeamSheetPage({
  params,
  searchParams,
}: {
  params: { fixtureId: string };
  searchParams?: { error?: string; note?: string };
}) {
  const { teamId } = await requireClub();
  const supabase = createAdminClient();
  const fixtureId = params.fixtureId;

  const [
    { data: fixture },
    { data: squad },
    { data: sheet },
    { data: named },
    { data: availability },
    { data: coaches },
  ] = await Promise.all([
      supabase
        .from("fixtures")
        .select(
          "fixture_id, scheduled_date, scheduled_time, home_team_id, away_team_id, home:home_team_id(name), away:away_team_id(name), venue:venue_id(name), competition:competition_id(name, season, division)"
        )
        .eq("fixture_id", fixtureId)
        .maybeSingle(),
      supabase
        .from("players")
        .select("player_id, first_name, last_name, position, jersey_number, photo_url, category, gender")
        .eq("team_id", teamId)
        .order("last_name"),
      supabase
        .from("team_sheets")
        .select("status, review_note, submitted_at, head_coach_id, assistant_coach_id")
        .eq("fixture_id", fixtureId)
        .eq("team_id", teamId)
        .maybeSingle(),
      supabase
        .from("match_lineups")
        .select("player_id, jersey_number, position, is_starter")
        .eq("fixture_id", fixtureId)
        .eq("team_id", teamId),
      // Who has ruled themselves out of this one. Absent the table, nobody has.
      supabase
        .from("player_availability")
        .select("player_id, status")
        .eq("fixture_id", fixtureId),
      // The federation's register, narrowed to who this club may name: its
      // own coaches, plus anyone left open to every club. Absent the table,
      // the picker simply does not appear.
      supabase
        .from("coaches")
        .select("coach_id, first_name, last_name, role, team_id, status")
        .eq("status", "active")
        .or(`team_id.eq.${teamId},team_id.is.null`)
        .order("last_name"),
    ]);

  if (!fixture) notFound();
  const f = fixture as any;
  if (f.home_team_id !== teamId && f.away_team_id !== teamId) notFound();

  const status = (sheet as any)?.status ?? "draft";
  const locked = status === "submitted" || status === "approved";

  const namedBy = new Map(
    ((named ?? []) as any[]).map((l) => [l.player_id, l])
  );

  // Only the grade this competition is for. A club fields men's, women's and
  // youth from one team row, so the whole club would otherwise be offered for
  // a men's match. Anyone already named stays visible whatever their grade —
  // hiding them would drop them from the side on the next save.
  const division = (f.competition as any)?.division;
  const eligible = ((squad ?? []) as any[]).filter(
    (p) => namedBy.has(p.player_id) || inDivision(p.category, division, p.gender)
  );

  // A player who has signed out cannot be named. One who has signed in is
  // marked so; saying nothing leaves them selectable as normal.
  const availabilityFor = new Map<string, string>(
    ((availability ?? []) as any[]).map((a) => [a.player_id, a.status])
  );
  // Injuries count too: a player a medic has marked out cannot be named,
  // and a doubtful one is flagged. These win over the player's own answer.
  const fitness = await openFitness(supabase, eligible.map((p: any) => p.player_id));
  fitness.forEach((entries, playerId) => {
    const worst = entries[0];
    availabilityFor.set(playerId, `${worst.status === "out" ? "injured" : "doubtful"}:${describeFitness(worst)}`);
  });

  return (
    <div>
      <Link href="/club/team-sheets" className="text-sm text-navy-600 hover:underline">
        ← Team sheets
      </Link>

      <div className="mt-3 mb-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="font-display text-2xl font-bold text-navy-900 break-words">
            {f.home?.name} v {f.away?.name}
          </h1>
          {/* Prints what is saved; blank numbers are left to fill in by hand. */}
          <Link
            href={`/print/team-sheet/${fixtureId}`}
            className="shrink-0 border border-slate-300 bg-white hover:bg-slate-50 text-navy-900 px-3 py-2 rounded text-sm font-medium"
          >
            Print team sheet
          </Link>
        </div>
        <p className="text-sm text-slate-500 mt-0.5 break-words">
          {[f.scheduled_date, f.scheduled_time?.slice(0, 5), f.venue?.name, f.competition?.name]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      {searchParams?.error && (
        <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">
          {searchParams.error}
        </div>
      )}
      {searchParams?.note && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">
          {searchParams.note}
        </div>
      )}

      {status === "approved" && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4 flex items-center justify-between gap-3 flex-wrap">
          <span>
            Approved by the federation. This is the side the recorder will work
            from — ask them to reopen it if something has to change.
          </span>
          <Link
            href={`/print/team-sheet/${fixtureId}`}
            className="shrink-0 bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 rounded text-sm font-medium"
          >
            Print approved sheet
          </Link>
        </div>
      )}
      {status === "submitted" && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm px-3 py-2.5 rounded mb-4 flex items-center justify-between gap-3 flex-wrap">
          <span>With the federation, waiting on approval.</span>
          <form action={withdrawTeamSheet.bind(null, fixtureId)}>
            <button className="text-xs font-medium px-3 py-1.5 rounded border border-amber-400 hover:bg-amber-100">
              Withdraw to edit
            </button>
          </form>
        </div>
      )}
      {status === "declined" && (
        <div className="bg-red-50 border border-red-200 text-red-900 text-sm px-3 py-2.5 rounded mb-4">
          Sent back{(sheet as any)?.review_note ? ` — ${(sheet as any).review_note}` : ""}. Make
          the change and submit it again.
        </div>
      )}

      <form action={saveTeamSheet.bind(null, fixtureId)}>
        <fieldset disabled={locked} className="disabled:opacity-60 border-0 p-0 m-0 min-w-0">
          {/* Who is in charge on the day. The federation keeps the register;
              a club picks its own coaches from it and nobody else's. */}
          {(coaches ?? []).length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 mb-4">
              <p className="text-xs uppercase tracking-wider text-slate-500 mb-2">
                Coaches for this match
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { name: "head_coach_id", label: "Head coach", value: (sheet as any)?.head_coach_id },
                  { name: "assistant_coach_id", label: "Assistant", value: (sheet as any)?.assistant_coach_id },
                ].map((slot) => (
                  <label key={slot.name} className="text-xs text-slate-600">
                    <span className="block mb-1">{slot.label}</span>
                    <select
                      name={slot.name}
                      defaultValue={slot.value ?? ""}
                      className="w-full px-2 py-2 rounded border border-slate-300 text-sm"
                    >
                      <option value="">— none —</option>
                      {(coaches ?? []).map((c: any) => (
                        <option key={c.coach_id} value={c.coach_id}>
                          {`${c.first_name} ${c.last_name}`.trim()}
                          {c.role ? ` — ${c.role}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 mt-2">
                Saved with the side, and changeable until the sheet is with the
                federation. Ask them to add a coach who is not listed.
              </p>
            </div>
          )}

          {eligible.length === 0 ? (
            <p className="bg-white border border-slate-200 rounded-lg p-8 text-center text-slate-500 text-sm">
              No {division ? `${division}’s ` : ""}players on your squad yet.{" "}
              <Link href="/club/players/new" className="text-navy-700 hover:underline">
                Add one
              </Link>
              .
            </p>
          ) : (
            <TeamSheetPicker
              squad={eligible as any}
              named={(named ?? []) as any}
              locked={locked}
              availability={Object.fromEntries(availabilityFor)}
            />
          )}

          {!locked && eligible.length > 0 && (
            <button className="mt-4 bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium px-4 py-2.5 rounded">
              Save side
            </button>
          )}
        </fieldset>
      </form>

      {!locked && namedBy.size > 0 && (
        <form action={submitTeamSheet.bind(null, fixtureId)} className="mt-3">
          <button className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-2.5 rounded">
            Submit to the federation
          </button>
          <p className="text-xs text-slate-500 mt-2">
            {namedBy.size} named. Save any changes first — submitting sends what
            is saved.
          </p>
        </form>
      )}
    </div>
  );
}
