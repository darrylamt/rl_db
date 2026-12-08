import Link from "next/link";
import { requireClub } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { Pagination } from "@/components/admin/Pagination";
import { DeleteRowButton } from "@/components/admin/DeleteRowButton";
import { deleteOldTeamSheet } from "./actions";

export const dynamic = "force-dynamic";

const TONE: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  submitted: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  declined: "bg-red-100 text-red-800",
};

const WORDS: Record<string, string> = {
  draft: "Not sent",
  submitted: "With the federation",
  approved: "Approved",
  declined: "Sent back",
};

/**
 * A match still to be played.
 *
 * Naming a side for a match that has finished is not a thing anyone wants to
 * do, and the date alone does not answer it — a match kicking off at two is
 * still today's date at six. A result, or a fixture that has been closed
 * one way or another, settles it.
 */
function stillToPlay(f: any): boolean {
  const r = Array.isArray(f?.result) ? f.result[0] : f?.result;
  if (r && ((r.home_score ?? 0) > 0 || (r.away_score ?? 0) > 0)) return false;
  return !["completed", "abandoned", "cancelled"].includes(f?.status ?? "");
}

export default async function ClubTeamSheetsPage({
  searchParams,
}: {
  searchParams?: { page?: string; error?: string; note?: string };
}) {
  const { teamId } = await requireClub();
  const supabase = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: fixtures }, { data: sheets, error }, { data: named }] =
    await Promise.all([
      // Not filtered to future dates in the query. A sheet the federation
      // has reopened is work to do whatever the fixture's date, and asking
      // only for what is still to come hid exactly those.
      supabase
        .from("fixtures")
        .select(
          "fixture_id, scheduled_date, scheduled_time, status, home_team_id, home:home_team_id(name), away:away_team_id(name), venue:venue_id(name), competition:competition_id(name, season, division), result:match_results(home_score, away_score)"
        )
        .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
        .order("scheduled_date", { ascending: false })
        .limit(120),
      supabase
        .from("team_sheets")
        .select("fixture_id, status, review_note, submitted_at")
        .eq("team_id", teamId),
      supabase
        .from("match_lineups")
        .select("fixture_id")
        .eq("team_id", teamId),
    ]);

  const sheetFor = new Map(
    ((sheets ?? []) as any[]).map((s) => [s.fixture_id, s])
  );
  const countFor = new Map<string, number>();
  for (const l of (named ?? []) as any[]) {
    countFor.set(l.fixture_id, (countFor.get(l.fixture_id) ?? 0) + 1);
  }

  // A fixture belongs on this page if there is still a side to name for it,
  // or if its sheet is back in the club's hands — reopened by the
  // federation, or sent back — which is work regardless of the date.
  const needsWork = new Set(
    ((sheets ?? []) as any[])
      .filter((s) => ["draft", "declined", "submitted"].includes(s.status))
      .map((s) => s.fixture_id)
  );

  const all = ((fixtures ?? []) as any[])
    // A match whose date has gone by is only listed while its sheet is
    // still open, so deleting an old sheet takes it off the list.
    .filter(
      (f) =>
        (stillToPlay(f) && (f.scheduled_date ?? "9999") >= today) ||
        needsWork.has(f.fixture_id)
    )
    .sort((a, b) => (a.scheduled_date ?? "").localeCompare(b.scheduled_date ?? ""));

  const PAGE_SIZE = 10;
  const page = Math.max(1, parseInt(searchParams?.page ?? "1", 10) || 1);
  const rows = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const notMigrated = !!error && /team_sheets/.test(error.message);

  return (
    <div>
      <div className="mb-5">
        <h1 className="font-display text-2xl font-bold text-navy-900">Team Sheets</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Name your side before the match. The federation approves it, and the
          match-day recorder works from the names you give here.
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

      {notMigrated && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 text-sm px-3 py-2.5 rounded mb-4">
          Run <code className="font-mono">supabase/archive/team_sheets.sql</code> to turn
          this on.
        </div>
      )}

      {rows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-slate-500">
          No matches left to name a side for.
        </div>
      ) : (
        <ul className="grid gap-2">
          {rows.map((f) => {
            const sheet = sheetFor.get(f.fixture_id);
            const status = sheet?.status ?? "draft";
            const count = countFor.get(f.fixture_id) ?? 0;
            const home = f.home_team_id === teamId;
            return (
              <li key={f.fixture_id}>
                <Link
                  href={`/club/team-sheets/${f.fixture_id}`}
                  className="block bg-white border border-slate-200 hover:border-navy-300 rounded-lg px-4 py-3"
                >
                  <div className="flex items-start justify-between gap-3 min-w-0">
                    <div className="min-w-0">
                      <p className="font-medium text-navy-900 break-words">
                        {f.home?.name} <span className="text-slate-400">v</span>{" "}
                        {f.away?.name}
                        <span className="ml-2 text-[10px] uppercase tracking-wider text-slate-400">
                          {home ? "home" : "away"}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 break-words">
                        {[
                          f.scheduled_date,
                          f.scheduled_time?.slice(0, 5),
                          f.venue?.name,
                          f.competition?.name,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {!stillToPlay(f) && (
                        <p className="text-xs text-amber-700 mt-1">
                          This match has been played — the federation has
                          reopened the sheet for you to correct.
                        </p>
                      )}
                      {status === "declined" && sheet?.review_note && (
                        <p className="text-xs text-red-700 mt-1">
                          Sent back — {sheet.review_note}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`inline-block text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded ${
                          TONE[status] ?? TONE.draft
                        }`}
                      >
                        {WORDS[status] ?? status}
                      </span>
                      <span className="block text-xs text-slate-500 mt-1">
                        {count > 0 ? `${count} named` : "nobody named"}
                      </span>
                    </div>
                  </div>
                </Link>
                <div className="flex items-center gap-4 mt-1 ml-1">
                  {status === "approved" && (
                    <Link
                      href={`/print/team-sheet/${f.fixture_id}`}
                      className="text-xs font-medium text-emerald-800 hover:underline"
                    >
                      Print approved sheet →
                    </Link>
                  )}
                  {sheet && (f.scheduled_date ?? "9999") < today && (
                    <DeleteRowButton
                      id={f.fixture_id}
                      action={deleteOldTeamSheet}
                      label="Delete old sheet"
                      confirmText="Delete this old team sheet? If the match was played, the line-up stays on the match record."
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {all.length > PAGE_SIZE && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={all.length} />
      )}
    </div>
  );
}
